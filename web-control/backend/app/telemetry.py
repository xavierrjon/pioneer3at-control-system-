"""Pure telemetry interpretation helpers (battery, sonar, orientation, freshness).

Keeping these rules independent from ROS and FastAPI makes them deterministic and
easy to test without hardware.
"""

from __future__ import annotations

import math
from typing import Any, Literal

SONAR_COUNT = 16
SONAR_MAX_RANGE_M = 5.0
# ARCOS/P2OS reports 5000 mm (5.0 m) when a sonar has no echo. The driver keeps
# the raw millimetre value and divides by 1000, so 5.0 m reaches ROS as 5.0.
SONAR_NO_ECHO_MIN_M = 4.9

Quality = Literal["fresh", "stale", "unavailable", "invalid"]
BatteryLevel = Literal["low", "medium", "high", "unknown"]


def _finite_number(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def wrap_angle(rad: float) -> float:
    """Wrap an angle in radians to [-pi, pi]."""
    return (rad + math.pi) % (2.0 * math.pi) - math.pi


def shortest_angle_delta(from_yaw: float, to_yaw: float) -> float:
    return math.atan2(math.sin(to_yaw - from_yaw), math.cos(to_yaw - from_yaw))


def freshness(stamp: float | None, now: float, timeout: float) -> tuple[Quality, int | None]:
    """Return quality and age in milliseconds for a receipt timestamp."""
    if stamp is None:
        return "unavailable", None
    age_s = max(0.0, now - stamp)
    age_ms = int(round(age_s * 1000.0))
    if age_s > timeout:
        return "stale", age_ms
    return "fresh", age_ms


class BatteryMonitor:
    """Three-level voltage classifier with hysteresis and sustained recovery.

    Voltage is the pack voltage reported by ARCOS (0.1 V resolution). This is
    deliberately qualitative: it does not claim a state-of-charge percentage.
    Dangerous drops to ``low`` are immediate; upward transitions (and the
    high->medium transition) must be sustained for ``hold_s`` seconds.
    """

    def __init__(self, low: float, high: float, hysteresis: float, hold_s: float) -> None:
        self.low = float(low)
        self.high = float(high)
        self.hysteresis = max(0.0, float(hysteresis))
        self.hold_s = max(0.0, float(hold_s))
        self.level: BatteryLevel | None = None
        self._candidate: BatteryLevel | None = None
        self._candidate_since: float | None = None

    def reset(self) -> None:
        self.level = None
        self._clear_candidate()

    def _clear_candidate(self) -> None:
        self._candidate = None
        self._candidate_since = None

    def _advance(self, target: BatteryLevel, now: float) -> None:
        if self._candidate != target or self._candidate_since is None:
            self._candidate = target
            self._candidate_since = now
        if now - self._candidate_since >= self.hold_s:
            self.level = target
            self._clear_candidate()

    def update(self, voltage: float, now: float) -> BatteryLevel:
        """Feed one valid, plausible voltage sample and return the stable level."""
        if voltage <= self.low:
            self.level = "low"
            self._clear_candidate()
            return self.level

        if self.level is None:
            self.level = "high" if voltage >= self.high else "medium"
            self._clear_candidate()
            return self.level

        if self.level == "low":
            if voltage > self.low + self.hysteresis:
                self._advance("medium", now)
            else:
                self._clear_candidate()
        elif self.level == "medium":
            if voltage >= self.high + self.hysteresis:
                self._advance("high", now)
            else:
                self._clear_candidate()
        elif self.level == "high":
            if voltage < self.high - self.hysteresis:
                self._advance("medium", now)
            else:
                self._clear_candidate()

        return self.level


def classify_sonar(
    raw_values: list[float | None],
    group_quality: Quality,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Classify the 16 sonar channels consistently for API and UI."""
    counts: dict[str, int] = {
        "valid": 0,
        "no_echo": 0,
        "no_reading": 0,
        "invalid": 0,
        "stale": 0,
        "unavailable": 0,
    }
    sensors: list[dict[str, Any]] = []

    for index in range(SONAR_COUNT):
        raw = raw_values[index] if index < len(raw_values) else None
        number = _finite_number(raw)

        if group_quality == "stale":
            state = "stale"
        elif group_quality == "unavailable":
            state = "unavailable"
        elif group_quality == "invalid":
            state = "invalid"
        elif raw is None:
            state = "no_reading"
        elif number is None:
            state = "invalid"
        elif number < 0.0 or number > SONAR_MAX_RANGE_M + 1e-6:
            state = "invalid"
        elif number == 0.0:
            state = "no_reading"
        elif number >= SONAR_NO_ECHO_MIN_M:
            state = "no_echo"
        else:
            state = "valid"

        counts[state] += 1
        sensors.append(
            {
                "index": index,
                "range": round(number, 3) if number is not None and number >= 0.0 else None,
                "state": state,
            }
        )

    return sensors, counts


class OrientationTracker:
    """Detect a stuck /odom yaw and provide an explicitly labelled estimate.

    Some Pioneer units keep pose.pose.orientation yaw at 0 while wheel encoders
    still report rotation in twist.twist.angular.z. When that is observed, we
    flag the measured orientation as unreliable and integrate angular.z so the
    UI can show a clearly marked estimate instead of a frozen heading.
    """

    STATIC_ROTATION_THRESHOLD_RAD_S = 0.03
    STATIC_OBSERVATION_S = 0.5
    YAW_CHANGE_EPS_RAD = 0.05

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.reliable = True
        self.measured_yaw = 0.0
        self.estimated_yaw = 0.0
        self._reference_yaw = 0.0
        self._rotation_time = 0.0
        self._last_time: float | None = None

    def update(self, yaw: float, angular_z: float, now: float) -> None:
        dt = 0.0
        if self._last_time is not None:
            dt = min(max(0.0, now - self._last_time), 0.5)
            self.estimated_yaw = wrap_angle(self.estimated_yaw + angular_z * dt)
        else:
            self.estimated_yaw = wrap_angle(yaw)
            self._reference_yaw = yaw
        self._last_time = now
        self.measured_yaw = wrap_angle(yaw)

        delta_from_reference = abs(shortest_angle_delta(self._reference_yaw, yaw))
        if delta_from_reference > self.YAW_CHANGE_EPS_RAD:
            self._reference_yaw = yaw
            self._rotation_time = 0.0
            self.reliable = True

        if abs(angular_z) >= self.STATIC_ROTATION_THRESHOLD_RAD_S:
            self._rotation_time += dt
            if self._rotation_time >= self.STATIC_OBSERVATION_S:
                self.reliable = False
        else:
            self._rotation_time = max(0.0, self._rotation_time - dt)

    def view(self) -> dict[str, Any]:
        if self.reliable:
            return {
                "reliable": True,
                "source": "measured",
                "yaw": round(self.measured_yaw, 4),
                "reason": None,
            }
        return {
            "reliable": False,
            "source": "integrated",
            "yaw": round(self.estimated_yaw, 4),
            "reason": "yaw_static_during_rotation",
        }
