"""AnimeThemes API ingestor with Jikan (MAL) themes fallback — maps anime to exact OP/ED songs."""

from __future__ import annotations

import re
import time
from typing import List

from ..filters import is_chinese_song_related
from ..models import PlatformSignal
from .base import BaseIngestor

ANIMETHEMES_API = "https://api.animethemes.moe/anime"
JIKAN_SEASON_NOW = "https://api.jikan.moe/v4/seasons/now"
JIKAN_ANIME_THEMES = "https://api.jikan.moe/v4/anime/{mal_id}/themes"

# Parse Jikan theme strings like: '1: "Otonoke (オトノケ)" by Creepy Nuts (eps 1-12)'
_JIKAN_THEME_RE = re.compile(r'"(?P<title>[^"]+)"(?:\s+by\s+(?P<artist>[^(\n]+))?', re.I)


def parse_jikan_theme_line(line: str) -> tuple[str, str]:
    """Extract (song_title, artist) from a MyAnimeList/Jikan OP/ED theme entry."""
    m = _JIKAN_THEME_RE.search(line or "")
    if not m:
        return "", ""
    title = m.group("title").strip()
    artist = (m.group("artist") or "").strip().rstrip(" ,;-")
    return title, artist


class AnimeThemesIngestor(BaseIngestor):
    source_id = "animethemes"

    def fetch_signals(self) -> List[PlatformSignal]:
        """Fetch recent anime OP/ED song metadata from AnimeThemes, falling back to Jikan on 5xx."""
        try:
            sigs = self._fetch_animethemes()
            if sigs:
                return sigs
        except Exception:
            pass
        return self._fetch_jikan_fallback()

    def _fetch_animethemes(self) -> List[PlatformSignal]:
        params = {
            "include": "animethemes.song.artists",
            "filter[year]": "2025,2026",
            "page[size]": 20,
        }
        data = self._get_json(ANIMETHEMES_API, params=params, headers={"Accept": "application/json"})
        signals: List[PlatformSignal] = []

        for anime in data.get("anime", []):
            anime_name = anime.get("name") or ""
            year = anime.get("year")
            for idx, theme in enumerate(anime.get("animethemes") or []):
                song = theme.get("song") or {}
                song_title = (song.get("title") or "").strip()
                if not song_title:
                    continue
                artists = [a.get("name", "") for a in (song.get("artists") or []) if a.get("name")]
                artist_str = ", ".join(artists)
                if is_chinese_song_related(song_title, artist_str, anime_name):
                    continue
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
                            "theme_slug": theme.get("slug") or "",
                            "year": year,
                            "animethemes_anime_id": anime.get("id"),
                        },
                    )
                )
        return signals

    def _fetch_jikan_fallback(self) -> List[PlatformSignal]:
        """Fallback to Jikan v4 seasonal anime + OP/ED themes if AnimeThemes returns 503."""
        season = self._get_json(JIKAN_SEASON_NOW, params={"limit": 8, "sfw": "true"})
        signals: List[PlatformSignal] = []

        for anime in (season.get("data") or [])[:8]:
            mal_id = anime.get("mal_id")
            anime_name = anime.get("title_english") or anime.get("title") or ""
            if not mal_id or not anime_name or is_chinese_song_related(anime_name):
                continue
            time.sleep(0.45)  # Respect Jikan 3 req/s limit politely
            try:
                themes_resp = self._get_json(JIKAN_ANIME_THEMES.format(mal_id=mal_id))
            except Exception:
                continue
            tdata = themes_resp.get("data") or {}
            lines = (tdata.get("openings") or [])[:2] + (tdata.get("endings") or [])[:1]
            for idx, line in enumerate(lines):
                song_title, artist = parse_jikan_theme_line(line)
                if not song_title or is_chinese_song_related(song_title, artist, anime_name):
                    continue
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market="BOTH",
                        region="GLOBAL",
                        domain="music",
                        entity_hint=song_title,
                        anime_hint=anime_name,
                        artist_hint=artist,
                        raw_score=max(10.0, 50.0 - idx * 5.0),
                        url=anime.get("url") or "",
                        extra={"mal_id": mal_id, "year": anime.get("year"), "via": "jikan_fallback"},
                    )
                )
        return signals
