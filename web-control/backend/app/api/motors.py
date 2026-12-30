"""Motor enable/disable endpoints with feedback confirmation."""

from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException, Request

from app.api.deps import pin_header
from app.safety import CommandError

router = APIRouter(prefix="/api/motors", tags=["motors"], dependencies=[Depends(pin_header)])


def _wait_confirmation(bridge: object, settings: object, expected: bool) -> bool:
    commanded_at = time.monotonic()
    deadline = commanded_at + settings.motor_confirm_timeout
    expected_state = "enabled" if expected else "disabled"
    while time.monotonic() < deadline:
        bridge.publish_motor_state(1 if expected else 0)
        time.sleep(0.05)
        snap = bridge.snapshot()
        motor_view = snap.motor_view or {}
        if (
            snap.is_motor_fresh(settings.motor_timeout)
            and snap.motor_stamp is not None
            and snap.motor_stamp >= commanded_at
            and motor_view.get("quality") == "fresh"
            and motor_view.get("state") == expected_state
        ):
            return True
    return False


@router.post("/enable")
def enable_motors(request: Request) -> dict[str, object]:
    safety = request.app.state.safety
    try:
        safety.set_motor_state(1)
    except CommandError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    if not _wait_confirmation(request.app.state.bridge, request.app.state.settings, True):
        raise HTTPException(status_code=409, detail="Não foi possível confirmar a habilitação dos motores em /motor_state")
    return safety.status()


@router.post("/disable")
def disable_motors(request: Request) -> dict[str, object]:
    safety = request.app.state.safety
    try:
        safety.set_motor_state(0)
    except CommandError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    if not _wait_confirmation(request.app.state.bridge, request.app.state.settings, False):
        raise HTTPException(status_code=409, detail="Não foi possível confirmar a desabilitação dos motores em /motor_state")
    return safety.status()
