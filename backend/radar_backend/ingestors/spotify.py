"""Free, no-auth Spotify Charts ingestor (AU / US / JP / China HK & TW Top 200).

Combines:
  1. Kworb daily Spotify Top 200 country tables (`kworb.net/spotify/country/{cc}_daily.html`)
  2. Spotify's unauthenticated public charts JSON (`charts-spotify-com-service.spotify.com/public/v0/charts`)

Strictly filtered to Anime / Vocaloid / Game / J-Rock & J-Pop tracks (blocks Western Pop,
K-Pop, and Chinese C-Pop / Mandopop / Cantopop).
"""

from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, Set, Tuple

from ..filters import (
    is_chinese_song_related,
    is_verified_jp_anime_song,
    is_western_or_kpop_mainstream,
)
from ..models import PlatformSignal
from ..song_cleaner import is_non_acg_idol_or_tour_noise, normalize_for_fuzzy
from .base import BaseIngestor

KWORB_COUNTRY_TABLES: List[Tuple[str, str, str]] = [
    ("au", "OVERSEAS", "AU"),
    ("us", "OVERSEAS", "US"),
    ("jp", "OVERSEAS", "JP"),
    ("tw", "CN", "TWHK"),
    ("hk", "CN", "TWHK"),
]

KWORB_DAILY_URL = "https://kworb.net/spotify/country/{cc}_daily.html"
SPOTIFY_PUBLIC_CHARTS_URL = "https://charts-spotify-com-service.spotify.com/public/v0/charts"

_BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
}


class _KworbTableParser(HTMLParser):
    """Lightweight stdlib HTML table parser for Kworb Spotify Top 200 pages."""

    def __init__(self) -> None:
        super().__init__()
        self.rows: List[List[str]] = []
        self._in_tbody = False
        self._in_tr = False
        self._in_td = False
        self._cur_row: List[str] = []
        self._cur_cell: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t == "tbody":
            self._in_tbody = True
        elif t == "tr" and (self._in_tbody or True):
            self._in_tr = True
            self._cur_row = []
        elif t == "td" and self._in_tr:
            self._in_td = True
            self._cur_cell = []

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "tbody":
            self._in_tbody = False
        elif t == "td" and self._in_td:
            self._in_td = False
            self._cur_row.append("".join(self._cur_cell).strip())
        elif t == "tr" and self._in_tr:
            self._in_tr = False
            if len(self._cur_row) >= 6:
                self.rows.append(self._cur_row)

    def handle_data(self, data: str) -> None:
        if self._in_td:
            self._cur_cell.append(data)


def _parse_int(text: str) -> int:
    digits = re.sub(r"[^0-9]", "", text or "")
    return int(digits) if digits else 0


def parse_kworb_spotify_daily_html(html_text: str) -> List[Dict[str, Any]]:
    """Parse Kworb daily Spotify Top 200 HTML table into structured track dicts."""
    parser = _KworbTableParser()
    parser.feed(html_text or "")

    parsed: List[Dict[str, Any]] = []
    for row in parser.rows:
        pos = _parse_int(row[0])
        if pos <= 0 or pos > 250:
            continue
        artist_title = html.unescape(row[2]).strip()
        if " - " not in artist_title:
            continue
        artist, title = artist_title.split(" - ", 1)
        artist = artist.strip()
        title = title.strip()
        if not title or not artist:
            continue

        # Column 6 is typically daily streams (column 5 is peak/multiplier like '(x3)' or streams)
        streams = 0
        for col_idx in (6, 5, 7, 8):
            if col_idx < len(row):
                val = _parse_int(row[col_idx])
                if val >= 1000:
                    streams = val
                    break

        parsed.append(
            {
                "pos": pos,
                "artist": artist,
                "title": title,
                "streams": streams,
            }
        )
    return parsed


def parse_spotify_public_charts_json(payload: Dict[str, Any]) -> List[PlatformSignal]:
    """Parse Spotify's unauthenticated public charts JSON endpoint."""
    signals: List[PlatformSignal] = []
    responses = payload.get("chartEntryViewResponses") if isinstance(payload, dict) else []
    if not isinstance(responses, list):
        return []

    uri_region_map = {
        "-au-": ("OVERSEAS", "AU"),
        "-us-": ("OVERSEAS", "US"),
        "-jp-": ("OVERSEAS", "JP"),
        "-tw-": ("CN", "TWHK"),
        "-hk-": ("CN", "TWHK"),
        "-global-": ("OVERSEAS", "GLOBAL"),
    }

    for chart_view in responses:
        if not isinstance(chart_view, dict):
            continue
        meta = (chart_view.get("displayChart") or {}).get("chartMetadata") or {}
        uri = str(meta.get("uri") or "").lower()
        market, region = "OVERSEAS", "GLOBAL"
        for marker, (mkt, reg) in uri_region_map.items():
            if marker in uri:
                market, region = mkt, reg
                break

        entries = chart_view.get("entries") or []
        total = max(1, len(entries))
        for idx, entry in enumerate(entries[:200]):
            tmeta = entry.get("trackMetadata") or {}
            cdata = entry.get("chartEntryData") or {}
            title = str(tmeta.get("trackName") or "").strip()
            artists = [str(a.get("name") or "").strip() for a in (tmeta.get("artists") or []) if isinstance(a, dict)]
            artist = ", ".join(a for a in artists if a)
            if not title:
                continue
            if is_chinese_song_related(title, artist):
                continue
            if is_western_or_kpop_mainstream(title, artist):
                continue
            if is_non_acg_idol_or_tour_noise(title, artist):
                continue
            if not is_verified_jp_anime_song(title, artist=artist):
                continue

            rank = int(cdata.get("currentRank") or (idx + 1))
            streams = float(cdata.get("streams") or 0)
            raw_score = streams if streams > 0 else float(max(1, total - rank + 1)) * 500.0
            track_uri = str(tmeta.get("trackUri") or "")
            track_id = track_uri.split(":")[-1] if ":" in track_uri else ""
            url = f"https://open.spotify.com/track/{track_id}" if track_id else ""
            signals.append(
                PlatformSignal(
                    source_id="spotify",
                    market=market,
                    region=region,
                    domain="music",
                    entity_hint=title,
                    artist_hint=artist,
                    raw_score=raw_score,
                    url=url,
                    extra={"rank": rank, "streams": streams, "via": "spotify_public_json"},
                )
            )
    return signals


class SpotifyChartsIngestor(BaseIngestor):
    source_id = "spotify"

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []
        seen_per_region: Set[Tuple[str, str]] = set()
        last_err: Optional[Exception] = None

        # 1. Kworb Daily Country Top 200 HTML tables (AU / US / JP / China HK & TW)
        for cc, market, region in KWORB_COUNTRY_TABLES:
            url = KWORB_DAILY_URL.format(cc=cc)
            try:
                resp = self.session.get(
                    url,
                    headers=_BROWSER_HEADERS,
                    timeout=self.settings.request_timeout_sec,
                )
                resp.raise_for_status()
                rows = parse_kworb_spotify_daily_html(resp.text)
            except Exception as err:
                last_err = err
                continue

            for item in rows:
                title = item["title"]
                artist = item["artist"]
                if is_chinese_song_related(title, artist):
                    continue
                if is_western_or_kpop_mainstream(title, artist):
                    continue
                if is_non_acg_idol_or_tour_noise(title, artist):
                    continue
                if not is_verified_jp_anime_song(title, artist=artist):
                    continue

                dedup_key = (region, normalize_for_fuzzy(title))
                if dedup_key in seen_per_region:
                    continue
                seen_per_region.add(dedup_key)

                pos = int(item["pos"])
                streams = float(item["streams"] or 0)
                # Blend chart position with daily streams so Top 200 ranks scale cleanly
                raw_score = streams if streams > 0 else float(max(1, 205 - pos)) * 500.0
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market=market,
                        region=region,
                        domain="music",
                        entity_hint=title,
                        artist_hint=artist,
                        raw_score=raw_score,
                        url=url,
                        extra={
                            "rank": pos,
                            "streams": streams,
                            "country": cc,
                            "via": "kworb_daily_top200",
                        },
                    )
                )

        # 2. Spotify public unauthenticated JSON fallback / global supplement
        try:
            public_payload = self._get_json(SPOTIFY_PUBLIC_CHARTS_URL, headers=_BROWSER_HEADERS)
            for sig in parse_spotify_public_charts_json(public_payload):
                dedup_key = (sig.region, normalize_for_fuzzy(sig.entity_hint))
                if dedup_key in seen_per_region:
                    continue
                seen_per_region.add(dedup_key)
                signals.append(sig)
        except Exception as err:
            last_err = err

        if not signals and last_err is not None:
            raise last_err
        return signals
