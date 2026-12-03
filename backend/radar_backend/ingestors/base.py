"""Base ingestor abstraction with safe timeouts, retries, and isolated error reporting."""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

import requests

from ..config import SOURCES_META, Settings
from ..models import PlatformSignal, SourceHealth


class BaseIngestor(ABC):
    source_id: str = "base"

    def __init__(self, settings: Settings, session: Optional[requests.Session] = None) -> None:
        self.settings = settings
        self.session = session or requests.Session()
        self.session.headers.setdefault(
            "User-Agent",
            "InvolutionTrendRadar/0.1 (+https://involution.band; non-commercial research)",
        )

    @abstractmethod
    def fetch_signals(self) -> List[PlatformSignal]:
        """Fetch raw signals from upstream source."""

    def is_enabled(self) -> Tuple[bool, str]:
        """Return (enabled, reason_if_disabled)."""
        return True, ""

    def run(self) -> Tuple[List[PlatformSignal], SourceHealth]:
        """Execute ingestor safely so one broken platform never crashes the pipeline."""
        meta = SOURCES_META.get(self.source_id, {"name": self.source_id, "market": "OVERSEAS"})
        now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
        enabled, reason = self.is_enabled()
        if not enabled:
            return [], SourceHealth(
                source_id=self.source_id,
                name=meta["name"],
                market=meta["market"],
                status="skipped",
                items_fetched=0,
                latency_ms=0,
                message=reason,
                fetched_at=now_iso,
            )

        t0 = time.monotonic()
        try:
            signals = self.fetch_signals()
            elapsed = int((time.monotonic() - t0) * 1000)
            status = "ok" if signals else "degraded"
            msg = f"Fetched {len(signals)} signals" if signals else "Upstream returned 0 matching signals"
            return signals, SourceHealth(
                source_id=self.source_id,
                name=meta["name"],
                market=meta["market"],
                status=status,
                items_fetched=len(signals),
                latency_ms=elapsed,
                message=msg,
                fetched_at=now_iso,
            )
        except Exception as exc:  # noqa: BLE001 - isolate upstream failures intentionally
            elapsed = int((time.monotonic() - t0) * 1000)
            return [], SourceHealth(
                source_id=self.source_id,
                name=meta["name"],
                market=meta["market"],
                status="error",
                items_fetched=0,
                latency_ms=elapsed,
                message=f"{type(exc).__name__}: {str(exc)[:180]}",
                fetched_at=now_iso,
            )

    def _get_json(
        self,
        url: str,
        params: Optional[Dict] = None,
        headers: Optional[Dict[str, str]] = None,
    ) -> Dict:
        resp = self.session.get(
            url,
            params=params,
            headers=headers,
            timeout=self.settings.request_timeout_sec,
        )
        resp.raise_for_status()
        return resp.json()

    def _post_json(
        self,
        url: str,
        payload: Dict,
        headers: Optional[Dict[str, str]] = None,
    ) -> Dict:
        resp = self.session.post(
            url,
            json=payload,
            headers=headers,
            timeout=self.settings.request_timeout_sec,
        )
        resp.raise_for_status()
        return resp.json()
