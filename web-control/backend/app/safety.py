"""Command validation, watchdog, emergency stop and 360-degree spin control."""

from __future__ import annotations

import logging
import math
import threading
import time
from dataclasses import dataclass
from typing import Any

from app.config import Settings
from app.driver_manager import DriverManager
from app.ros_bridge import BaseRosBridge

log = logging.getLogger(__name__)

DIRECTIONS = ("forward", "backward", "left", "right")
TWO_PI = 2.0 * math.pi


class CommandError(ValueError):
    """Raised when a command is rejected by the safety layer."""


def validate_speed(value: Any, limit: float, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise CommandError(f"{name} deve ser um número")
    number = float(value)
    if not math.isfinite(number) or number < 0.0:
        raise CommandError(f"{name} deve ser finito e não negativo")
    if number > limit + 1e-9:
        raise CommandError(f"{name} ({number:.3f}) excede o limite de {limit:.3f}")
    return number


def direction_to_twist(direction: str, linear_speed: float, angular_speed: float) -> tuple[float, float]:
    """Map a directional command to (linear.x, angular.z) in m/s and rad/s."""
    if direction == "forward":
        return linear_speed, 0.0
    if direction == "backward":
        return -linear_speed, 0.0
    if direction == "left":
        return 0.0, angular_speed
    if direction == "right":
        return 0.0, -angular_speed
    raise CommandError(f"Direção inválida: {direction}")


def shortest_angle_delta(from_yaw: float, to_yaw: float) -> float:
    """Signed shortest angular difference in [-pi, pi], handling wrap-around."""
    return math.atan2(math.sin(to_yaw - from_yaw), math.cos(to_yaw - from_yaw))


@dataclass
class SpinState:
    last_odom_stamp: float
    direction: str
    sign: int
    angular_speed: float
    accumulated_rad: float = 0.0
    last_moving_stamp: float = 0.0


class SafetyController:
    """Single authority for all motion commands sent to the robot."""

    def __init__(self, settings: Settings, bridge: BaseRosBridge, driver: DriverManager) -> None:
        self.settings = settings
        self.bridge = bridge
        self.driver = driver
        self._lock = threading.RLock()
        self.audit = None

        self._clients: set[str] = set()
        self._active_client_id: str | None = None

        self._active_direction: str | None = None
        self._last_command_monotonic: float | None = None
        self._selected_linear_speed = min(0.15, settings.max_linear_speed)
        self._selected_angular_speed = min(0.40, settings.max_angular_speed)

        self._estop_active = False
        self._watchdog_locked = False
        self._watchdog_reason: str | None = None
        self._spin: SpinState | None = None
        self._spin_result: str | None = None
        self._spin_calibration_gain = settings.spin_calibration_gain

    def _audit(self, event: str, **fields: Any) -> None:
        audit = getattr(self, "audit", None)
        if audit is not None:
            try:
                audit.log(event, **fields)
            except Exception:
                log.warning("audit log failed for %s", event, exc_info=True)

    # ------------------------------------------------------------------ status

    def status(self) -> dict[str, Any]:
        with self._lock:
            snap = self.bridge.snapshot()
            spin_active = self._spin is not None
            progress = (
                min(1.0, abs(self._spin.accumulated_rad) / TWO_PI) if self._spin is not None else 0.0
            )
            return {
                "driver": self.driver.status(),
                "driver_connected": self.driver.state == "connected" and snap.driver_connected,
                "ros_connected": snap.ros_connected,
                "motor_enabled": snap.motor_enabled,
                "motor_state": snap.motor_view,
                "estop_active": self._estop_active,
                "watchdog_locked": self._watchdog_locked,
                "watchdog_reason": self._watchdog_reason,
                "active_direction": self._active_direction,
                "selected_linear_speed": self._selected_linear_speed,
                "selected_angular_speed": self._selected_angular_speed,
                "limits": {
                    "linear": self.settings.max_linear_speed,
                    "angular": self.settings.max_angular_speed,
                },
                "publish_hz": self.settings.publish_hz,
                "command_timeout": self.settings.command_timeout,
                "simulation": self.settings.simulation,
                "active_client_id": self._active_client_id,
                "control_owner_present": self._active_client_id is not None,
                "spin": {
                    "active": spin_active,
                    "progress": round(progress, 4),
                    "direction": self._spin.direction if self._spin else None,
                    "last_result": self._spin_result,
                    "calibration_gain": round(self._spin_calibration_gain, 4),
                },
            }

    def telemetry_message(self) -> dict[str, Any]:
        with self._lock:
            snap = self.bridge.snapshot()
            status = self.status()
            return {
                "type": "telemetry",
                "simulation": self.settings.simulation,
                "status": status,
                "timeouts": {
                    "odom": self.settings.odom_timeout,
                    "battery": self.settings.battery_timeout,
                    "sonar": self.settings.sonar_timeout,
                    "motor": self.settings.motor_timeout,
                    "stall": self.settings.stall_timeout,
                },
                **snap.to_dict(),
            }

    # ------------------------------------------------------------ client lock

    def register_client(self, client_id: str) -> bool:
        """Register a WS client; returns True if it is the active controller."""
        with self._lock:
            self._clients.add(client_id)
            if self._active_client_id is None:
                self._active_client_id = client_id
                return True
            return self._active_client_id == client_id

    def unregister_client(self, client_id: str) -> None:
        with self._lock:
            self._clients.discard(client_id)
            if self._active_client_id != client_id:
                return
            # Never auto-promote another client: control handover must be explicit.
            self._active_client_id = None
            # Loss of the controlling operator latches the watchdog.
            self._active_direction = None
            self._last_command_monotonic = None
            self._cancel_spin("perda de conexão")
            self._watchdog_locked = True
            self._watchdog_reason = "perda de conexão com o operador"
            self.bridge.publish_twist(0.0, 0.0)
            log.warning("active operator %s disconnected; watchdog locked and control released", client_id)
            self._audit("operator_disconnected_watchdog_locked", client_id=client_id)

    # --------------------------------------------------------------- messages

    def handle_message(self, client_id: str | None, message: Any) -> list[dict[str, Any]]:
        if not isinstance(message, dict):
            raise CommandError("Mensagem deve ser um objeto JSON")
        msg_type = message.get("type")
        if msg_type == "ping":
            return [{"type": "pong"}]

        with self._lock:
            # HTTP callers (client_id None) are allowed for safety actions, but
            # must not conflict with an active WS operator for non-safety control.
            if client_id is None and self._active_client_id is not None and msg_type not in {"stop", "estop"}:
                raise CommandError(
                    "Um operador WebSocket está com o controle ativo; ações de controle por HTTP foram bloqueadas para evitar conflito"
                )

            if msg_type == "claim_control":
                if client_id is None:
                    raise CommandError("Assumir controle requer uma sessão WebSocket")
                if self._active_client_id == client_id:
                    return [{"type": "ack", "action": "claim_control", "active": True}]
                if self._active_client_id is None:
                    self._active_client_id = client_id
                    log.info("control claimed by %s", client_id)
                    self._audit("control_claimed", client_id=client_id)
                    return [{"type": "ack", "action": "claim_control", "active": True}]
                raise CommandError("Outro dispositivo está com o controle ativo")

            if client_id is not None and self._active_client_id != client_id:
                # Safety actions remain available to authenticated WS clients.
                if msg_type in {"stop", "estop"}:
                    pass
                else:
                    if self._active_client_id is None:
                        raise CommandError("Nenhum operador ativo. Assuma o controle antes de enviar comandos.")
                    raise CommandError("Outro dispositivo está com o controle ativo")

            if msg_type == "movement":
                return self._handle_movement(message)
            if msg_type == "stop":
                self._cancel_spin("parada solicitada")
                self._active_direction = None
                self._last_command_monotonic = None
                self.bridge.publish_twist(0.0, 0.0)
                return [{"type": "ack", "action": "stop"}]
            if msg_type == "spin_360":
                return self._handle_spin_360(message)
            if msg_type == "estop":
                self._activate_estop()
                return [{"type": "ack", "action": "estop"}]
            if msg_type == "reset_estop":
                if not self._estop_active:
                    raise CommandError("Parada de emergência não está ativa")
                self._estop_active = False
                self._spin_result = None
                log.warning("emergency stop reset by operator %s; motors remain disabled", client_id)
                self._audit("estop_reset", client_id=client_id)
                return [{"type": "ack", "action": "reset_estop"}]
            if msg_type == "resume":
                if not self._watchdog_locked:
                    raise CommandError("Não há bloqueio de watchdog para liberar")
                if self._estop_active:
                    raise CommandError("Parada de emergência ativa; libere a emergência primeiro")
                if self.driver.state != "connected" or not self.bridge.snapshot().driver_connected:
                    raise CommandError("Driver desconectado; não é possível retomar o movimento")
                self._watchdog_locked = False
                self._watchdog_reason = None
                self._active_direction = None
                self._last_command_monotonic = None
                log.info("watchdog lock cleared by operator %s", client_id)
                self._audit("watchdog_resumed", client_id=client_id)
                return [{"type": "ack", "action": "resume"}]

            raise CommandError(f"Tipo de mensagem desconhecido: {msg_type}")

    def _check_motion_gates(self) -> None:
        if self._estop_active:
            raise CommandError("Parada de emergência ativa; libere a emergência antes de movimentar")
        if self._watchdog_locked:
            raise CommandError("Controle bloqueado pelo watchdog; envie 'resume' para retomar")
        if self.driver.state != "connected":
            raise CommandError("Driver desconectado; ligue o driver antes de movimentar")
        snap = self.bridge.snapshot()
        if not snap.driver_connected:
            raise CommandError("Sem telemetria do Pioneer; comunicação com o driver não confirmada")
        if not snap.is_motor_fresh(self.settings.motor_timeout):
            raise CommandError("Telemetria de motores ausente ou desatualizada; aguarde uma leitura atual de /motor_state")
        if not snap.motor_enabled:
            raise CommandError("Motores desabilitados; habilite os motores antes de movimentar")

    def _handle_movement(self, message: dict[str, Any]) -> list[dict[str, Any]]:
        direction = message.get("direction")
        if direction not in DIRECTIONS:
            raise CommandError(f"Direção inválida: {direction!r}")
        if self._spin is not None:
            raise CommandError("Giro de 360° em andamento; aguarde a conclusão ou pressione Parar")

        linear = self._selected_linear_speed
        angular = self._selected_angular_speed
        if "linear_speed" in message and message["linear_speed"] is not None:
            linear = validate_speed(message["linear_speed"], self.settings.max_linear_speed, "linear_speed")
        if "angular_speed" in message and message["angular_speed"] is not None:
            angular = validate_speed(message["angular_speed"], self.settings.max_angular_speed, "angular_speed")

        self._check_motion_gates()

        self._selected_linear_speed = linear
        self._selected_angular_speed = angular
        self._active_direction = direction
        self._last_command_monotonic = time.monotonic()
        return []

    def _handle_spin_360(self, message: dict[str, Any]) -> list[dict[str, Any]]:
        self._check_motion_gates()

        direction = message.get("direction", "left")
        if direction not in ("left", "right"):
            raise CommandError("Direção do giro deve ser 'left' ou 'right'")

        angular = self._selected_angular_speed
        if "angular_speed" in message and message["angular_speed"] is not None:
            angular = validate_speed(message["angular_speed"], self.settings.max_angular_speed, "angular_speed")
        if angular < 0.01:
            angular = min(self.settings.max_angular_speed, 0.10)

        snap = self.bridge.snapshot()
        if (
            snap.odom_stamp is None
            or getattr(snap, "odom_invalid", False)
            or not snap.is_odom_fresh(self.settings.spin_odom_timeout)
        ):
            raise CommandError(
                "Odometria indisponível, inválida ou desatualizada; não é possível confirmar um giro de 360°"
            )

        self._active_direction = None
        self._last_command_monotonic = None
        self._spin_result = None
        now = time.monotonic()
        self._spin = SpinState(
            last_odom_stamp=snap.odom_stamp,
            last_moving_stamp=now,
            direction=direction,
            sign=1 if direction == "left" else -1,
            angular_speed=angular,
        )
        log.info("360 spin started: direction=%s speed=%.3f rad/s", direction, angular)
        return [{"type": "ack", "action": "spin_360", "direction": direction}]

    def _activate_estop(self) -> None:
        self._estop_active = True
        self._active_direction = None
        self._last_command_monotonic = None
        self._cancel_spin("parada de emergência")
        self.bridge.publish_twist(0.0, 0.0)
        self.bridge.publish_motor_state(0)
        log.warning("EMERGENCY STOP activated")
        self._audit("estop_activated")

    def _cancel_spin(self, reason: str) -> None:
        if self._spin is not None:
            self._spin = None
            self._spin_result = f"cancelado: {reason}"

    # ------------------------------------------------------------ control loop

    def force_stop_publish(self) -> None:
        """Immediate zero-velocity publication, used by driver shutdown."""
        with self._lock:
            self._active_direction = None
            self._last_command_monotonic = None
            self._cancel_spin("driver encerrando")
            self.bridge.publish_twist(0.0, 0.0)

    def set_motor_state(self, state: int) -> dict[str, Any]:
        """Validate motor command and publish it; returns current confirmation."""
        if state not in (0, 1):
            raise CommandError("Estado de motor inválido (use 0 ou 1)")
        with self._lock:
            if state == 1:
                if self._estop_active:
                    raise CommandError("Parada de emergência ativa; libere a emergência antes de habilitar motores")
                if self.driver.state != "connected":
                    raise CommandError("Driver desconectado; ligue o driver antes de habilitar motores")
                if not self.bridge.snapshot().driver_connected:
                    raise CommandError("Sem telemetria do Pioneer; não é possível habilitar motores")
            self.bridge.publish_twist(0.0, 0.0)
            self._active_direction = None
            self._last_command_monotonic = None
            self._cancel_spin("comando de motores")
            self.bridge.publish_motor_state(state)
            log.info("motor state command=%d", state)
            return self.status()

    def get_spin_calibration_gain(self) -> float:
        with self._lock:
            return self._spin_calibration_gain

    def set_spin_calibration_gain(self, gain: object) -> float:
        """Adjust spin calibration at runtime; persistent value goes in backend/.env."""
        if isinstance(gain, bool) or not isinstance(gain, (int, float)):
            raise CommandError("Ganho de calibração deve ser numérico")
        value = float(gain)
        if not math.isfinite(value) or not 0.7 <= value <= 1.5:
            raise CommandError("Ganho de calibração deve estar entre 0,7 e 1,5")
        with self._lock:
            self._spin_calibration_gain = value
            log.info("spin calibration gain set to %.4f", value)
            return value

    def run_control_cycle(self) -> None:
        """Publish the commanded twist (or zero) once per control period."""
        with self._lock:
            snap = self.bridge.snapshot()
            driver_ok = self.driver.state == "connected" and snap.driver_connected
            can_move = (
                driver_ok
                and snap.is_motor_fresh(self.settings.motor_timeout)
                and snap.motor_enabled
                and not self._estop_active
                and not self._watchdog_locked
            )

            if not can_move:
                if self._active_direction is not None or self._spin is not None:
                    log.info("motion inhibited (driver_ok=%s motors=%s estop=%s watchdog=%s)",
                             driver_ok, snap.motor_enabled, self._estop_active, self._watchdog_locked)
                self._active_direction = None
                self._last_command_monotonic = None
                self._cancel_spin("perda das condições de segurança")
                self.bridge.publish_twist(0.0, 0.0)
                return

            now = time.monotonic()

            # Command staleness watchdog for held directional buttons.
            if self._active_direction is not None and self._last_command_monotonic is not None:
                if now - self._last_command_monotonic > self.settings.command_timeout:
                    self._active_direction = None
                    self._last_command_monotonic = None
                    self._watchdog_locked = True
                    self._watchdog_reason = "timeout de comando (200 ms)"
                    log.warning("command watchdog triggered: stale movement command")
                    self.bridge.publish_twist(0.0, 0.0)
                    return

            if self._spin is not None:
                self._update_spin(self._spin, snap, now)

            if self._spin is not None:
                # Proportional approach over the final degrees reduces coasting
                # overshoot when the motors decelerate.
                remaining = TWO_PI - self._spin.accumulated_rad
                angular = self._spin.angular_speed
                if remaining <= self.settings.spin_approach_rad:
                    angular *= max(0.20, remaining / self.settings.spin_approach_rad)
                target = (0.0, self._spin.sign * angular)
            elif self._active_direction is not None:
                target = direction_to_twist(
                    self._active_direction,
                    self._selected_linear_speed,
                    self._selected_angular_speed,
                )
            else:
                target = (0.0, 0.0)

            self.bridge.publish_twist(target[0], target[1])

    def _update_spin(self, spin: SpinState, snap: Any, now: float) -> None:
        """Integrate measured rotation from /odom angular velocity.

        The Pioneer's SIP pose orientation may remain static on some units even
        while wheel encoders report rotation via /odom.twist.twist.angular.z.
        Integrating that measured rate works in both cases and still fails safe
        when odometry goes stale or the robot is unable to rotate.
        """
        if (
            snap.odom_stamp is None
            or getattr(snap, "odom_invalid", False)
            or now - snap.odom_stamp > self.settings.spin_odom_timeout
        ):
            self._cancel_spin("odometria desatualizada")
            self._spin_result = "falha: odometria desatualizada"
            log.error("360 spin aborted: stale or invalid odometry")
            return
        if snap.odom_stamp <= spin.last_odom_stamp:
            return

        dt = snap.odom_stamp - spin.last_odom_stamp
        measured = float(snap.angular_velocity) * spin.sign
        if measured > 0.01:
            spin.accumulated_rad += measured * dt * self._spin_calibration_gain
            spin.last_moving_stamp = now
        elif now - spin.last_moving_stamp > self.settings.spin_stall_timeout:
            self._cancel_spin("rotação não detectada")
            self._spin_result = "falha: rotação não detectada (verifique motores/obstáculos)"
            log.error("360 spin aborted: no rotation measured for %.1fs", self.settings.spin_stall_timeout)
            return

        spin.last_odom_stamp = snap.odom_stamp

        if spin.accumulated_rad >= TWO_PI - self.settings.spin_complete_tolerance_rad:
            completed_deg = math.degrees(spin.accumulated_rad)
            deviation = completed_deg - 360.0
            self._spin = None
            self._spin_result = f"concluído ({completed_deg:.1f}°, desvio {deviation:+.1f}°)"
            log.info("360 spin completed: %.1f deg (desvio %+.1f deg)", completed_deg, deviation)
