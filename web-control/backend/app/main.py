"""FastAPI application entry point for Pioneer 3-AT Web Control."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api import control, driver, motors, telemetry
from app.audit_log import AuditLogger
from app.config import Settings, frontend_dist_dir
from app.driver_manager import DriverManager
from app.ros_bridge import RosBridge, SimulatedRosBridge
from app.safety import SafetyController
from app.websocket import control as ws_control

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
)
log = logging.getLogger("pioneer.web")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings: Settings = app.state.settings
    audit = AuditLogger(settings.audit_log_path or None)
    bridge = SimulatedRosBridge(settings) if settings.simulation else RosBridge(settings)
    safety_holder: dict[str, SafetyController] = {}

    driver_manager = DriverManager(
        settings,
        bridge,
        stop_motion=lambda: safety_holder["safety"].force_stop_publish(),
    )
    safety = SafetyController(settings, bridge, driver_manager)
    safety_holder["safety"] = safety
    driver_manager.audit = audit
    safety.audit = audit

    app.state.bridge = bridge
    app.state.driver = driver_manager
    app.state.safety = safety
    app.state.audit = audit

    bridge.start()
    stop_loop = asyncio.Event()

    async def control_loop() -> None:
        while not stop_loop.is_set():
            await asyncio.to_thread(safety.run_control_cycle)
            try:
                await asyncio.wait_for(stop_loop.wait(), timeout=settings.publish_period)
            except asyncio.TimeoutError:
                pass

    task = asyncio.create_task(control_loop())
    log.info(
        "Pioneer 3-AT Web Control ready (simulation=%s, linear<=%.2f m/s, angular<=%.2f rad/s, %d Hz)",
        settings.simulation,
        settings.max_linear_speed,
        settings.max_angular_speed,
        settings.publish_hz,
    )
    try:
        yield
    finally:
        stop_loop.set()
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        if driver_manager.state in {"connected", "starting"}:
            try:
                await asyncio.to_thread(driver_manager.stop)
            except Exception:
                log.warning("could not stop driver cleanly during shutdown", exc_info=True)
        bridge.stop()


def create_app(settings: Settings | None = None) -> FastAPI:
    app = FastAPI(title="Pioneer 3-AT Web Control", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings or Settings.from_env()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health", tags=["health"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(control.router)
    app.include_router(driver.router)
    app.include_router(motors.router)
    app.include_router(telemetry.router)
    app.include_router(ws_control.router)

    dist = frontend_dist_dir()
    if dist.is_dir():
        assets = dist / "assets"
        if assets.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_frontend(full_path: str):
            candidate = (dist / full_path).resolve()
            if full_path and candidate.is_file() and dist.resolve() in candidate.parents:
                return FileResponse(str(candidate))
            return FileResponse(str(dist / "index.html"))

    return app


app = create_app()
