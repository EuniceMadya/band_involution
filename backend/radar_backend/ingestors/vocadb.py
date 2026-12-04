"""VocaDB public REST API ingestor (free, no auth) for live & classic Vocaloid / SynthV charts."""

from __future__ import annotations

from typing import List

from ..filters import is_chinese_song_related
from ..models import PlatformSignal
from .base import BaseIngestor

VOCADB_TOP_URL = "https://vocadb.net/api/songs/top-rated"
VOCADB_SONGS_URL = "https://vocadb.net/api/songs"


class VocaDBIngestor(BaseIngestor):
    source_id = "vocadb"

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []

        # 1. Recent top-rated Vocaloid / SynthV songs (past 30 days = 720h, plus 7d = 168h)
        for hours, bucket in ((168, "7d"), (2160, "3m")):
            try:
                items = self._get_json(
                    VOCADB_TOP_URL,
                    params={
                        "durationHours": hours,
                        "fields": "Artists,Names",
                        "maxResults": 25,
                        "languagePreference": "Romaji",
                    },
                )
            except Exception:
                continue

            if not isinstance(items, list):
                continue

            for idx, song in enumerate(items):
                title = (song.get("defaultName") or song.get("name") or "").strip()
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
                        "languagePreference": "Romaji",
                    },
                )
                for idx, song in enumerate(resp.get("items") or []):
                    title = (song.get("defaultName") or song.get("name") or "").strip()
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
            except Exception:
                pass

        return signals
