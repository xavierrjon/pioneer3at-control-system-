"""Real-time control and telemetry WebSocket."""

from __future__ import annotations

import asyncio
import json
import logging
import uuid

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.auth import check_ws_pin
from app.safety import CommandError

log = logging.getLogger(__name__)
router = APIRouter(tags=["websocket"])


async def _send_loop(websocket: WebSocket, stop_event: asyncio.Event) -> None:
    safety = websocket.app.state.safety
    period = 1.0 / 5.0  # 5 Hz telemetry updates
    while not stop_event.is_set():
        try:
            await websocket.send_json(safety.telemetry_message())
        except Exception:
            break
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=period)
        except asyncio.TimeoutError:
            pass


@router.websocket("/ws/control")
async def control_websocket(websocket: WebSocket, pin: str | None = Query(default=None)) -> None:
    # Always accept before verifying the PIN: closing before accept makes Uvicorn
    # answer HTTP 403, which browsers surface as close code 1006 (indistinguishable
    # from a network drop) and triggers endless reconnect loops in the UI.
    # A post-accept close(1008) delivers a proper close frame with a clear reason.
    await websocket.accept()
    ok, retry_after = check_ws_pin(websocket, pin)
    if not ok:
        reason = (
            f"Muitas tentativas de PIN. Aguarde {retry_after}s."
            if retry_after > 0
            else "PIN inválido"
        )
        log.warning("WS connection rejected: %s", reason)
        await websocket.close(code=1008, reason=reason)
        return

    client_id = uuid.uuid4().hex
    active = websocket.app.state.safety.register_client(client_id)
    log.info("WS client %s connected (active=%s)", client_id, active)

    stop_event = asyncio.Event()
    sender = asyncio.create_task(_send_loop(websocket, stop_event))
    try:
        await websocket.send_json({"type": "connected", "active": active})
        await websocket.send_json(websocket.app.state.safety.telemetry_message())
        while True:
            text = await websocket.receive_text()
            try:
                payload = json.loads(text)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "message": "JSON inválido"})
                continue
            try:
                responses = await asyncio.to_thread(
                    websocket.app.state.safety.handle_message, client_id, payload
                )
            except CommandError as exc:
                await websocket.send_json({"type": "error", "message": str(exc)})
                continue
            for response in responses:
                await websocket.send_json(response)
    except WebSocketDisconnect as exc:
        log.info("WS client %s disconnected (code=%s reason=%r)", client_id, exc.code, exc.reason)
    except Exception:
        log.exception("WS client %s error", client_id)
    finally:
        stop_event.set()
        sender.cancel()
        try:
            await sender
        except asyncio.CancelledError:
            pass
        websocket.app.state.safety.unregister_client(client_id)
