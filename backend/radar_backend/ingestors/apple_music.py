"""Apple Music Top 100 RSS + Public Web Anime/J-Pop Genre Charts ingestor (free, no auth).

1. Official Apple Music RSS v2 Top 100 (`most-played/100/songs.json`) across:
   AU, US, JP, China (Mainland: cn), and China (HK & TW: hk, tw).
2. Public Apple Music web pages (`music.apple.com/{storefront}/charts/top-songs/anime/29`
   and `genre/music-anime/29`, plus `j-pop/27` for AU/US) parsed from the embedded
   `<script id="serialized-server-data" type="application/json">` payload so AU & US
   capture genuine local Anime / J-Pop rankings rather than 95% Western Pop.
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict, List, Set, Tuple

from ..filters import (
    is_chinese_song_related,
    is_verified_jp_anime_song,
    is_western_or_kpop_mainstream,
)
from ..models import PlatformSignal
from ..song_cleaner import is_non_acg_idol_or_tour_noise, normalize_for_fuzzy
from .base import BaseIngestor

STOREFRONTS: List[Tuple[str, str, str]] = [
    ("au", "OVERSEAS", "AU"),
    ("us", "OVERSEAS", "US"),
    ("jp", "OVERSEAS", "JP"),
    ("tw", "CN", "TWHK"),
    ("hk", "CN", "TWHK"),
    ("cn", "CN", "CN"),
]

# Public web Anime / J-Pop chart routes (tried in order per genre until tracks are found)
WEB_GENRE_ROUTES: Dict[str, List[str]] = {
    "Anime": [
        "https://music.apple.com/{sf}/charts/top-songs/anime/29",
        "https://music.apple.com/{sf}/genre/music-anime/29",
    ],
    "J-Pop": [
        "https://music.apple.com/{sf}/charts/top-songs/j-pop/27",
        "https://music.apple.com/{sf}/genre/music-j-pop/27",
    ],
}

_SERIALIZED_DATA_RE = re.compile(
    r'<script[^>]*id=["\']serialized-server-data["\'][^>]*>(.*?)</script>',
    re.S | re.I,
)

_BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}


def parse_apple_music_web_tracks(html_text: str, limit: int = 100) -> List[Tuple[str, str, str]]:
    """Extract ordered (title, artist, url) tuples from Apple Music's `#serialized-server-data` JSON."""
    match = _SERIALIZED_DATA_RE.search(html_text or "")
    if not match:
        return []
    try:
        payload = json.loads(match.group(1).strip())
    except Exception:
        return []

    tracks: List[Tuple[str, str, str]] = []
    seen: Set[str] = set()

    def _add(title: str, artist: str, url: str = "") -> None:
        t = (title or "").strip()
        a = (artist or "").strip()
        if not t or not a or len(tracks) >= limit:
            return
        key = f"{normalize_for_fuzzy(t)}::{normalize_for_fuzzy(a)}"
        if not key or key in seen:
            return
        seen.add(key)
        tracks.append((t, a, (url or "").strip()))

    def _extract_artist_from_links(node: Dict[str, Any]) -> str:
        for field in ("subtitleLinks", "tertiaryLinks", "artistLinks"):
            links = node.get(field)
            if isinstance(links, list) and links:
                names = [str(lk.get("title") or "").strip() for lk in links if isinstance(lk, dict) and lk.get("title")]
                if names:
                    return ", ".join(names)
        return ""

    def _walk(node: Any) -> None:
        if len(tracks) >= limit:
            return
        if isinstance(node, list):
            for item in node:
                _walk(item)
            return
        if not isinstance(node, dict):
            return

        # Format A: Apple Music web UI track lockups (`itemKind == "trackLockup"` / song descriptors)
        item_kind = str(node.get("itemKind") or "").lower()
        descriptor = node.get("contentDescriptor") if isinstance(node.get("contentDescriptor"), dict) else {}
        desc_kind = str(descriptor.get("kind") or "").lower()
        if item_kind == "tracklockup" or desc_kind == "song":
            title = str(node.get("title") or descriptor.get("title") or "").strip()
            artist = str(node.get("artistName") or "").strip() or _extract_artist_from_links(node)
            url = str(descriptor.get("url") or node.get("url") or "").strip()
            if title and artist:
                _add(title, artist, url)

        # Format B: Standard Apple Music API resource objects (`type == "songs"` with `attributes`)
        if node.get("type") == "songs" and isinstance(node.get("attributes"), dict):
            attrs = node["attributes"]
            _add(
                str(attrs.get("name") or ""),
                str(attrs.get("artistName") or ""),
                str(attrs.get("url") or ""),
            )

        for val in node.values():
            if isinstance(val, (dict, list)):
                _walk(val)

    _walk(payload)
    return tracks


class AppleMusicRSSIngestor(BaseIngestor):
    source_id = "apple_music"

    def _fetch_web_genre_chart(
        self,
        storefront: str,
        market: str,
        region: str,
        genre_label: str,
    ) -> List[PlatformSignal]:
        """Try public Apple Music web genre pages and extract embedded chart JSON."""
        src_id = "apple_music_cn" if region == "CN" else "apple_music"
        for tpl in WEB_GENRE_ROUTES.get(genre_label, []):
            url = tpl.format(sf=storefront)
            try:
                resp = self.session.get(
                    url,
                    headers=_BROWSER_HEADERS,
                    timeout=self.settings.request_timeout_sec,
                )
                if not resp.ok:
                    continue
                extracted = parse_apple_music_web_tracks(resp.text, limit=100)
            except Exception:
                continue

            if not extracted:
                continue

            signals: List[PlatformSignal] = []
            total = max(1, len(extracted))
            for idx, (name, artist, track_url) in enumerate(extracted):
                if is_chinese_song_related(name, artist, genres=[genre_label]):
                    continue
                if is_western_or_kpop_mainstream(name, artist, genres=[genre_label]):
                    continue
                if is_non_acg_idol_or_tour_noise(name, artist):
                    continue
                if not is_verified_jp_anime_song(name, artist=artist, genres=[genre_label]):
                    continue

                rank_score = float(total - idx) * 2.0
                signals.append(
                    PlatformSignal(
                        source_id=src_id,
                        market=market,
                        region=region,
                        domain="music",
                        entity_hint=name,
                        artist_hint=artist,
                        raw_score=rank_score,
                        url=track_url or url,
                        extra={
                            "rank": idx + 1,
                            "genres": [genre_label],
                            "storefront": storefront,
                            "via": f"web_{genre_label.lower()}",
                        },
                    )
                )
            if signals:
                return signals
        return []

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []
        seen_per_region: Set[Tuple[str, str]] = set()

        # 1. Official Apple Music RSS v2 Top 100 across all storefronts
        for storefront, market, region in STOREFRONTS:
            url = f"https://rss.applemarketingtools.com/api/v2/{storefront}/music/most-played/100/songs.json"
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
                genres = [
                    (g.get("name", "") if isinstance(g, dict) else str(g))
                    for g in (item.get("genres") or [])
                ]

                if is_chinese_song_related(name, artist, genres=genres):
                    continue
                if is_non_acg_idol_or_tour_noise(name, artist):
                    continue
                if not is_verified_jp_anime_song(name, artist=artist, genres=genres):
                    continue

                dedup_key = (region, normalize_for_fuzzy(name))
                if dedup_key in seen_per_region:
                    continue
                seen_per_region.add(dedup_key)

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
                            "via": "rss_top100",
                        },
                    )
                )

        # 2. Public Apple Music Web Anime (all key regions) & J-Pop (AU/US) genre charts
        web_targets = [
            ("au", "OVERSEAS", "AU", ("Anime", "J-Pop")),
            ("us", "OVERSEAS", "US", ("Anime", "J-Pop")),
            ("jp", "OVERSEAS", "JP", ("Anime",)),
            ("tw", "CN", "TWHK", ("Anime",)),
            ("hk", "CN", "TWHK", ("Anime",)),
        ]
        for storefront, market, region, genre_list in web_targets:
            for genre_label in genre_list:
                web_sigs = self._fetch_web_genre_chart(storefront, market, region, genre_label)
                for sig in web_sigs:
                    dedup_key = (sig.region, normalize_for_fuzzy(sig.entity_hint))
                    if dedup_key in seen_per_region:
                        continue
                    seen_per_region.add(dedup_key)
                    signals.append(sig)

        return signals
