"""Telemetry snapshot endpoint."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Request

from app.api.deps import pin_header

router = APIRouter(prefix="/api", tags=["telemetry"], dependencies=[Depends(pin_header)])


@router.get("/telemetry")
def get_telemetry(request: Request) -> dict[str, Any]:
    return request.app.state.safety.telemetry_message()
