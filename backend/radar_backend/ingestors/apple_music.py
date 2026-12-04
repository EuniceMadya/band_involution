"""Apple Music RSS Top Charts ingestor (free, official, no-auth per-country charts).

Strictly filters out Chinese songs (Mandopop/Cantopop/C-Pop) and unrelated Western pop so only
Japanese anime / Vocaloid / J-Pop / J-Rock tracks enter the radar.
"""

from __future__ import annotations

from typing import List, Tuple

from ..filters import is_chinese_song_related, is_verified_jp_anime_song
from ..models import PlatformSignal
from ..song_cleaner import is_non_acg_idol_or_tour_noise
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
                name = (item.get("name") or "").strip()
                artist = (item.get("artistName") or "").strip()
                if not name:
                    continue
                genres = [g.get("name", "") for g in (item.get("genres") or [])]

                # Hard block Chinese songs (Mandopop/Cantopop/C-Pop), non-ACG idol groups, and unrelated mainstream pop
                if is_chinese_song_related(name, artist, genres=genres):
                    continue
                if is_non_acg_idol_or_tour_noise(name, artist):
                    continue
                if not is_verified_jp_anime_song(name, artist=artist, genres=genres):
                    continue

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
