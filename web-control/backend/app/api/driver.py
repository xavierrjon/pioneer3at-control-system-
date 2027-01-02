"""Driver lifecycle endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request

from app.api.deps import pin_header
from app.driver_manager import DriverError

router = APIRouter(prefix="/api/driver", tags=["driver"], dependencies=[Depends(pin_header)])


@router.post("/start")
def start_driver(request: Request) -> dict[str, object]:
    try:
        return request.app.state.driver.start()
    except DriverError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/stop")
def stop_driver(request: Request) -> dict[str, object]:
    try:
        return request.app.state.driver.stop()
    except DriverError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/force-stop")
def force_stop_driver(request: Request) -> dict[str, object]:
    try:
        return request.app.state.driver.force_stop()
    except DriverError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
