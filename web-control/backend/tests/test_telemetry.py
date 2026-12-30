"""Tests for telemetry validation, qualitative battery, sonar and freshness."""

from __future__ import annotations

import math
import time
from types import SimpleNamespace

import pytest

from app.api.motors import _wait_confirmation
from app.config import Settings
from app.driver_manager import DriverManager
from app.ros_bridge import RosBridge, SimulatedRosBridge
from app.safety import CommandError, SafetyController
from app.telemetry import BatteryMonitor, OrientationTracker, classify_sonar, freshness


def odom_msg(x: float = 1.0, y: float = 0.0, yaw: float = 0.0, linear: float = 0.0, angular: float = 0.0):
    return SimpleNamespace(
        pose=SimpleNamespace(
            pose=SimpleNamespace(
                position=SimpleNamespace(x=x, y=y),
                orientation=SimpleNamespace(
                    x=0.0,
                    y=0.0,
                    z=math.sin(yaw / 2.0),
                    w=math.cos(yaw / 2.0),
                ),
            )
        ),
        twist=SimpleNamespace(
            twist=SimpleNamespace(
                linear=SimpleNamespace(x=linear),
                angular=SimpleNamespace(z=angular),
            )
        ),
    )


def make_bridge(**overrides: object) -> tuple[Settings, RosBridge]:
    settings = Settings(**overrides)
    return settings, RosBridge(settings)


def test_battery_monitor_initial_levels_and_immediate_low() -> None:
    monitor = BatteryMonitor(11.8, 12.5, 0.2, 3.0)
    assert monitor.update(11.7, 0.0) == "low"
    assert monitor.update(13.0, 0.1) == "low"  # upward needs sustained hold
    assert monitor.update(13.0, 3.0) == "low"
    assert monitor.update(13.0, 3.1) == "medium"
    assert monitor.update(11.8, 3.2) == "low"  # downgrade is immediate

    monitor.reset()
    assert monitor.update(12.1, 0.0) == "medium"
    assert monitor.update(12.5, 0.1) == "medium"  # high threshold is 12.5 + hysteresis
    assert monitor.update(12.7, 0.2) == "medium"
    assert monitor.update(12.7, 3.2) == "high"
    assert monitor.update(12.4, 3.3) == "high"  # > high - hysteresis
    assert monitor.update(12.2, 3.4) == "high"
    assert monitor.update(12.2, 6.4) == "medium"


def test_battery_monitor_hysteresis_deadband_prevents_flapping() -> None:
    monitor = BatteryMonitor(11.8, 12.5, 0.2, 1.0)
    assert monitor.update(11.7, 0.0) == "low"
    assert monitor.update(11.9, 0.1) == "low"
    assert monitor.update(11.9, 5.0) == "low"
    assert monitor.update(12.1, 5.1) == "low"
    assert monitor.update(12.1, 6.1) == "medium"
    assert monitor.update(12.8, 6.2) == "medium"
    assert monitor.update(12.8, 7.2) == "high"


def test_bridge_battery_quality_ranges_and_staleness() -> None:
    _, bridge = make_bridge()
    bridge._on_battery(SimpleNamespace(voltage=12.1))
    view = bridge.snapshot().battery_view
    assert view is not None
    assert view["quality"] == "fresh"
    assert view["level"] == "medium"
    assert view["voltage"] == pytest.approx(12.1)
    assert bridge.snapshot().battery_voltage == pytest.approx(12.1)

    bridge._on_battery(SimpleNamespace(voltage=-1.0))
    view = bridge.snapshot().battery_view
    assert view["quality"] == "invalid"
    assert view["reason"] == "invalid_value"
    assert view["level"] == "unknown"
    assert view["voltage"] is None
    assert bridge.snapshot().battery_voltage is None

    bridge._on_battery(SimpleNamespace(voltage=30.0))
    view = bridge.snapshot().battery_view
    assert view["quality"] == "invalid"
    assert view["reason"] == "invalid_value"

    bridge._on_battery(SimpleNamespace(voltage=16.0))
    view = bridge.snapshot().battery_view
    assert view["quality"] == "invalid"
    assert view["reason"] == "out_of_range"
    assert view["voltage"] == pytest.approx(16.0)

    bridge._on_battery(SimpleNamespace(voltage=12.0))
    with bridge._lock:
        bridge.telemetry.battery_stamp = time.monotonic() - 3.0
    snap = bridge.snapshot()
    view = snap.battery_view
    assert view["quality"] == "stale"
    assert view["reason"] == "stale"
    assert view["level"] == "unknown"
    assert view["age_ms"] >= 2900
    assert snap.battery_voltage is None


def test_odometry_valid_invalid_and_stale_quality() -> None:
    _, bridge = make_bridge()
    bridge._on_odom(odom_msg(x=1.5, y=2.5, yaw=0.3, linear=0.2, angular=0.1))
    snap = bridge.snapshot()
    assert snap.odometry_view["quality"] == "fresh"
    assert snap.odometry_view["pose"]["x"] == pytest.approx(1.5)
    assert snap.odometry_view["orientation"]["reliable"] is True
    assert snap.odometry_view["orientation"]["source"] == "measured"

    bridge._on_odom(odom_msg(x=float("nan")))
    snap = bridge.snapshot()
    assert snap.odometry_view["quality"] == "invalid"
    assert snap.odometry_view["reason"] == "invalid_value"
    assert snap.is_odom_fresh(0.6) is False

    bridge._on_odom(odom_msg(x=3.0))
    with bridge._lock:
        bridge.telemetry.odom_stamp = time.monotonic() - 2.0
    snap = bridge.snapshot()
    assert snap.odometry_view["quality"] == "stale"
    assert snap.odometry_view["reason"] == "stale"
    assert snap.is_odom_fresh(0.6) is False


def test_sonar_classification_states_and_staleness() -> None:
    bridge = RosBridge(Settings())
    bridge._on_sonar(
        SimpleNamespace(ranges=[1.25, 5.0, 0.0, -0.5, float("nan")], ranges_count=6)
    )
    snap = bridge.snapshot()
    info = snap.sonar_view
    assert info["quality"] == "fresh"
    states = [sensor["state"] for sensor in info["sensors"]]
    assert states[:6] == ["valid", "no_echo", "no_reading", "invalid", "invalid", "no_reading"]
    assert states[6:] == ["no_reading"] * 10
    assert info["sensors"][0]["range"] == pytest.approx(1.25)
    assert info["sensors"][1]["range"] == pytest.approx(5.0)
    assert info["counts"] == {
        "valid": 1,
        "no_echo": 1,
        "no_reading": 12,
        "invalid": 2,
        "stale": 0,
        "unavailable": 0,
    }
    assert snap.to_dict()["sonar"][0] == pytest.approx(1.25)  # legacy numeric list

    with bridge._lock:
        bridge.telemetry.sonar_stamp = time.monotonic() - 5.0
    stale = bridge.snapshot().sonar_view
    assert stale["quality"] == "stale"
    assert stale["counts"]["stale"] == 16
    assert all(sensor["state"] == "stale" for sensor in stale["sensors"])

    sensors, counts = classify_sonar([None] * 16, "unavailable")
    assert counts["unavailable"] == 16
    assert len(sensors) == 16


def test_motor_state_quality_invalid_and_stale() -> None:
    _, bridge = make_bridge()
    bridge._on_motor_state(SimpleNamespace(state=1))
    snap = bridge.snapshot()
    assert snap.motor_view["quality"] == "fresh"
    assert snap.motor_view["state"] == "enabled"
    assert snap.motor_enabled is True
    assert snap.is_motor_fresh(1.5) is True

    bridge._on_motor_state(SimpleNamespace(state=2))
    snap = bridge.snapshot()
    assert snap.motor_view["quality"] == "invalid"
    assert snap.motor_view["state"] == "invalid"
    assert snap.motor_enabled is False

    bridge._on_motor_state(SimpleNamespace(state=1))
    with bridge._lock:
        bridge.telemetry.motor_stamp = time.monotonic() - 3.0
    snap = bridge.snapshot()
    assert snap.motor_view["quality"] == "stale"
    assert snap.motor_view["enabled"] is None
    assert snap.motor_enabled is False
    assert snap.is_motor_fresh(1.5) is False


def test_freshness_helper_states() -> None:
    assert freshness(None, 10.0, 1.0) == ("unavailable", None)
    assert freshness(9.5, 10.0, 1.0) == ("fresh", 500)
    assert freshness(8.0, 10.0, 1.5) == ("stale", 2000)


def test_stale_motor_telemetry_blocks_motion() -> None:
    settings = Settings(simulation=True, motor_timeout=0.5)
    bridge = SimulatedRosBridge(settings)
    with bridge._lock:
        bridge.telemetry.ros_connected = True
    driver = DriverManager(settings, bridge, lambda: None)
    safety = SafetyController(settings, bridge, driver)
    driver.start()
    safety.set_motor_state(1)
    safety.register_client("c1")
    assert safety.status()["motor_enabled"] is True

    with bridge._lock:
        bridge.telemetry.motor_stamp = time.monotonic() - 2.0
    assert safety.status()["motor_enabled"] is False
    with pytest.raises(CommandError, match="desatualizada"):
        safety.handle_message("c1", {"type": "movement", "direction": "forward"})


def test_spin_rejects_stale_or_invalid_odometry() -> None:
    settings = Settings(simulation=True, odom_timeout=0.5, spin_odom_timeout=0.5)
    bridge = SimulatedRosBridge(settings)
    with bridge._lock:
        bridge.telemetry.ros_connected = True
    driver = DriverManager(settings, bridge, lambda: None)
    safety = SafetyController(settings, bridge, driver)
    driver.start()
    safety.set_motor_state(1)
    safety.register_client("c1")
    with bridge._lock:
        bridge.telemetry.odom_stamp = time.monotonic() - 2.0
    with pytest.raises(CommandError, match="Odometria"):
        safety.handle_message("c1", {"type": "spin_360", "direction": "left"})
    with bridge._lock:
        bridge.telemetry.odom_stamp = time.monotonic()
        bridge.telemetry.odom_invalid = True
    with pytest.raises(CommandError, match="Odometria"):
        safety.handle_message("c1", {"type": "spin_360", "direction": "left"})


def test_orientation_tracker_detects_static_yaw_and_estimates() -> None:
    tracker = OrientationTracker()
    for tick in range(11):
        now = tick * 0.1
        tracker.update(0.0, 0.2, now)
    view = tracker.view()
    assert view["reliable"] is False
    assert view["source"] == "integrated"
    assert view["yaw"] == pytest.approx(0.2, abs=1e-6)

    tracker.reset()
    for tick in range(11):
        now = tick * 0.1
        tracker.update(0.2 * (tick * 0.1), 0.2, now)
    view = tracker.view()
    assert view["reliable"] is True
    assert view["source"] == "measured"
    assert view["yaw"] == pytest.approx(0.2, abs=1e-6)


def test_wait_confirmation_requires_fresh_reading_after_command() -> None:
    class FakeBridge:
        def __init__(self, snapshots):
            self._snapshots = list(snapshots)

        def publish_motor_state(self, state: int) -> None:
            return None

        def snapshot(self):
            if len(self._snapshots) > 1:
                return self._snapshots.pop(0)
            return self._snapshots[0]

    settings = SimpleNamespace(motor_confirm_timeout=0.06, motor_timeout=0.5)
    view = {"quality": "fresh", "state": "disabled"}
    stale_after_command = SimpleNamespace(
        motor_view=view,
        motor_stamp=time.monotonic() - 10.0,
        is_motor_fresh=lambda timeout: True,
    )
    assert _wait_confirmation(FakeBridge([stale_after_command]), settings, False) is False

    fresh_after_command = SimpleNamespace(
        motor_view=view,
        motor_stamp=time.monotonic() + 10.0,
        is_motor_fresh=lambda timeout: True,
    )
    assert _wait_confirmation(FakeBridge([fresh_after_command]), settings, False) is True
