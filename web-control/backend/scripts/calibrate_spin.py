#!/usr/bin/env python3
"""Assisted 360-degree spin calibration for the Pioneer 3-AT.

Prepares the robot (driver + motors + watchdog), runs one or more 360° spins
through the running web backend, reports the measured angle/deviation and helps
compute SPIN_CALIBRATION_GAIN from the operator's visual reference on the floor.

Examples:
  python backend/scripts/calibrate_spin.py --pin 3312 --speed 0.20
  python backend/scripts/calibrate_spin.py --pin 3312 --gain 0.98 --keep-active
  python backend/scripts/calibrate_spin.py --pin 3312 --observed-degrees 355
  python backend/scripts/calibrate_spin.py --pin 3312 --observed-degrees 355 --apply
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import websockets
from websockets.exceptions import WebSocketException

MIN_GAIN = 0.7
MAX_GAIN = 1.5


class Client:
    def __init__(self, base_url: str, pin: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.pin = pin

    def request(self, path: str, method: str = "GET", payload: dict | None = None) -> dict:
        data = json.dumps(payload).encode() if payload is not None else None
        headers = {"X-Control-Pin": self.pin}
        if data is not None:
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(self.base_url + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read())
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")
            raise RuntimeError(f"{method} {path} falhou ({exc.code}): {detail}") from exc

    def ws_url(self) -> str:
        rest = self.base_url.split("://", 1)[1]
        scheme = "wss" if self.base_url.startswith("https") else "ws"
        return f"{scheme}://{rest}/ws/control?pin={urllib.parse.quote(self.pin)}"


async def wait_for_ack(ws, timeout: float = 5.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        remaining = max(0.01, deadline - time.monotonic())
        message = json.loads(await asyncio.wait_for(ws.recv(), timeout=remaining))
        if message.get("type") == "ack" and message.get("action") == "spin_360":
            return message
        if message.get("type") == "error":
            raise RuntimeError(f"Backend rejeitou giro: {message.get('message')}")
    raise RuntimeError("Timeout aguardando confirmação do giro")


async def run_spin_async(client: Client, direction: str, speed: float, timeout: float = 90.0) -> dict:
    async with websockets.connect(client.ws_url()) as ws:
        hello = json.loads(await asyncio.wait_for(ws.recv(), timeout=3))
        if hello.get("type") != "connected" or not hello.get("active"):
            raise RuntimeError("Não foi possível assumir o controle ativo (outro operador conectado?)")
        await ws.send(json.dumps({"type": "spin_360", "direction": direction, "angular_speed": speed}))
        await wait_for_ack(ws)
        start = time.monotonic()
        last = None
        while time.monotonic() - start < timeout:
            status = await asyncio.to_thread(client.request, "/api/status")
            last = status
            if not status["spin"]["active"]:
                break
            await asyncio.sleep(0.25)
        else:
            await ws.send(json.dumps({"type": "stop"}))
            raise RuntimeError("Giro não concluiu dentro do timeout; enviei stop")
        elapsed = time.monotonic() - start
        await ws.send(json.dumps({"type": "stop"}))
        return {"elapsed": elapsed, "spin": last["spin"], "status": last}


def run_spin(client: Client, direction: str, speed: float, timeout: float = 90.0) -> dict:
    return asyncio.run(run_spin_async(client, direction, speed, timeout))


def main() -> int:
    parser = argparse.ArgumentParser(description="Calibração assistida do giro 360° do Pioneer")
    parser.add_argument("--base-url", default="http://127.0.0.1:5173", help="URL do frontend/proxy")
    parser.add_argument("--pin", default=os.getenv("CONTROL_PIN", "1234"), help="PIN de controle")
    parser.add_argument("--speed", type=float, default=0.20, help="Velocidade angular do giro (rad/s)")
    parser.add_argument("--direction", choices=["left", "right", "alternate"], default="left")
    parser.add_argument("--turns", type=int, default=1, help="Quantidade de giros")
    parser.add_argument("--gain", type=float, default=None, help="Aplica ganho antes dos giros (0.7..1.5)")
    parser.add_argument("--observed-degrees", type=float, default=None,
                        help="Ângulo físico observado no último giro; calcula ganho sugerido")
    parser.add_argument("--apply", action="store_true", help="Aplica o ganho sugerido via API")
    parser.add_argument("--keep-active", action="store_true",
                        help="Não desabilita motores nem desliga o driver ao terminar")
    args = parser.parse_args()

    client = Client(args.base_url, args.pin)
    status = client.request("/api/status")
    if status["simulation"]:
        print("AVISO: backend em SIMULAÇÃO — nenhum movimento real será executado.", file=sys.stderr)

    calibration = client.request("/api/control/calibration")
    current_gain = calibration["gain"]
    print(f"Ganho atual: {current_gain:.4f} | tolerância: "
          f"{calibration['complete_tolerance_rad']:.3f} rad | aproximação: {calibration['approach_rad']:.2f} rad")

    if args.gain is not None:
        current_gain = client.request("/api/control/calibration", "POST", {"gain": args.gain})["gain"]
        print(f"Ganho aplicado: {current_gain:.4f}")

    if args.observed_degrees is not None:
        observed = args.observed_degrees
        if not 180 <= observed <= 540:
            parser.error("--observed-degrees deve estar entre 180 e 540")
        suggested = min(MAX_GAIN, max(MIN_GAIN, current_gain * observed / 360.0))
        print(f"\nÂngulo físico observado: {observed:.1f}° (desvio {observed - 360:+.1f}°)")
        print(f"Ganho sugerido: SPIN_CALIBRATION_GAIN={suggested:.4f}")
        if args.apply:
            applied = client.request("/api/control/calibration", "POST", {"gain": suggested})["gain"]
            print(f"Ganho aplicado em tempo real: {applied:.4f} (persista em backend/.env)")
        if args.turns == 0:
            return 0

    if status["driver"]["state"] != "connected":
        print("Ligando driver...")
        print("  state:", client.request("/api/driver/start", "POST")["state"])
    status = client.request("/api/status")
    if not status["motor_enabled"]:
        print("Habilitando motores...")
        print("  motor_enabled:", client.request("/api/motors/enable", "POST")["motor_enabled"])
    if status["watchdog_locked"]:
        print("Liberando watchdog...")
        client.request("/api/control/resume", "POST")

    results = []
    for turn in range(1, args.turns + 1):
        direction = (
            "left" if args.direction == "left"
            else "right" if args.direction == "right"
            else ("left" if turn % 2 else "right")
        )
        print(f"\nGiro {turn}/{args.turns} ({direction}, {args.speed:.2f} rad/s)...")
        result = run_spin(client, direction, args.speed)
        print(f"  {result['elapsed']:.1f}s -> {result['spin']['last_result']}")
        results.append(result["spin"]["last_result"])
        time.sleep(0.4)

    if not args.keep_active:
        print("\nEncerrando com segurança: parar -> desabilitar motores -> parar driver")
        client.request("/api/control/stop", "POST")
        print("  motor_enabled:", client.request("/api/motors/disable", "POST")["motor_enabled"])
        print("  driver:", client.request("/api/driver/stop", "POST")["state"])

    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, urllib.error.URLError, OSError, WebSocketException) as exc:
        print(f"ERRO: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
