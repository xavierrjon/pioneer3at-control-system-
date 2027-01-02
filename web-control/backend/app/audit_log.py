"""Structured operational audit/event log (JSON Lines)."""

from __future__ import annotations

import json
import logging
import threading
import time
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)


class AuditLogger:
    def __init__(self, path: str | None = None) -> None:
        self._lock = threading.Lock()
        self.path = Path(path) if path else None

    def set_path(self, path: str | None) -> None:
        with self._lock:
            self.path = Path(path) if path else None

    def log(self, event: str, **fields: Any) -> None:
        if self.path is None:
            return
        payload = {
            "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "event": event,
            **fields,
        }
        line = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        try:
            with self._lock:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                with self.path.open("a", encoding="utf-8") as fh:
                    fh.write(line + "\n")
        except Exception:
            log.warning("failed to write audit event", exc_info=True)
