"""ROS 2 bridge for the Pioneer 3-AT P2OS driver.

The real bridge runs an rclpy node in a dedicated thread. A separate,
explicitly opt-in simulated bridge allows validating the web stack without
hardware; it is never enabled unless PIONEER_SIMULATION=1 is set.
"""

from __future__ import annotations

import logging
import math
import threading
import time
from typing import Any

from app.config import Settings
from app.state import SONAR_COUNT, TelemetrySnapshot
from app.telemetry import (
    SONAR_MAX_RANGE_M,
    BatteryMonitor,
    OrientationTracker,
    classify_sonar,
    freshness,
    wrap_angle,
)

log = logging.getLogger(__name__)

BATTERY_PROTOCOL_MAX_V = 25.5  # SIP battery byte (0..255) / 10


def _quaternion_to_yaw(q: Any) -> float:
    return math.atan2(
        2.0 * (q.w * q.z + q.x * q.y),
        1.0 - 2.0 * (q.y * q.y + q.z * q.z),
    )


def _finite(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _round(value: float, digits: int) -> float:
    return round(value, digits)


class BaseRosBridge:
    """Interface shared by the real and simulated ROS bridges."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._lock = threading.RLock()
        self.telemetry = TelemetrySnapshot()
        self._last_twist = (0.0, 0.0)
        self._last_motor_state = 0
        self._battery_monitor = BatteryMonitor(
            low=settings.battery_low_voltage,
            high=settings.battery_high_voltage,
            hysteresis=settings.battery_hysteresis,
            hold_s=settings.battery_recovery_hold_s,
        )
        self._orientation = OrientationTracker()

    @property
    def ros_connected(self) -> bool:
        with self._lock:
            return self.telemetry.ros_connected

    def start(self) -> None:
        raise NotImplementedError

    def stop(self) -> None:
        raise NotImplementedError

    def publish_twist(self, linear_x: float, angular_z: float) -> None:
        raise NotImplementedError

    def publish_motor_state(self, state: int) -> None:
        raise NotImplementedError

    def snapshot(self) -> TelemetrySnapshot:
        with self._lock:
            snapshot = TelemetrySnapshot(**vars(self.telemetry))
            snapshot.sonar = list(self.telemetry.sonar)
            snapshot.sonar_raw = list(self.telemetry.sonar_raw)
            self._decorate(snapshot, time.monotonic())
        snapshot.driver_connected = snapshot.driver_connected and snapshot.is_driver_fresh(
            self.settings.telemetry_timeout
        )
        return snapshot

    def _decorate(self, snapshot: TelemetrySnapshot, now: float) -> None:
        settings = self.settings

        # ------------------------------------------------------------ battery
        batt_quality, batt_age = freshness(snapshot.battery_stamp, now, settings.battery_timeout)
        batt_reason = "ok"
        raw_voltage = snapshot.battery_voltage
        if batt_quality == "unavailable":
            batt_reason = "unavailable"
            self._battery_monitor.reset()
        elif batt_quality == "stale":
            batt_reason = "stale"
            self._battery_monitor.reset()
        elif snapshot.battery_invalid or raw_voltage is None:
            batt_quality = "invalid"
            batt_reason = "invalid_value"
            self._battery_monitor.reset()
        elif not (
            settings.battery_plausible_min <= raw_voltage <= settings.battery_plausible_max
        ):
            batt_quality = "invalid"
            batt_reason = "out_of_range"
            self._battery_monitor.reset()

        if batt_quality == "fresh" and raw_voltage is not None:
            level = self._battery_monitor.level
            if level is None:
                level = (
                    "low"
                    if raw_voltage <= settings.battery_low_voltage
                    else "high"
                    if raw_voltage >= settings.battery_high_voltage
                    else "medium"
                )
        else:
            level = "unknown"

        view_voltage = (
            None
            if batt_quality == "unavailable" or raw_voltage is None or snapshot.battery_invalid
            else _round(float(raw_voltage), 2)
        )
        snapshot.battery_view = {
            "voltage": view_voltage,
            "level": level,
            "quality": batt_quality,
            "reason": batt_reason,
            "age_ms": batt_age,
            "thresholds": {
                "low": settings.battery_low_voltage,
                "high": settings.battery_high_voltage,
                "hysteresis": settings.battery_hysteresis,
            },
        }
        snapshot.battery_voltage = (
            _round(float(raw_voltage), 2) if batt_quality == "fresh" and raw_voltage is not None else None
        )

        # ----------------------------------------------------------- odometry
        odom_quality, odom_age = freshness(snapshot.odom_stamp, now, settings.odom_timeout)
        odom_reason = "ok"
        if odom_quality == "fresh" and snapshot.odom_invalid:
            odom_quality = "invalid"
            odom_reason = "invalid_value"
        elif odom_quality == "unavailable":
            odom_reason = "unavailable"
        elif odom_quality == "stale":
            odom_reason = "stale"

        snapshot.odometry_view = {
            "quality": odom_quality,
            "reason": odom_reason,
            "age_ms": odom_age,
            "linear_velocity": _round(float(snapshot.linear_velocity), 4),
            "angular_velocity": _round(float(snapshot.angular_velocity), 4),
            "pose": {
                "x": _round(float(snapshot.pose_x), 4),
                "y": _round(float(snapshot.pose_y), 4),
                "yaw": _round(wrap_angle(float(snapshot.pose_yaw)), 4),
            },
            "orientation": self._orientation.view(),
        }

        # -------------------------------------------------------- motor state
        motor_quality, motor_age = freshness(snapshot.motor_stamp, now, settings.motor_timeout)
        if motor_quality == "unavailable":
            motor_state = "unknown"
            motor_reason = "unavailable"
        elif motor_quality == "stale":
            motor_state = "stale"
            motor_reason = "stale"
        elif snapshot.motor_invalid or snapshot.motor_raw not in (0, 1):
            motor_quality = "invalid"
            motor_state = "invalid"
            motor_reason = "invalid_value"
        else:
            motor_state = "enabled" if snapshot.motor_enabled else "disabled"
            motor_reason = "ok"

        motor_enabled = (
            True if motor_state == "enabled" else False if motor_state == "disabled" else None
        )
        snapshot.motor_view = {
            "state": motor_state,
            "enabled": motor_enabled,
            "quality": motor_quality,
            "age_ms": motor_age,
            "reason": motor_reason,
            "raw": snapshot.motor_raw,
        }
        snapshot.motor_enabled = motor_state == "enabled"

        # ------------------------------------------------------ motor stall
        stall_quality, stall_age = freshness(snapshot.stall_stamp, now, settings.stall_timeout)
        stall_reason = "ok"
        if stall_quality == "fresh" and snapshot.stall_invalid:
            stall_quality = "invalid"
            stall_reason = "invalid_value"
        elif stall_quality == "unavailable":
            stall_reason = "unavailable"
        elif stall_quality == "stale":
            stall_reason = "stale"
        stall_fresh = stall_quality == "fresh"
        snapshot.stall_view = {
            "quality": stall_quality,
            "reason": stall_reason,
            "age_ms": stall_age,
            "left": bool(snapshot.motor_stall_left) if stall_fresh else None,
            "right": bool(snapshot.motor_stall_right) if stall_fresh else None,
            "left_vel": _round(float(snapshot.motor_stall_left_vel), 4) if stall_fresh else None,
            "right_vel": _round(float(snapshot.motor_stall_right_vel), 4) if stall_fresh else None,
        }

        # -------------------------------------------------------------- sonar
        sonar_quality, sonar_age = freshness(snapshot.sonar_stamp, now, settings.sonar_timeout)
        sensors, counts = classify_sonar(snapshot.sonar_raw, sonar_quality)
        snapshot.sonar_view = {
            "quality": sonar_quality,
            "age_ms": sonar_age,
            "sensors": sensors,
            "counts": counts,
        }

    def last_twist(self) -> tuple[float, float]:
        with self._lock:
            return self._last_twist

    def last_motor_command(self) -> int:
        with self._lock:
            return self._last_motor_state


class RosBridge(BaseRosBridge):
    """Real rclpy node publishing /cmd_vel and /cmd_motor_state."""

    def __init__(self, settings: Settings) -> None:
        super().__init__(settings)
        self._thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        self._node: Any = None
        self._cmd_vel_pub: Any = None
        self._motor_cmd_pub: Any = None
        self._init_error: str | None = None

    @property
    def init_error(self) -> str | None:
        return self._init_error

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._run, name="ros-bridge", daemon=True)
        self._thread.start()
        # Give rclpy a moment to initialise so early API calls see a clear state.
        for _ in range(40):
            if self.telemetry.ros_connected or self._init_error or self._stop_event.is_set():
                break
            time.sleep(0.05)
        if self._init_error:
            log.warning("ROS bridge unavailable: %s", self._init_error)

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            try:
                import rclpy

                if rclpy.ok():
                    rclpy.shutdown()
            except Exception:  # pragma: no cover - defensive
                log.debug("rclpy.shutdown failed", exc_info=True)
            self._thread.join(timeout=3.0)
        with self._lock:
            self.telemetry.ros_connected = False
            self.telemetry.driver_connected = False

    def _run(self) -> None:
        try:
            import rclpy
            from geometry_msgs.msg import Twist
            from nav_msgs.msg import Odometry
            from p2os_msgs.msg import BatteryState, MotorState, MotorStall, SonarArray

            rclpy.init(args=None)
            node = rclpy.create_node("pioneer_web_bridge")
            self._node = node
            self._cmd_vel_pub = node.create_publisher(Twist, "/cmd_vel", 10)
            self._motor_cmd_pub = node.create_publisher(MotorState, "/cmd_motor_state", 10)

            node.create_subscription(MotorState, "/motor_state", self._on_motor_state, 10)
            node.create_subscription(BatteryState, "/battery_state", self._on_battery, 10)
            node.create_subscription(Odometry, "/odom", self._on_odom, 10)
            node.create_subscription(SonarArray, "/sonar", self._on_sonar, 10)
            node.create_subscription(MotorStall, "/motor_stall", self._on_stall, 10)

            with self._lock:
                self.telemetry.ros_connected = True
                self._orientation.reset()
                self._battery_monitor.reset()
                self.telemetry.sonar = [0.0] * SONAR_COUNT
                self.telemetry.sonar_raw = [None] * SONAR_COUNT
            self._init_error = None
            log.info("ROS 2 bridge initialised")

            while rclpy.ok() and not self._stop_event.is_set():
                rclpy.spin_once(node, timeout_sec=0.1)
        except Exception as exc:
            self._init_error = str(exc)
            log.error("Failed to start ROS 2 bridge: %s", exc)
        finally:
            with self._lock:
                self.telemetry.ros_connected = False
                self.telemetry.driver_connected = False
            if self._node is not None:
                try:
                    self._node.destroy_node()
                except Exception:  # pragma: no cover
                    pass
                self._node = None

    def _mark_driver_telemetry(self) -> None:
        now = time.monotonic()
        self.telemetry.driver_telemetry_stamp = now
        self.telemetry.driver_connected = True

    def _on_motor_state(self, msg: Any) -> None:
        with self._lock:
            raw = int(msg.state)
            self.telemetry.motor_raw = raw
            if raw in (0, 1):
                self.telemetry.motor_enabled = raw == 1
                self.telemetry.motor_invalid = False
            else:
                # Unknown/invalid states must never be treated as enabled.
                self.telemetry.motor_enabled = False
                self.telemetry.motor_invalid = True
            self.telemetry.motor_stamp = time.monotonic()
            self._mark_driver_telemetry()

    def _on_battery(self, msg: Any) -> None:
        now = time.monotonic()
        with self._lock:
            voltage = _finite(getattr(msg, "voltage", None))
            self.telemetry.battery_stamp = now
            if voltage is None or voltage <= 0.0 or voltage > BATTERY_PROTOCOL_MAX_V:
                self.telemetry.battery_voltage = None
                self.telemetry.battery_invalid = True
                self._battery_monitor.reset()
            else:
                self.telemetry.battery_voltage = voltage
                self.telemetry.battery_invalid = False
                if (
                    self.settings.battery_plausible_min
                    <= voltage
                    <= self.settings.battery_plausible_max
                ):
                    self._battery_monitor.update(voltage, now)
                else:
                    self._battery_monitor.reset()
            self._mark_driver_telemetry()

    def _on_odom(self, msg: Any) -> None:
        now = time.monotonic()
        with self._lock:
            try:
                x = _finite(msg.pose.pose.position.x)
                y = _finite(msg.pose.pose.position.y)
                yaw = _finite(_quaternion_to_yaw(msg.pose.pose.orientation))
                linear = _finite(msg.twist.twist.linear.x)
                angular = _finite(msg.twist.twist.angular.z)
            except (AttributeError, TypeError, ValueError):
                x = y = yaw = linear = angular = None
            self.telemetry.odom_stamp = now
            if x is None or y is None or yaw is None or linear is None or angular is None:
                self.telemetry.odom_invalid = True
            else:
                self.telemetry.pose_x = x
                self.telemetry.pose_y = y
                self.telemetry.pose_yaw = yaw
                self.telemetry.linear_velocity = linear
                self.telemetry.angular_velocity = angular
                self.telemetry.odom_invalid = False
                self._orientation.update(yaw, angular, now)
            self._mark_driver_telemetry()

    def _on_sonar(self, msg: Any) -> None:
        with self._lock:
            raw_ranges = list(getattr(msg, "ranges", []) or [])
            declared = getattr(msg, "ranges_count", None)
            try:
                declared_count = int(declared) if declared is not None else len(raw_ranges)
            except (TypeError, ValueError):
                declared_count = len(raw_ranges)
            usable = min(SONAR_COUNT, len(raw_ranges), max(0, declared_count))
            raw: list[float | None] = [None] * SONAR_COUNT
            for index in range(usable):
                try:
                    raw[index] = float(raw_ranges[index])
                except (TypeError, ValueError):
                    # Keep malformed entries as a non-finite value so they are
                    # classified as "invalid", distinct from a missing reading.
                    raw[index] = float("nan")
            self.telemetry.sonar_raw = raw
            self.telemetry.sonar = [
                float(value)
                if value is not None and 0.0 <= value <= SONAR_MAX_RANGE_M
                else 0.0
                for value in raw
            ]
            self.telemetry.sonar_stamp = time.monotonic()
            self._mark_driver_telemetry()

    def _on_stall(self, msg: Any) -> None:
        with self._lock:
            left = bool(getattr(msg, "left", False))
            right = bool(getattr(msg, "right", False))
            left_vel = _finite(getattr(msg, "left_vel", None))
            right_vel = _finite(getattr(msg, "right_vel", None))
            self.telemetry.stall_stamp = time.monotonic()
            if left_vel is None or right_vel is None:
                self.telemetry.stall_invalid = True
            else:
                self.telemetry.motor_stall_left = left
                self.telemetry.motor_stall_right = right
                self.telemetry.motor_stall_left_vel = left_vel
                self.telemetry.motor_stall_right_vel = right_vel
                self.telemetry.stall_invalid = False
            self._mark_driver_telemetry()

    def publish_twist(self, linear_x: float, angular_z: float) -> None:
        if self._cmd_vel_pub is None or not self.telemetry.ros_connected:
            if linear_x != 0.0 or angular_z != 0.0:
                log.warning("Dropping non-zero twist because ROS bridge is unavailable: linear=%.3f angular=%.3f", linear_x, angular_z)
            return
        from geometry_msgs.msg import Twist

        msg = Twist()
        msg.linear.x = float(linear_x)
        msg.angular.z = float(angular_z)
        self._cmd_vel_pub.publish(msg)
        with self._lock:
            self._last_twist = (float(linear_x), float(angular_z))

    def publish_motor_state(self, state: int) -> None:
        if self._motor_cmd_pub is None or not self.telemetry.ros_connected:
            log.warning("Dropping motor_state command because ROS bridge is unavailable: state=%s", state)
            return
        from p2os_msgs.msg import MotorState

        msg = MotorState()
        msg.state = int(state)
        self._motor_cmd_pub.publish(msg)
        with self._lock:
            self._last_motor_state = int(state)


class SimulatedRosBridge(BaseRosBridge):
    """Explicit opt-in simulator for validating the web stack without hardware."""

    def __init__(self, settings: Settings) -> None:
        super().__init__(settings)
        self._thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        self._driver_online = False
        self._sim_twist = (0.0, 0.0)
        self._sim_battery_voltage = 12.5

    def set_driver_online(self, online: bool) -> None:
        now = time.monotonic()
        with self._lock:
            self._driver_online = bool(online)
            self.telemetry.driver_connected = bool(online)
            if online:
                self.telemetry.driver_telemetry_stamp = now
                self.telemetry.battery_voltage = self._sim_battery_voltage
                self.telemetry.battery_stamp = now
                self.telemetry.battery_invalid = False
                self._battery_monitor.reset()
                self._battery_monitor.update(self._sim_battery_voltage, now)
                self.telemetry.sonar_raw = [
                    round(1.5 + 0.15 * math.sin(now * 0.5 + i * 0.4), 3)
                    for i in range(SONAR_COUNT)
                ]
                self.telemetry.sonar = list(self.telemetry.sonar_raw)
                self.telemetry.sonar_stamp = now
                self.telemetry.odom_stamp = now
                self.telemetry.odom_invalid = False
                self.telemetry.motor_enabled = False
                self.telemetry.motor_raw = 0
                self.telemetry.motor_invalid = False
                self.telemetry.motor_stamp = now
                self.telemetry.motor_stall_left = False
                self.telemetry.motor_stall_right = False
                self.telemetry.motor_stall_left_vel = 0.0
                self.telemetry.motor_stall_right_vel = 0.0
                self.telemetry.stall_invalid = False
                self.telemetry.stall_stamp = now
                self._orientation.reset()
                self._orientation.update(self.telemetry.pose_yaw, 0.0, now)
            else:
                self.telemetry.driver_telemetry_stamp = None
                self.telemetry.battery_stamp = None
                self.telemetry.battery_voltage = None
                self.telemetry.battery_invalid = False
                self.telemetry.sonar_stamp = None
                self.telemetry.sonar_raw = [None] * SONAR_COUNT
                self.telemetry.sonar = [0.0] * SONAR_COUNT
                self.telemetry.odom_stamp = None
                self.telemetry.odom_invalid = False
                self.telemetry.motor_enabled = False
                self.telemetry.motor_raw = None
                self.telemetry.motor_stamp = None
                self.telemetry.motor_invalid = False
                self.telemetry.stall_stamp = None
                self.telemetry.stall_invalid = False
                self.telemetry.motor_stall_left = False
                self.telemetry.motor_stall_right = False
                self._sim_twist = (0.0, 0.0)
                self.telemetry.linear_velocity = 0.0
                self.telemetry.angular_velocity = 0.0
                self._battery_monitor.reset()
                self._orientation.reset()

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        with self._lock:
            self.telemetry.ros_connected = True
            self.telemetry.sonar = [0.0] * SONAR_COUNT
            self.telemetry.sonar_raw = [None] * SONAR_COUNT
        self._thread = threading.Thread(target=self._run, name="sim-ros-bridge", daemon=True)
        self._thread.start()
        log.warning("PIONEER_SIMULATION=1: using simulated ROS bridge (no hardware commands)")

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        with self._lock:
            self.telemetry.ros_connected = False
            self.telemetry.driver_connected = False

    def _run(self) -> None:
        last = time.monotonic()
        while not self._stop_event.is_set():
            time.sleep(0.05)
            now = time.monotonic()
            dt = min(max(0.0, now - last), 0.5)
            last = now
            with self._lock:
                if not self._driver_online:
                    continue
                linear, angular = self._sim_twist
                if self.telemetry.motor_enabled:
                    self.telemetry.pose_yaw = wrap_angle(self.telemetry.pose_yaw + angular * dt)
                    self.telemetry.pose_x += linear * math.cos(self.telemetry.pose_yaw) * dt
                    self.telemetry.pose_y += linear * math.sin(self.telemetry.pose_yaw) * dt
                    self.telemetry.linear_velocity = linear
                    self.telemetry.angular_velocity = angular
                    self._sim_battery_voltage = max(
                        10.5, self._sim_battery_voltage - abs(linear) * dt * 0.005
                    )
                else:
                    self.telemetry.linear_velocity = 0.0
                    self.telemetry.angular_velocity = 0.0
                self.telemetry.pose_yaw = wrap_angle(self.telemetry.pose_yaw)
                self._orientation.update(self.telemetry.pose_yaw, angular, now)
                self.telemetry.odom_stamp = now
                self.telemetry.odom_invalid = False
                self.telemetry.driver_telemetry_stamp = now
                self.telemetry.driver_connected = True

                self.telemetry.battery_voltage = round(self._sim_battery_voltage, 1)
                self.telemetry.battery_invalid = False
                self.telemetry.battery_stamp = now
                self._battery_monitor.update(self.telemetry.battery_voltage, now)

                self.telemetry.sonar_raw = [
                    round(1.5 + 0.15 * math.sin(now * 0.5 + i * 0.4), 3)
                    for i in range(SONAR_COUNT)
                ]
                self.telemetry.sonar = list(self.telemetry.sonar_raw)
                self.telemetry.sonar_stamp = now

                self.telemetry.motor_raw = 1 if self.telemetry.motor_enabled else 0
                self.telemetry.motor_invalid = False
                self.telemetry.motor_stamp = now
                self.telemetry.motor_stall_left = False
                self.telemetry.motor_stall_right = False
                self.telemetry.motor_stall_left_vel = 0.0
                self.telemetry.motor_stall_right_vel = 0.0
                self.telemetry.stall_invalid = False
                self.telemetry.stall_stamp = now

    def publish_twist(self, linear_x: float, angular_z: float) -> None:
        with self._lock:
            self._last_twist = (float(linear_x), float(angular_z))
            if self._driver_online and self.telemetry.motor_enabled:
                self._sim_twist = (float(linear_x), float(angular_z))
            else:
                self._sim_twist = (0.0, 0.0)

    def publish_motor_state(self, state: int) -> None:
        now = time.monotonic()
        with self._lock:
            self._last_motor_state = int(state)
            if self._driver_online:
                self.telemetry.motor_enabled = int(state) == 1
                self.telemetry.motor_raw = int(state) if int(state) in (0, 1) else None
                self.telemetry.motor_invalid = int(state) not in (0, 1)
                self.telemetry.motor_stamp = now
                self.telemetry.driver_telemetry_stamp = now
