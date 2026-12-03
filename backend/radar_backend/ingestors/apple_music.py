"""Apple Music RSS Top Charts ingestor (free, official, no-auth per-country charts)."""

from __future__ import annotations

from typing import List, Tuple

from ..models import PlatformSignal
from .base import BaseIngestor

STOREFRONTS: List[Tuple[str, str, str]] = [
    ("au", "OVERSEAS", "AU"),
    ("us", "OVERSEAS", "US"),
    ("jp", "OVERSEAS", "JP"),
    ("tw", "OVERSEAS", "TWHK"),
    ("cn", "CN", "CN"),
]


class AppleMusicRSSIngestor(BaseIngestor):
    source_id = "apple_music"

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []
        for storefront, market, region in STOREFRONTS:
            url = f"https://rss.applemarketingtools.com/api/v2/{storefront}/music/most-played/50/songs.json"
            try:
                data = self._get_json(url)
            except Exception:
                continue

            results = (data.get("feed") or {}).get("results") or []
            total = max(1, len(results))
            for idx, item in enumerate(results):
                name = item.get("name") or ""
                artist = item.get("artistName") or ""
                if not name:
                    continue
                genres = [g.get("name", "") for g in (item.get("genres") or [])]
                # Higher score for top chart ranks
                rank_score = float(total - idx) * 2.0
                src_id = "apple_music_cn" if region == "CN" else "apple_music"
                signals.append(
                    PlatformSignal(
                        source_id=src_id,
                        market=market,
                        region=region,
                        domain="music",
                        entity_hint=name,
                        artist_hint=artist,
                        raw_score=rank_score,
                        url=item.get("url") or "",
                        extra={
                            "rank": idx + 1,
                            "genres": genres,
                            "storefront": storefront,
                        },
                    )
                )
        return signals
