"""AnimeThemes API ingestor — maps anime franchises to exact OP/ED songs & artists."""

from __future__ import annotations

from typing import Dict, List

from ..filters import is_chinese_song_related
from ..models import PlatformSignal
from .base import BaseIngestor

ANIMETHEMES_API = "https://api.animethemes.moe/anime"


class AnimeThemesIngestor(BaseIngestor):
    source_id = "animethemes"

    def fetch_signals(self) -> List[PlatformSignal]:
        """Fetch recent seasonal anime along with their canonical OP/ED song metadata."""
        params = {
            "include": "animethemes.song.artists",
            "sort": "-year,-id",
            "page[size]": 25,
        }
        data = self._get_json(ANIMETHEMES_API, params=params, headers={"Accept": "application/json"})
        signals: List[PlatformSignal] = []

        for anime in data.get("anime", []):
            anime_name = anime.get("name") or ""
            year = anime.get("year")
            for idx, theme in enumerate(anime.get("animethemes") or []):
                song = theme.get("song") or {}
                song_title = song.get("title") or ""
                if not song_title:
                    continue
                artists = [a.get("name", "") for a in (song.get("artists") or []) if a.get("name")]
                artist_str = ", ".join(artists)
                if is_chinese_song_related(song_title, artist_str, anime_name):
                    continue
                slug = theme.get("slug") or ""
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market="BOTH",
                        region="GLOBAL",
                        domain="music",
                        entity_hint=song_title,
                        anime_hint=anime_name,
                        artist_hint=artist_str,
                        raw_score=max(10.0, 50.0 - idx * 5.0),
                        url=f"https://animethemes.moe/anime/{anime.get('slug', '')}",
                        extra={
                            "theme_slug": slug,
                            "year": year,
                            "animethemes_anime_id": anime.get("id"),
                        },
                    )
                )
        return signals
