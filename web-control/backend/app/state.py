"""Shared telemetry and status data structures."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from typing import Any

from app.telemetry import SONAR_COUNT

__all__ = ["SONAR_COUNT", "TelemetrySnapshot"]


def _finite(value: float | None, default: float = 0.0) -> float:
    if value is None or not math.isfinite(value):
        return default
    return float(value)


@dataclass
class TelemetrySnapshot:
    driver_connected: bool = False
    ros_connected: bool = False
    motor_enabled: bool = False
    battery_voltage: float | None = None
    linear_velocity: float = 0.0
    angular_velocity: float = 0.0
    pose_x: float = 0.0
    pose_y: float = 0.0
    pose_yaw: float = 0.0
    odom_stamp: float | None = None
    motor_stall_left: bool = False
    motor_stall_right: bool = False
    motor_stall_left_vel: float = 0.0
    motor_stall_right_vel: float = 0.0
    sonar: list[float] = field(default_factory=lambda: [0.0] * SONAR_COUNT)
    driver_telemetry_stamp: float | None = None
    motor_stamp: float | None = None

    # Raw per-topic state / validity flags used to derive the quality views.
    battery_stamp: float | None = None
    battery_invalid: bool = False
    sonar_raw: list[float | None] = field(default_factory=lambda: [None] * SONAR_COUNT)
    sonar_stamp: float | None = None
    motor_raw: int | None = None
    motor_invalid: bool = False
    stall_stamp: float | None = None
    stall_invalid: bool = False
    odom_invalid: bool = False

    # Structured views filled by BaseRosBridge.snapshot().
    battery_view: dict[str, Any] | None = None
    odometry_view: dict[str, Any] | None = None
    sonar_view: dict[str, Any] | None = None
    motor_view: dict[str, Any] | None = None
    stall_view: dict[str, Any] | None = None

    def is_driver_fresh(self, timeout: float) -> bool:
        return self.driver_telemetry_stamp is not None and (time.monotonic() - self.driver_telemetry_stamp) <= timeout

    def is_odom_fresh(self, timeout: float) -> bool:
        return (
            self.odom_stamp is not None
            and not self.odom_invalid
            and (time.monotonic() - self.odom_stamp) <= timeout
        )

    def is_motor_fresh(self, timeout: float) -> bool:
        return (
            self.motor_stamp is not None
            and not self.motor_invalid
            and (time.monotonic() - self.motor_stamp) <= timeout
        )

    def to_dict(self) -> dict[str, Any]:
        stall = self.stall_view or {}
        stall_fresh = stall.get("quality") == "fresh"
        return {
            "battery_voltage": None if self.battery_voltage is None else round(_finite(self.battery_voltage), 2),
            "motor_enabled": bool(self.motor_enabled),
            "linear_velocity": round(_finite(self.linear_velocity), 4),
            "angular_velocity": round(_finite(self.angular_velocity), 4),
            "pose": {
                "x": round(_finite(self.pose_x), 4),
                "y": round(_finite(self.pose_y), 4),
                "yaw": round(_finite(self.pose_yaw), 4),
            },
            "sonar": [round(_finite(v), 3) for v in self.sonar[:SONAR_COUNT]],
            "stall": {
                "left": bool(self.motor_stall_left) if stall_fresh else False,
                "right": bool(self.motor_stall_right) if stall_fresh else False,
                "left_vel": round(_finite(self.motor_stall_left_vel), 4) if stall_fresh else 0.0,
                "right_vel": round(_finite(self.motor_stall_right_vel), 4) if stall_fresh else 0.0,
            },
            "battery": self.battery_view,
            "odometry": self.odometry_view,
            "sonar_info": self.sonar_view,
            "motor_state": self.motor_view,
            "stall_info": self.stall_view,
            "driver_connected": bool(self.driver_connected),
            "ros_connected": bool(self.ros_connected),
        }
