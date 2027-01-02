"""Simple PIN authentication for local Wi-Fi access."""

from __future__ import annotations

import secrets
import threading
import time

from fastapi import HTTPException, Request, WebSocket, status


class PinRateLimiter:
    """In-memory throttling for failed PIN attempts.

    This protects local Wi-Fi deployments from trivial brute force without
    adding external dependencies. State is process-local by design.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._failures: dict[str, list[float]] = {}
        self._blocked_until: dict[str, float] = {}

    def _prune(self, key: str, now: float, window_s: float) -> None:
        failures = [ts for ts in self._failures.get(key, []) if now - ts <= window_s]
        if failures:
            self._failures[key] = failures
        else:
            self._failures.pop(key, None)
        blocked_until = self._blocked_until.get(key)
        if blocked_until is not None and blocked_until <= now:
            self._blocked_until.pop(key, None)

    def check(self, key: str, *, window_s: float, max_attempts: int, block_s: float) -> int:
        now = time.monotonic()
        with self._lock:
            self._prune(key, now, window_s)
            blocked_until = self._blocked_until.get(key, 0.0)
            if blocked_until > now:
                return max(1, int(blocked_until - now + 0.999))
            return 0

    def record_failure(self, key: str, *, window_s: float, max_attempts: int, block_s: float) -> int:
        now = time.monotonic()
        with self._lock:
            self._prune(key, now, window_s)
            failures = self._failures.get(key, [])
            failures.append(now)
            self._failures[key] = failures
            if len(failures) >= max_attempts:
                blocked_until = now + block_s
                self._blocked_until[key] = blocked_until
                self._failures.pop(key, None)
                return max(1, int(block_s + 0.999))
            return 0

    def record_success(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)
            self._blocked_until.pop(key, None)


pin_rate_limiter = PinRateLimiter()


def _client_key(request: Request | WebSocket) -> str:
    client = request.client
    host = client.host if client and client.host else "unknown"
    return f"pin:{host}"


def verify_pin(expected: str, provided: str | None) -> bool:
    if not expected:
        return True
    if not provided:
        return False
    return secrets.compare_digest(expected, provided)


def check_http_pin(request: Request, pin: str | None) -> None:
    settings = request.app.state.settings
    key = _client_key(request)
    retry_after = pin_rate_limiter.check(
        key,
        window_s=settings.pin_rate_limit_window_s,
        max_attempts=settings.pin_rate_limit_max_attempts,
        block_s=settings.pin_rate_limit_block_s,
    )
    if retry_after > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Muitas tentativas de PIN. Aguarde {retry_after}s para tentar novamente.",
            headers={"Retry-After": str(retry_after)},
        )
    if not verify_pin(settings.control_pin, pin):
        pin_rate_limiter.record_failure(
            key,
            window_s=settings.pin_rate_limit_window_s,
            max_attempts=settings.pin_rate_limit_max_attempts,
            block_s=settings.pin_rate_limit_block_s,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="PIN de controle inválido ou ausente (cabeçalho X-Control-Pin)",
        )
    pin_rate_limiter.record_success(key)


def check_ws_pin(websocket: WebSocket, pin: str | None) -> tuple[bool, int]:
    settings = websocket.app.state.settings
    key = _client_key(websocket)
    retry_after = pin_rate_limiter.check(
        key,
        window_s=settings.pin_rate_limit_window_s,
        max_attempts=settings.pin_rate_limit_max_attempts,
        block_s=settings.pin_rate_limit_block_s,
    )
    if retry_after > 0:
        return False, retry_after
    ok = verify_pin(settings.control_pin, pin)
    if ok:
        pin_rate_limiter.record_success(key)
        return True, 0
    retry_after = pin_rate_limiter.record_failure(
        key,
        window_s=settings.pin_rate_limit_window_s,
        max_attempts=settings.pin_rate_limit_max_attempts,
        block_s=settings.pin_rate_limit_block_s,
    )
    return False, retry_after
