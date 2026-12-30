"""Simple PIN authentication for local Wi-Fi access."""

from __future__ import annotations

import secrets

from fastapi import HTTPException, Request, WebSocket, status


def verify_pin(expected: str, provided: str | None) -> bool:
    if not expected:
        return True
    if not provided:
        return False
    return secrets.compare_digest(expected, provided)


def check_http_pin(request: Request, pin: str | None) -> None:
    settings = request.app.state.settings
    if not verify_pin(settings.control_pin, pin):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="PIN de controle inválido ou ausente (cabeçalho X-Control-Pin)",
        )


def check_ws_pin(websocket: WebSocket, pin: str | None) -> bool:
    settings = websocket.app.state.settings
    return verify_pin(settings.control_pin, pin)
