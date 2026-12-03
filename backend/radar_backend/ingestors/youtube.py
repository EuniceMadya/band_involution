"""YouTube Data API v3 ingestor with native per-country regionCode slicing (AU/US/JP/TW)."""

from __future__ import annotations

from typing import Dict, List, Tuple

from ..config import OVERSEAS_REGIONS
from ..models import PlatformSignal
from .base import BaseIngestor

YT_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
YT_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"

ANIME_KEYWORDS = (
    "anime",
    "opening",
    "ending",
    "op",
    "ed",
    "ost",
    "yoasobi",
    "ado",
    "lisa",
    "creepy nuts",
    "kenshi yonezu",
    "kessoku",
    "bocchi",
    "mygo",
    "ave mujica",
    "vocaloid",
    "miku",
    "first take",
    "アニメ",
    "主題歌",
    "ボカロ",
    "j-pop",
    "j-rock",
)


class YouTubeRegionalIngestor(BaseIngestor):
    source_id = "youtube"

    def is_enabled(self) -> Tuple[bool, str]:
        if not self.settings.youtube_api_key:
            return False, "Set YOUTUBE_API_KEY to enable per-region YouTube charts (AU/US/JP/TW)"
        return True, ""

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []

        for reg_code, meta in OVERSEAS_REGIONS.items():
            if reg_code == "GLOBAL":
                continue
            yt_region = meta["youtube_region"]
            params = {
                "part": "snippet,statistics",
                "chart": "mostPopular",
                "videoCategoryId": "10",  # Music
                "regionCode": yt_region,
                "maxResults": 35,
                "key": self.settings.youtube_api_key,
            }
            data = self._get_json(YT_VIDEOS_URL, params=params)
            for idx, item in enumerate(data.get("items", [])):
                snippet = item.get("snippet") or {}
                stats = item.get("statistics") or {}
                title = snippet.get("title") or ""
                channel = snippet.get("channelTitle") or ""
                haystack = f"{title} {channel} {' '.join(snippet.get('tags') or [])}".lower()
                # Keep all JP music or anime/J-music matches in non-JP regions
                if reg_code != "JP" and not any(k in haystack for k in ANIME_KEYWORDS):
                    continue
                views = float(stats.get("viewCount") or 0)
                likes = float(stats.get("likeCount") or 0)
                rank_bonus = max(0.0, (40 - idx) * 5000.0)
                is_meme = any(w in haystack for w in ("meme", "shorts", "brainrot", "parody", "mad"))
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market="OVERSEAS",
                        region=reg_code,
                        domain="meme" if is_meme else "music",
                        entity_hint=title,
                        artist_hint=channel,
                        raw_score=views + likes * 15.0 + rank_bonus,
                        url=f"https://www.youtube.com/watch?v={item.get('id', '')}",
                        extra={
                            "region_code": yt_region,
                            "views": views,
                            "likes": likes,
                            "rank": idx + 1,
                        },
                    )
                )
        return signals
