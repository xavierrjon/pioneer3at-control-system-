"""API and WebSocket integration tests using explicit simulation mode."""

from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient

from app.auth import pin_rate_limiter
from app.config import Settings
from app.main import create_app

PIN = "4321"
HEADERS = {"X-Control-Pin": PIN}


@pytest.fixture()
def client() -> TestClient:
    pin_rate_limiter._failures.clear()  # test isolation
    pin_rate_limiter._blocked_until.clear()
    settings = Settings(control_pin=PIN, simulation=True, motor_confirm_timeout=0.5, command_timeout=2.0)
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


def test_health_and_auth(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/status").status_code == 401
    assert client.get("/api/status", headers={"X-Control-Pin": "wrong"}).status_code == 401
    assert client.get("/api/status", headers=HEADERS).status_code == 200
    assert client.get("/api/status", headers=HEADERS).json()["simulation"] is True


def test_driver_motor_and_control_endpoints(client: TestClient) -> None:
    assert client.post("/api/driver/start", headers=HEADERS).json()["state"] == "connected"
    assert client.post("/api/motors/enable", headers=HEADERS).json()["motor_enabled"] is True
    assert client.get("/api/telemetry", headers=HEADERS).json()["motor_enabled"] is True

    assert client.post("/api/control/stop", headers=HEADERS).json()["ok"] is True
    assert client.post("/api/control/estop", headers=HEADERS).json()["status"]["estop_active"] is True
    assert client.post("/api/control/resume", headers=HEADERS).status_code == 409
    assert client.post("/api/control/reset-estop", headers=HEADERS).json()["status"]["estop_active"] is False

    assert client.post("/api/motors/disable", headers=HEADERS).json()["motor_enabled"] is False
    assert client.post("/api/driver/stop", headers=HEADERS).json()["state"] == "stopped"


def test_driver_start_rejects_missing_serial_without_simulation() -> None:
    settings = Settings(control_pin=PIN, simulation=False, serial_port="/dev/does-not-exist-pioneer")
    app = create_app(settings)
    with TestClient(app) as client:
        response = client.post("/api/driver/start", headers=HEADERS)
        assert response.status_code == 409
        detail = response.json()["detail"].lower()
        # Depending on environment, start may fail first due to ROS unavailable or missing serial.
        assert "serial" in detail or "ros 2" in detail


def test_spin_calibration_endpoint(client: TestClient) -> None:
    current = client.get("/api/control/calibration", headers=HEADERS).json()
    assert current["gain"] == pytest.approx(1.0)
    updated = client.post("/api/control/calibration", headers=HEADERS, json={"gain": 0.97})
    assert updated.status_code == 200
    assert updated.json()["gain"] == pytest.approx(0.97)
    assert updated.json()["status"]["spin"]["calibration_gain"] == pytest.approx(0.97)
    assert client.post("/api/control/calibration", headers=HEADERS, json={"gain": 3.0}).status_code == 400


def test_websocket_invalid_pin_closes_with_1008(client: TestClient) -> None:
    with client.websocket_connect("/ws/control?pin=wrong") as ws:
        close = ws.receive()
        assert close["type"] == "websocket.close"
        assert close["code"] == 1008
        assert close["reason"] == "PIN inválido"


def test_websocket_control_flow(client: TestClient) -> None:
    with client.websocket_connect(f"/ws/control?pin={PIN}") as ws:
        connected = ws.receive_json()
        assert connected == {"type": "connected", "active": True}
        telemetry = ws.receive_json()
        assert telemetry["type"] == "telemetry"
        assert telemetry["simulation"] is True

        assert client.post("/api/driver/start", headers=HEADERS).status_code == 200
        assert client.post("/api/motors/enable", headers=HEADERS).status_code == 200
        time.sleep(0.12)  # wait for first odometry ticks

        def receive_until(msg_type: str, limit: int = 5) -> dict:
            seen = []
            for _ in range(limit):
                payload = ws.receive_json()
                seen.append(payload)
                if payload.get("type") == msg_type:
                    return payload
            raise AssertionError(f"no {msg_type} message received; saw {seen}")

        ws.send_json({"type": "movement", "direction": "forward", "linear_speed": 0.08})
        ws.send_json({"type": "ping"})
        assert receive_until("pong") == {"type": "pong"}

        ws.send_json({"type": "movement", "direction": "forward", "linear_speed": 0.9})
        error = receive_until("error")
        assert "limite" in error["message"]

        ws.send_json({"type": "stop"})
        assert receive_until("ack")["action"] == "stop"

        ws.send_json({"type": "spin_360", "direction": "left", "angular_speed": 0.2})
        ack = receive_until("ack")
        assert ack["action"] == "spin_360"

    status = client.get("/api/status", headers=HEADERS).json()
    assert status["watchdog_locked"] is True
    assert client.post("/api/control/resume", headers=HEADERS).status_code == 200
    assert client.get("/api/status", headers=HEADERS).json()["watchdog_locked"] is False


def test_http_sensitive_control_blocked_while_ws_operator_active(client: TestClient) -> None:
    with client.websocket_connect(f"/ws/control?pin={PIN}") as ws:
        assert ws.receive_json()["type"] == "connected"
        ws.receive_json()  # telemetry

        # Safety action remains allowed over HTTP.
        assert client.post("/api/control/stop", headers=HEADERS).status_code == 200
        assert client.post("/api/control/estop", headers=HEADERS).status_code == 200

        # Sensitive actions are blocked to avoid conflict with active WS operator.
        blocked = client.post("/api/control/reset-estop", headers=HEADERS)
        assert blocked.status_code == 409
        assert "HTTP" in blocked.json()["detail"]


def test_pin_rate_limit_blocks_after_repeated_failures() -> None:
    pin_rate_limiter._failures.clear()
    pin_rate_limiter._blocked_until.clear()
    settings = Settings(
        control_pin=PIN,
        simulation=True,
        pin_rate_limit_window_s=60.0,
        pin_rate_limit_max_attempts=2,
        pin_rate_limit_block_s=60.0,
    )
    app = create_app(settings)
    with TestClient(app) as test_client:
        assert test_client.get("/api/status", headers={"X-Control-Pin": "wrong"}).status_code == 401
        assert test_client.get("/api/status", headers={"X-Control-Pin": "wrong"}).status_code == 401
        blocked = test_client.get("/api/status", headers={"X-Control-Pin": "wrong"})
        assert blocked.status_code == 429
        assert "Muitas tentativas" in blocked.json()["detail"]
