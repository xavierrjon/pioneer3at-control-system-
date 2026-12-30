"""General status, telemetry and motion safety endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException, Request

from app.api.deps import pin_header
from app.safety import CommandError

router = APIRouter(prefix="/api", tags=["control"], dependencies=[Depends(pin_header)])


def _dispatch(request: Request, message: dict[str, Any]) -> dict[str, Any]:
    safety = request.app.state.safety
    try:
        responses = safety.handle_message(None, message)
    except CommandError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"ok": True, "responses": responses, "status": safety.status()}


@router.get("/status")
def get_status(request: Request) -> dict[str, Any]:
    return request.app.state.safety.status()


@router.post("/control/stop")
def stop(request: Request) -> dict[str, Any]:
    return _dispatch(request, {"type": "stop"})


@router.post("/control/estop")
def estop(request: Request) -> dict[str, Any]:
    return _dispatch(request, {"type": "estop"})


@router.post("/control/reset-estop")
def reset_estop(request: Request) -> dict[str, Any]:
    return _dispatch(request, {"type": "reset_estop"})


@router.post("/control/resume")
def resume(request: Request) -> dict[str, Any]:
    return _dispatch(request, {"type": "resume"})


@router.post("/control/spin-360")
def spin_360(request: Request, payload: dict[str, Any] = Body(default_factory=dict)) -> dict[str, Any]:
    message: dict[str, Any] = {"type": "spin_360"}
    if "direction" in payload:
        message["direction"] = payload["direction"]
    if "angular_speed" in payload:
        message["angular_speed"] = payload["angular_speed"]
    return _dispatch(request, message)


@router.get("/control/calibration")
def get_spin_calibration(request: Request) -> dict[str, Any]:
    settings = request.app.state.settings
    return {
        "gain": request.app.state.safety.get_spin_calibration_gain(),
        "complete_tolerance_rad": settings.spin_complete_tolerance_rad,
        "approach_rad": settings.spin_approach_rad,
    }


@router.post("/control/calibration")
def set_spin_calibration(request: Request, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    if "gain" not in payload:
        raise HTTPException(status_code=400, detail="Informe 'gain'")
    try:
        gain = request.app.state.safety.set_spin_calibration_gain(payload["gain"])
    except CommandError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"gain": gain, "status": request.app.state.safety.status()}
