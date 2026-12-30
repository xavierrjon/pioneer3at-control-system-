"""FastAPI dependencies shared by routers."""

from __future__ import annotations

from fastapi import Header, Request

from app.auth import check_http_pin
from app.driver_manager import DriverManager
from app.safety import SafetyController


def pin_header(request: Request, x_control_pin: str | None = Header(default=None)) -> None:
    check_http_pin(request, x_control_pin)


def get_safety(request: Request) -> SafetyController:
    return request.app.state.safety


def get_driver(request: Request) -> DriverManager:
    return request.app.state.driver
