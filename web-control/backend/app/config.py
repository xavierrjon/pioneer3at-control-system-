"""Runtime configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def _bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    """Validated, immutable runtime settings."""

    host: str = "0.0.0.0"
    port: int = 8000

    max_linear_speed: float = 0.40  # m/s (limite do driver: 0.5 m/s)
    max_angular_speed: float = 0.80  # rad/s (limite do driver: 1.7453 rad/s)
    publish_hz: int = 10
    command_timeout: float = 0.20  # s

    serial_port: str = "/dev/serial/by-id/usb-1a86_USB2.0-Ser_-if00-port0"
    driver_package: str = "p2os_bringup"
    driver_launch_file: str = "p2os_driver_launch.py"
    driver_use_sonar: bool = True
    driver_start_timeout: float = 15.0
    driver_stop_timeout: float = 8.0
    motor_confirm_timeout: float = 3.0
    telemetry_timeout: float = 2.0

    # Per-topic freshness windows (seconds). The p2os driver publishes all SIP
    # topics together, so these are kept configurable and conservative.
    odom_timeout: float = 0.6
    battery_timeout: float = 1.5
    sonar_timeout: float = 1.5
    motor_timeout: float = 1.5
    stall_timeout: float = 1.5

    # Battery pack voltage classification (12 V nominal pack default).
    # ARCOS reports pack voltage with 0.1 V resolution, not state of charge.
    battery_low_voltage: float = 11.8
    battery_high_voltage: float = 12.5
    battery_hysteresis: float = 0.2
    battery_recovery_hold_s: float = 3.0
    battery_plausible_min: float = 9.0
    battery_plausible_max: float = 15.0

    control_pin: str = "1234"
    simulation: bool = False

    # Simple local brute-force protection for PIN attempts.
    pin_rate_limit_window_s: float = 10.0
    pin_rate_limit_max_attempts: int = 8
    pin_rate_limit_block_s: float = 15.0

    # Structured operational event log (JSONL). Empty disables logging.
    audit_log_path: str = "logs/pioneer-events.jsonl"

    spin_odom_timeout: float = 0.6
    spin_stall_timeout: float = 3.0
    spin_complete_tolerance_rad: float = 0.02  # ~1.1° (era 0.10 rad ≈ 5.7°)
    spin_approach_rad: float = 0.60  # desacelera gradualmente nos últimos ~34°
    spin_calibration_gain: float = 1.0  # <1 gira mais, >1 para mais cedo

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            host=os.getenv("PIONEER_HOST", "0.0.0.0"),
            port=_int("PIONEER_PORT", 8000),
            # Capped at the p2os_driver launch defaults so the UI limit always
            # matches what the driver actually accepts.
            max_linear_speed=min(0.5, max(0.01, _float("MAX_LINEAR_SPEED", 0.40))),
            max_angular_speed=min(1.5, max(0.01, _float("MAX_ANGULAR_SPEED", 0.80))),
            publish_hz=max(1, _int("PUBLISH_HZ", 10)),
            command_timeout=max(0.05, _float("COMMAND_TIMEOUT", 0.20)),
            serial_port=os.getenv("PIONEER_SERIAL_PORT", "/dev/serial/by-id/usb-1a86_USB2.0-Ser_-if00-port0"),
            driver_package=os.getenv("DRIVER_PACKAGE", "p2os_bringup"),
            driver_launch_file=os.getenv("DRIVER_LAUNCH_FILE", "p2os_driver_launch.py"),
            driver_use_sonar=_bool("DRIVER_USE_SONAR", True),
            driver_start_timeout=max(1.0, _float("DRIVER_START_TIMEOUT", 15.0)),
            driver_stop_timeout=max(1.0, _float("DRIVER_STOP_TIMEOUT", 8.0)),
            motor_confirm_timeout=max(0.3, _float("MOTOR_CONFIRM_TIMEOUT", 3.0)),
            telemetry_timeout=max(0.5, _float("TELEMETRY_TIMEOUT", 2.0)),
            odom_timeout=max(0.2, _float("ODOM_TIMEOUT", 0.6)),
            battery_timeout=max(0.2, _float("BATTERY_TIMEOUT", 1.5)),
            sonar_timeout=max(0.2, _float("SONAR_TIMEOUT", 1.5)),
            motor_timeout=max(0.2, _float("MOTOR_TIMEOUT", 1.5)),
            stall_timeout=max(0.2, _float("STALL_TIMEOUT", 1.5)),
            battery_low_voltage=max(0.1, _float("BATTERY_LOW_VOLTAGE", 11.8)),
            battery_high_voltage=max(
                max(0.1, _float("BATTERY_LOW_VOLTAGE", 11.8)) + 0.1,
                _float("BATTERY_HIGH_VOLTAGE", 12.5),
            ),
            battery_hysteresis=max(0.0, _float("BATTERY_HYSTERESIS", 0.2)),
            battery_recovery_hold_s=max(0.0, _float("BATTERY_RECOVERY_HOLD_S", 3.0)),
            battery_plausible_min=max(0.0, _float("BATTERY_PLAUSIBLE_MIN_V", 9.0)),
            battery_plausible_max=max(
                max(0.0, _float("BATTERY_PLAUSIBLE_MIN_V", 9.0)) + 1.0,
                _float("BATTERY_PLAUSIBLE_MAX_V", 15.0),
            ),
            control_pin=os.getenv("CONTROL_PIN", "1234"),
            simulation=_bool("PIONEER_SIMULATION", False),
            pin_rate_limit_window_s=max(1.0, _float("PIN_RATE_LIMIT_WINDOW_S", 10.0)),
            pin_rate_limit_max_attempts=max(1, _int("PIN_RATE_LIMIT_MAX_ATTEMPTS", 8)),
            pin_rate_limit_block_s=max(1.0, _float("PIN_RATE_LIMIT_BLOCK_S", 15.0)),
            audit_log_path=os.getenv("AUDIT_LOG_PATH", "logs/pioneer-events.jsonl").strip(),
            spin_odom_timeout=max(0.2, _float("SPIN_ODOM_TIMEOUT", 0.6)),
            spin_stall_timeout=max(1.0, _float("SPIN_STALL_TIMEOUT", 3.0)),
            spin_complete_tolerance_rad=max(0.01, _float("SPIN_COMPLETE_TOLERANCE_RAD", 0.02)),
            spin_approach_rad=max(0.1, _float("SPIN_APPROACH_RAD", 0.60)),
            spin_calibration_gain=min(1.5, max(0.7, _float("SPIN_CALIBRATION_GAIN", 1.0))),
        )

    @property
    def publish_period(self) -> float:
        return 1.0 / self.publish_hz

    @property
    def auth_enabled(self) -> bool:
        return bool(self.control_pin)


def frontend_dist_dir() -> Path:
    return Path(__file__).resolve().parents[2] / "frontend" / "dist"
