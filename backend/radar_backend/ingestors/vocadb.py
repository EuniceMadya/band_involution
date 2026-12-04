"""VocaDB public REST API ingestor (free, no auth) for live & classic Vocaloid / SynthV charts."""

from __future__ import annotations

from typing import List, Optional

from ..filters import is_chinese_song_related
from ..models import PlatformSignal
from .base import BaseIngestor

VOCADB_TOP_URL = "https://vocadb.net/api/songs/top-rated"
VOCADB_SONGS_URL = "https://vocadb.net/api/songs"


class VocaDBIngestor(BaseIngestor):
    source_id = "vocadb"

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []
        last_err: Optional[Exception] = None
        headers = {"Accept": "application/json"}

        # 1. Recent top-rated Vocaloid / SynthV songs (7d = 168h, 30d = 720h)
        # Note: omit invalid `fields=Names` and >720h durationHours which cause HTTP 400 on VocaDB
        for hours, bucket in ((168, "7d"), (720, "3m")):
            try:
                items = self._get_json(
                    VOCADB_TOP_URL,
                    params={
                        "durationHours": hours,
                        "maxResults": 25,
                        "lang": "Romaji",
                    },
                    headers=headers,
                )
            except Exception as err:
                last_err = err
                continue

            if not isinstance(items, list):
                continue

            for idx, song in enumerate(items):
                title = (song.get("name") or song.get("defaultName") or "").strip()
                artist = (song.get("artistString") or "").strip()
                if not title or is_chinese_song_related(title, artist):
                    continue
                rating = float(song.get("ratingScore") or 0)
                favs = float(song.get("favoritedTimes") or 0)
                raw = rating * 2.0 + favs * 3.0 + max(0.0, (28 - idx) * 20.0)
                sid = song.get("id")
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market="OVERSEAS",
                        region="JP",
                        domain="song",
                        entity_hint=title,
                        artist_hint=artist,
                        raw_score=raw,
                        url=f"https://vocadb.net/S/{sid}" if sid else "",
                        extra={
                            "vocadb_id": sid,
                            "bucket": bucket,
                            "genres": ["Vocaloid"],
                            "year": (song.get("publishDate") or "")[:4] or "2025-2026",
                        },
                    )
                )

        # 2. All-time top Vocaloid songs fallback if recent top-rated returned sparse results
        if len(signals) < 10:
            try:
                resp = self._get_json(
                    VOCADB_SONGS_URL,
                    params={
                        "sort": "RatingScore",
                        "songTypes": "Original",
                        "maxResults": 25,
                        "lang": "Romaji",
                    },
                    headers=headers,
                )
                for idx, song in enumerate((resp.get("items") if isinstance(resp, dict) else []) or []):
                    title = (song.get("name") or song.get("defaultName") or "").strip()
                    artist = (song.get("artistString") or "").strip()
                    if not title or is_chinese_song_related(title, artist):
                        continue
                    rating = float(song.get("ratingScore") or 0)
                    sid = song.get("id")
                    signals.append(
                        PlatformSignal(
                            source_id=self.source_id,
                            market="OVERSEAS",
                            region="JP",
                            domain="song",
                            entity_hint=title,
                            artist_hint=artist,
                            raw_score=rating + max(0.0, (25 - idx) * 10.0),
                            url=f"https://vocadb.net/S/{sid}" if sid else "",
                            extra={"vocadb_id": sid, "bucket": "classic", "genres": ["Vocaloid"]},
                        )
                    )
            except Exception as err:
                last_err = err

        if not signals and last_err is not None:
            raise last_err
        return signals
