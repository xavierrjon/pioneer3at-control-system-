"""Controlled lifecycle of the p2os_driver ROS 2 process."""

from __future__ import annotations

import logging
import os
import shutil
import signal
import subprocess
import threading
import time
from pathlib import Path
from typing import Callable

from app.config import Settings
from app.ros_bridge import BaseRosBridge

log = logging.getLogger(__name__)

VALID_STATES = ("stopped", "starting", "connected", "stopping", "error")


class DriverError(RuntimeError):
    def __init__(self, message: str, state: str = "error") -> None:
        super().__init__(message)
        self.state = state


class DriverManager:
    """Starts/stops the P2OS driver without ever enabling motors on start."""

    def __init__(
        self,
        settings: Settings,
        bridge: BaseRosBridge,
        stop_motion: Callable[[], None],
    ) -> None:
        self.settings = settings
        self.bridge = bridge
        self._stop_motion = stop_motion
        self._lock = threading.RLock()
        self._state = "stopped"
        self._error: str | None = None
        self._process: subprocess.Popen[bytes] | None = None
        self.audit = None

    def _audit(self, event: str, **fields):
        audit = getattr(self, "audit", None)
        if audit is not None:
            try:
                audit.log(event, **fields)
            except Exception:
                log.warning("audit log failed for %s", event, exc_info=True)

    @property
    def state(self) -> str:
        with self._lock:
            return self._state

    def status(self) -> dict[str, object]:
        with self._lock:
            # Detect an unexpected driver process exit even if no telemetry
            # request arrived in the meantime. This keeps the UI/status honest
            # instead of showing "connected" for a dead process.
            if (
                self._state == "connected"
                and not self.settings.simulation
                and self._process is not None
                and self._process.poll() is not None
            ):
                self._state = "error"
                self._error = "Processo do driver encerrado inesperadamente"
                log.error("driver process exited unexpectedly (code=%s)", self._process.returncode)
            return {
                "state": self._state,
                "connected": self._state == "connected",
                "error": self._error,
                "pid": self._process.pid if self._process else None,
                "port": self.settings.serial_port,
                "simulation": self.settings.simulation,
                "telemetry_ok": bool(self.bridge.snapshot().driver_connected)
                if self._state == "connected"
                else False,
            }

    def _set_state(self, state: str, error: str | None = None) -> None:
        with self._lock:
            self._state = state
            self._error = error
        log.info("driver state=%s error=%s", state, error)

    def start(self) -> dict[str, object]:
        with self._lock:
            if self._state in {"starting", "connected"}:
                raise DriverError("Driver já está em execução", self._state)
            if self._state == "stopping":
                raise DriverError("Aguarde o encerramento do driver", self._state)
            self._set_state("starting")

        try:
            if not self.bridge.ros_connected:
                raise DriverError(
                    "ROS 2 indisponível. Carregue o ambiente antes de iniciar o servidor "
                    "(source /opt/ros/lyrical/setup.bash e setup do workspace)."
                )

            if self.settings.simulation:
                self.bridge.set_driver_online(True)
                # Never assume motors are enabled after a driver start.
                self.bridge.publish_motor_state(0)
                self._set_state("connected")
                return self.status()

            if not Path(self.settings.serial_port).exists():
                raise DriverError(
                    f"Adaptador serial não encontrado: {self.settings.serial_port}. "
                    "Verifique o cabo USB-Serial do Pioneer."
                )

            ros2_bin = shutil.which("ros2")
            if not ros2_bin:
                raise DriverError("Comando 'ros2' não encontrado no PATH; carregue o ambiente ROS 2.")

            cmd = [
                ros2_bin,
                "launch",
                self.settings.driver_package,
                self.settings.driver_launch_file,
                f"port:={self.settings.serial_port}",
                f"use_sonar:={self.settings.driver_use_sonar}",
            ]
            log.info("starting driver: %s", " ".join(cmd))
            process = subprocess.Popen(
                cmd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
            with self._lock:
                self._process = process

            deadline = time.monotonic() + self.settings.driver_start_timeout
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    output = ""
                    if process.stdout:
                        output = process.stdout.read(2000).decode(errors="replace").strip()
                    raise DriverError(f"O driver encerrou durante a inicialização: {output[-500:]}")
                if self.bridge.snapshot().driver_connected:
                    # Ensure a fresh session always starts with motors disabled.
                    self.bridge.publish_motor_state(0)
                    self._set_state("connected")
                    self._audit("driver_started", port=self.settings.serial_port, simulation=self.settings.simulation)
                    return self.status()
                time.sleep(0.1)

            self._terminate_process()
            raise DriverError("Timeout aguardando conexão com o Pioneer via telemetria ROS 2")
        except DriverError as exc:
            self._set_state(exc.state, str(exc))
            raise
        except Exception as exc:
            log.exception("unexpected error starting driver")
            self._terminate_process()
            self._set_state("error", str(exc))
            raise DriverError(f"Falha ao iniciar driver: {exc}") from exc

    def stop(self) -> dict[str, object]:
        with self._lock:
            if self._state in {"stopped", "error"}:
                self._set_state("stopped")
                return self.status()
            if self._state in {"starting", "stopping"}:
                raise DriverError("Aguarde a operação atual do driver terminar", self._state)
            self._set_state("stopping")

        try:
            # 1. Stop all motion first.
            self._stop_motion()

            # 2. Request motor disable and wait for confirmation from /motor_state.
            deadline = time.monotonic() + self.settings.motor_confirm_timeout
            while True:
                self.bridge.publish_motor_state(0)
                snapshot = self.bridge.snapshot()
                if (
                    not snapshot.motor_enabled
                    and snapshot.is_motor_fresh(self.settings.motor_timeout)
                    and snapshot.motor_stamp is not None
                ):
                    break
                if time.monotonic() >= deadline:
                    msg = "Não foi possível confirmar a parada segura dos motores; driver mantido ativo"
                    self._set_state("connected", msg)
                    raise DriverError(msg, "connected")
                time.sleep(0.1)

            # 3. Keep zero velocity published briefly so the ARCOS watchdog sees a clean stop.
            for _ in range(3):
                self.bridge.publish_twist(0.0, 0.0)
                time.sleep(self.settings.publish_period)

            if self.settings.simulation:
                self.bridge.set_driver_online(False)
            else:
                self._terminate_process()

            self._set_state("stopped")
            self._audit("driver_stopped", simulation=self.settings.simulation)
            return self.status()
        except DriverError:
            raise
        except Exception as exc:
            log.exception("unexpected error stopping driver")
            self._set_state("error", str(exc))
            raise DriverError(f"Falha ao encerrar driver: {exc}") from exc

    def _terminate_process(self) -> None:
        with self._lock:
            process = self._process
            self._process = None
        if process is None or process.poll() is not None:
            return
        try:
            os.killpg(os.getpgid(process.pid), signal.SIGINT)
            process.wait(timeout=self.settings.driver_stop_timeout)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            try:
                os.killpg(os.getpgid(process.pid), signal.SIGTERM)
                process.wait(timeout=2.0)
            except (ProcessLookupError, subprocess.TimeoutExpired):
                try:
                    os.killpg(os.getpgid(process.pid), signal.SIGKILL)
                    process.wait(timeout=1.0)
                except Exception:  # pragma: no cover
                    log.warning("could not kill driver process group", exc_info=True)
        if process.stdout:
            try:
                process.stdout.close()
            except Exception:  # pragma: no cover
                pass

    def force_stop(self) -> dict[str, object]:
        """Best-effort emergency/admin stop for stuck driver states.

        This does not claim motors were safely disabled if confirmation was not
        obtained. It only terminates the driver process and marks state.
        """
        with self._lock:
            if self._state == "stopped":
                return self.status()
            self._set_state("stopping", "Encerramento forçado solicitado")

        try:
            # Best effort only: do not block forever on confirmations.
            try:
                self._stop_motion()
            except Exception:
                log.warning("force_stop: failed to publish zero motion", exc_info=True)
            try:
                self.bridge.publish_motor_state(0)
            except Exception:
                log.warning("force_stop: failed to publish motor disable", exc_info=True)

            if self.settings.simulation:
                try:
                    self.bridge.set_driver_online(False)
                except Exception:
                    pass
            else:
                self._terminate_process()

            self._set_state("stopped", "Driver encerrado por força administrativa")
            self._audit("driver_force_stopped", simulation=self.settings.simulation)
            return self.status()
        except Exception as exc:
            log.exception("unexpected error forcing driver stop")
            self._set_state("error", f"Falha ao forçar encerramento: {exc}")
            raise DriverError(f"Falha ao forçar encerramento do driver: {exc}") from exc

