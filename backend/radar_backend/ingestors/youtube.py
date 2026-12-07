"""YouTube Data API v3 ingestor with per-country regionCode slicing (AU/US/JP/TW).

Combines regional music chart scanning (strictly filtered to anime/vocaloid/game/jmusic)
with targeted regional anime/vocaloid music searches so AU & US return genuine ACG tracks
instead of Western mainstream pop (Ed Sheeran, Mariah Carey, etc.) or K-Pop.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import List, Tuple

from ..config import OVERSEAS_REGIONS
from ..filters import classify_music_category, is_chinese_song_related, is_western_or_kpop_mainstream
from ..models import PlatformSignal
from ..song_cleaner import is_non_acg_idol_or_tour_noise
from .base import BaseIngestor

YT_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"
YT_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"

_MEME_WORD_RE = re.compile(r"(?:\b(?:meme|memes|brainrot|parody|mad|shitpost)\b|鬼畜|空耳|恶搞)", re.I)


class YouTubeRegionalIngestor(BaseIngestor):
    source_id = "youtube"

    def is_enabled(self) -> Tuple[bool, str]:
        if not self.settings.youtube_api_key:
            return False, "Set YOUTUBE_API_KEY to enable per-region YouTube charts (AU/US/JP/TW)"
        return True, ""

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []
        published_after = (datetime.now(timezone.utc) - timedelta(days=90)).strftime("%Y-%m-%dT00:00:00Z")

        for reg_code, meta in OVERSEAS_REGIONS.items():
            if reg_code == "GLOBAL":
                continue
            yt_region = meta["youtube_region"]

            # 1. Regional mostPopular Music chart — strictly filtered to verified ACG/JP categories
            try:
                data = self._get_json(
                    YT_VIDEOS_URL,
                    params={
                        "part": "snippet,statistics",
                        "chart": "mostPopular",
                        "videoCategoryId": "10",
                        "regionCode": yt_region,
                        "maxResults": 35,
                        "key": self.settings.youtube_api_key,
                    },
                )
                for idx, item in enumerate(data.get("items", [])):
                    sig = self._signal_from_video(item, reg_code, yt_region, idx)
                    if sig:
                        signals.append(sig)
            except Exception:
                pass

            # 2. Dedicated category searches across anime / game OST / vocaloid / j-rock
            #    (4 queries × 4 regions × 100 units = 1,600 units/day out of 10,000 free quota)
            category_queries = [
                ("anime opening OR anisong OR anime OP", "anime"),
                ("video game OST OR Persona OST OR Honkai Star Rail OST OR NieR OST OR Expedition 33 OST", "game"),
                ("vocaloid OR hatsune miku OR kasane teto OR DECO*27", "vocaloid"),
                ("THE FIRST TAKE OR YOASOBI OR Kenshi Yonezu OR Mrs GREEN APPLE OR Ado OR Vaundy", "jrock"),
            ]
            for query_str, hint_cat in category_queries:
                try:
                    search_data = self._get_json(
                        YT_SEARCH_URL,
                        params={
                            "part": "snippet",
                            "type": "video",
                            "videoCategoryId": "10",
                            "regionCode": yt_region,
                            "order": "viewCount",
                            "publishedAfter": published_after,
                            "q": query_str,
                            "maxResults": 15,
                            "key": self.settings.youtube_api_key,
                        },
                    )
                except Exception:
                    continue

                for idx, item in enumerate(search_data.get("items", [])):
                    snippet = item.get("snippet") or {}
                    title = (snippet.get("title") or "").strip()
                    channel = (snippet.get("channelTitle") or "").strip()
                    vid = (item.get("id") or {}).get("videoId") or ""
                    if not title or not vid:
                        continue
                    if is_chinese_song_related(title, channel) or is_western_or_kpop_mainstream(title, channel):
                        continue
                    if is_non_acg_idol_or_tour_noise(title, channel):
                        continue
                    cat = classify_music_category(title, artist=channel)
                    if not cat:
                        continue
                    signals.append(
                        PlatformSignal(
                            source_id=self.source_id,
                            market="CN" if reg_code == "TWHK" else "OVERSEAS",
                            region=reg_code,
                            domain="song",
                            entity_hint=title,
                            artist_hint=channel,
                            raw_score=float(max(1, 18 - idx)) * 25000.0,
                            url=f"https://www.youtube.com/watch?v={vid}",
                            extra={
                                "region_code": yt_region,
                                "rank": idx + 1,
                                "via": f"search:{hint_cat}",
                                "category": cat,
                                "allow_dynamic_spawn": True,  # Pure song title extracted cleanly by song_cleaner
                            },
                        )
                    )

        return signals

    def _signal_from_video(self, item: dict, reg_code: str, yt_region: str, idx: int) -> PlatformSignal | None:
        snippet = item.get("snippet") or {}
        stats = item.get("statistics") or {}
        title = (snippet.get("title") or "").strip()
        channel = (snippet.get("channelTitle") or "").strip()
        tags = snippet.get("tags") or []
        if not title:
            return None
        if is_chinese_song_related(title, channel, " ".join(tags)):
            return None
        if is_western_or_kpop_mainstream(title, channel, " ".join(tags)):
            return None
        if is_non_acg_idol_or_tour_noise(title, channel):
            return None
        cat = classify_music_category(title, artist=channel, anime=" ".join(tags))
        if not cat:
            return None

        views = float(stats.get("viewCount") or 0)
        likes = float(stats.get("likeCount") or 0)
        rank_bonus = max(0.0, (40 - idx) * 5000.0)
        is_meme = bool(_MEME_WORD_RE.search(f"{title} {' '.join(tags)}"))
        return PlatformSignal(
            source_id=self.source_id,
            market="CN" if reg_code == "TWHK" else "OVERSEAS",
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
                "category": cat,
            },
        )
