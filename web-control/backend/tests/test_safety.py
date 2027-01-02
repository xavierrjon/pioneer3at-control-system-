"""Unit tests for command validation and safety state machine."""

from __future__ import annotations

import math
import time
from types import SimpleNamespace

import pytest

from app.config import Settings
from app.driver_manager import DriverManager
from app.ros_bridge import SimulatedRosBridge
from app.safety import (
    CommandError,
    SafetyController,
    direction_to_twist,
    shortest_angle_delta,
    validate_speed,
)


def make_stack(**overrides: object) -> tuple[Settings, SimulatedRosBridge, DriverManager, SafetyController]:
    settings = Settings(simulation=True, motor_confirm_timeout=0.5, **overrides)
    bridge = SimulatedRosBridge(settings)
    bridge.start()
    holder: dict[str, SafetyController] = {}
    driver = DriverManager(settings, bridge, lambda: holder["safety"].force_stop_publish())
    safety = SafetyController(settings, bridge, driver)
    holder["safety"] = safety
    return settings, bridge, driver, safety


def connected_and_enabled(bridge: SimulatedRosBridge, driver: DriverManager, safety: SafetyController) -> None:
    driver.start()
    safety.set_motor_state(1)
    # Let the simulated bridge publish telemetry ticks.
    time.sleep(0.12)
    assert safety.status()["motor_enabled"] is True


def teardown(bridge: SimulatedRosBridge) -> None:
    bridge.stop()


def test_default_speed_limits_allow_faster_movement(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MAX_LINEAR_SPEED", raising=False)
    monkeypatch.delenv("MAX_ANGULAR_SPEED", raising=False)
    settings = Settings.from_env()
    assert settings.max_linear_speed == pytest.approx(0.40)
    assert settings.max_angular_speed == pytest.approx(0.80)
    assert validate_speed(0.40, 0.80, "linear") == pytest.approx(0.40)
    assert validate_speed(0.80, 0.80, "angular") == pytest.approx(0.80)


def test_validate_speed_limits() -> None:
    assert validate_speed(0.1, 0.1, "linear") == pytest.approx(0.1)
    assert validate_speed(0, 0.2, "angular") == 0.0
    for bad in (0.11, -0.1, float("nan"), float("inf"), True, "0.1"):
        with pytest.raises(CommandError):
            validate_speed(bad, 0.1, "linear")


def test_direction_mapping() -> None:
    assert direction_to_twist("forward", 0.1, 0.2) == (0.1, 0.0)
    assert direction_to_twist("backward", 0.1, 0.2) == (-0.1, 0.0)
    assert direction_to_twist("left", 0.1, 0.2) == (0.0, 0.2)
    assert direction_to_twist("right", 0.1, 0.2) == (0.0, -0.2)
    with pytest.raises(CommandError):
        direction_to_twist("diagonal", 0.1, 0.2)


def test_shortest_angle_delta_wraparound() -> None:
    assert shortest_angle_delta(math.pi - 0.1, -math.pi + 0.1) == pytest.approx(0.2, abs=1e-6)
    assert shortest_angle_delta(-math.pi + 0.1, math.pi - 0.1) == pytest.approx(-0.2, abs=1e-6)


def test_movement_requires_driver_and_motors() -> None:
    settings, bridge, driver, safety = make_stack()
    safety.register_client("c1")
    try:
        with pytest.raises(CommandError, match="Driver desconectado"):
            safety.handle_message("c1", {"type": "movement", "direction": "forward"})
        driver.start()
        time.sleep(0.06)
        with pytest.raises(CommandError, match="Motores desabilitados"):
            safety.handle_message("c1", {"type": "movement", "direction": "forward"})
        with pytest.raises(CommandError, match="excede o limite"):
            safety.handle_message("c1", {"type": "movement", "direction": "forward", "linear_speed": 0.5})
    finally:
        teardown(bridge)


def test_movement_and_stop_publish_correct_twist() -> None:
    settings, bridge, driver, safety = make_stack()
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.handle_message("c1", {"type": "movement", "direction": "forward", "linear_speed": 0.08})
        safety.run_control_cycle()
        assert bridge.last_twist() == pytest.approx((0.08, 0.0))

        safety.handle_message("c1", {"type": "movement", "direction": "right", "angular_speed": 0.15})
        safety.run_control_cycle()
        assert bridge.last_twist() == pytest.approx((0.0, -0.15))

        safety.handle_message("c1", {"type": "stop"})
        safety.run_control_cycle()
        assert bridge.last_twist() == (0.0, 0.0)

        with pytest.raises(CommandError, match="excede o limite"):
            safety.handle_message("c1", {"type": "movement", "direction": "forward", "linear_speed": 0.9})
    finally:
        teardown(bridge)


def test_command_watchdog_locks_until_resume() -> None:
    settings, bridge, driver, safety = make_stack(command_timeout=0.12)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.handle_message("c1", {"type": "movement", "direction": "forward"})
        time.sleep(0.18)
        safety.run_control_cycle()
        assert bridge.last_twist() == (0.0, 0.0)
        assert safety.status()["watchdog_locked"] is True
        with pytest.raises(CommandError, match="watchdog"):
            safety.handle_message("c1", {"type": "movement", "direction": "forward"})
        safety.handle_message("c1", {"type": "resume"})
        safety.handle_message("c1", {"type": "movement", "direction": "forward"})
        safety.run_control_cycle()
        assert bridge.last_twist()[0] > 0
    finally:
        teardown(bridge)


def test_disconnect_latches_watchdog_and_does_not_auto_promote() -> None:
    settings, bridge, driver, safety = make_stack()
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.register_client("c2")
        safety.handle_message("c1", {"type": "movement", "direction": "forward"})
        safety.unregister_client("c1")
        assert bridge.last_twist() == (0.0, 0.0)
        assert safety.status()["watchdog_locked"] is True
        assert safety.status()["active_client_id"] is None
        assert safety.status()["control_owner_present"] is False
        # c2 remains connected but must explicitly claim control.
        with pytest.raises(CommandError, match="Assuma o controle"):
            safety.handle_message("c2", {"type": "movement", "direction": "forward"})
        safety.handle_message("c2", {"type": "claim_control"})
        assert safety.status()["active_client_id"] == "c2"
        with pytest.raises(CommandError, match="watchdog"):
            safety.handle_message("c2", {"type": "movement", "direction": "forward"})
    finally:
        teardown(bridge)


def test_estop_latches_and_disables_motors() -> None:
    settings, bridge, driver, safety = make_stack()
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        responses = safety.handle_message("c1", {"type": "estop"})
        assert responses == [{"type": "ack", "action": "estop"}]
        assert bridge.last_motor_command() == 0
        assert bridge.last_twist() == (0.0, 0.0)
        with pytest.raises(CommandError, match="emergência"):
            safety.handle_message("c1", {"type": "movement", "direction": "forward"})
        with pytest.raises(CommandError, match="emergência"):
            safety.set_motor_state(1)
        safety.handle_message("c1", {"type": "reset_estop"})
        assert safety.status()["estop_active"] is False
        assert safety.status()["motor_enabled"] is False
    finally:
        teardown(bridge)


def test_spin_360_completes_using_odometry() -> None:
    settings, bridge, driver, safety = make_stack(max_angular_speed=2.0)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        assert safety.handle_message("c1", {"type": "spin_360", "direction": "left", "angular_speed": 2.0})
        for _ in range(500):
            safety.run_control_cycle()
            time.sleep(0.02)
            if not safety.status()["spin"]["active"]:
                break
        assert safety.status()["spin"]["active"] is False
        assert safety.status()["spin"]["last_result"].startswith("concluído")
        assert bridge.last_twist() == (0.0, 0.0)
        assert abs(safety.status()["motor_enabled"] - True) < 1e-6
    finally:
        teardown(bridge)


def test_spin_360_integrates_measured_rate_when_pose_yaw_is_static() -> None:
    """Real Pioneer reports angular.z from wheel encoders but keeps pose yaw at 0."""
    settings, bridge, driver, safety = make_stack(max_angular_speed=2.0, spin_stall_timeout=0.5)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.handle_message("c1", {"type": "spin_360", "direction": "left", "angular_speed": 2.0})
        spin = safety._spin
        assert spin is not None
        now = time.monotonic()
        stamp = now
        for _ in range(120):
            now += 0.05
            stamp += 0.05
            snap = SimpleNamespace(odom_stamp=stamp, angular_velocity=1.5, pose_yaw=0.0)
            safety._update_spin(spin, snap, now)
            if safety._spin is None:
                break
        assert safety._spin is None
        assert safety.status()["spin"]["last_result"].startswith("concluído")
    finally:
        teardown(bridge)


def test_spin_360_aborts_when_no_rotation_measured() -> None:
    settings, bridge, driver, safety = make_stack(max_angular_speed=2.0, spin_stall_timeout=0.5)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.handle_message("c1", {"type": "spin_360", "direction": "left", "angular_speed": 2.0})
        spin = safety._spin
        assert spin is not None
        now = time.monotonic()
        stamp = now
        for _ in range(10):
            now += 0.1
            stamp += 0.1
            safety._update_spin(spin, SimpleNamespace(odom_stamp=stamp, angular_velocity=0.0, pose_yaw=0.0), now)
        assert safety._spin is None
        assert "rotação não detectada" in safety.status()["spin"]["last_result"]
    finally:
        teardown(bridge)


def test_spin_calibration_gain_requires_more_rotation_when_below_one() -> None:
    settings, bridge, driver, safety = make_stack(max_angular_speed=2.0, spin_calibration_gain=0.8)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.handle_message("c1", {"type": "spin_360", "direction": "left", "angular_speed": 2.0})
        spin = safety._spin
        assert spin is not None
        now = time.monotonic()
        stamp = now
        for _ in range(70):  # 70*0.05s*2.0 = 7.0 rad reported * 0.8 = 5.6 rad (< 2π)
            now += 0.05
            stamp += 0.05
            safety._update_spin(spin, SimpleNamespace(odom_stamp=stamp, angular_velocity=2.0, pose_yaw=0.0), now)
        assert safety._spin is not None
        for _ in range(25):  # reaches ~9.5 rad reported * 0.8 = 7.6 rad
            now += 0.05
            stamp += 0.05
            safety._update_spin(spin, SimpleNamespace(odom_stamp=stamp, angular_velocity=2.0, pose_yaw=0.0), now)
            if safety._spin is None:
                break
        assert safety._spin is None
        assert "desvio" in safety.status()["spin"]["last_result"]
    finally:
        teardown(bridge)


def test_spin_approach_slows_down_near_target() -> None:
    settings, bridge, driver, safety = make_stack(max_angular_speed=2.0)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.handle_message("c1", {"type": "spin_360", "direction": "left", "angular_speed": 2.0})
        assert safety._spin is not None
        safety._spin.accumulated_rad = 2 * math.pi - 0.30  # half of approach_rad=0.60
        safety.run_control_cycle()
        assert bridge.last_twist() == pytest.approx((0.0, 1.0))
    finally:
        teardown(bridge)


def test_spin_calibration_gain_validation() -> None:
    settings, bridge, driver, safety = make_stack()
    try:
        assert safety.set_spin_calibration_gain(0.98) == pytest.approx(0.98)
        assert safety.get_spin_calibration_gain() == pytest.approx(0.98)
        for bad in (0.5, 2.0, float("nan"), "0.9", True):
            with pytest.raises(CommandError):
                safety.set_spin_calibration_gain(bad)
    finally:
        teardown(bridge)


def test_spin_360_aborts_on_stale_odometry() -> None:
    settings, bridge, driver, safety = make_stack(max_angular_speed=2.0, spin_odom_timeout=0.2)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        safety.handle_message("c1", {"type": "spin_360", "angular_speed": 2.0})
        # Simulate odometry loss by clearing the timestamp.
        with bridge._lock:
            bridge.telemetry.odom_stamp = None
        safety.run_control_cycle()
        assert safety.status()["spin"]["active"] is False
        assert "odometria" in safety.status()["spin"]["last_result"]
        assert bridge.last_twist() == (0.0, 0.0)
    finally:
        teardown(bridge)


def test_http_control_blocked_when_ws_operator_active() -> None:
    settings, bridge, driver, safety = make_stack(command_timeout=2.0)
    try:
        connected_and_enabled(bridge, driver, safety)
        safety.register_client("c1")
        # Safety HTTP actions remain allowed.
        assert safety.handle_message(None, {"type": "stop"})[0]["action"] == "stop"
        assert safety.handle_message(None, {"type": "estop"})[0]["action"] == "estop"
        # Sensitive actions are blocked while WS operator owns control.
        with pytest.raises(CommandError, match="HTTP foram bloqueadas"):
            safety.handle_message(None, {"type": "reset_estop"})
        with pytest.raises(CommandError, match="HTTP foram bloqueadas"):
            safety.handle_message(None, {"type": "resume"})
        with pytest.raises(CommandError, match="HTTP foram bloqueadas"):
            safety.handle_message(None, {"type": "spin_360", "direction": "left"})
    finally:
        teardown(bridge)
