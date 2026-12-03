"""Private NeteaseCloudMusicApi / api-enhanced sidecar ingestor for CN ACG music charts."""

from __future__ import annotations

from typing import Dict, List, Tuple

from ..filters import is_chinese_song_related
from ..models import PlatformSignal
from .base import BaseIngestor

# Official NetEase Cloud Music Japanese ACG charts only (excludes general C-Pop 飙升榜)
TARGET_CHART_KEYWORDS: List[Tuple[str, float, str]] = [
    ("ACG动画榜", 1.35, "music"),
    ("ACG音乐榜", 1.25, "music"),
    ("ACG VOCALOID", 1.15, "music"),
]


class NetEaseSidecarIngestor(BaseIngestor):
    source_id = "netease"

    def is_enabled(self) -> Tuple[bool, str]:
        if not self.settings.enable_netease:
            return False, "Disabled via ENABLE_NETEASE=false"
        if not self.settings.netease_api_url:
            return False, "NETEASE_API_URL not configured"
        return True, ""

    def _base_params(self) -> Dict[str, str]:
        params: Dict[str, str] = {}
        if self.settings.netease_real_ip:
            params["realIP"] = self.settings.netease_real_ip
        if self.settings.netease_cookie:
            params["cookie"] = self.settings.netease_cookie
        return params

    def fetch_signals(self) -> List[PlatformSignal]:
        base = self.settings.netease_api_url.rstrip("/")
        toplist_resp = self._get_json(f"{base}/toplist/detail", params=self._base_params())
        charts = toplist_resp.get("list") or []

        selected: List[Tuple[int, str, float, str]] = []
        for chart in charts:
            name = chart.get("name") or ""
            cid = chart.get("id")
            if not cid:
                continue
            for kw, weight, domain in TARGET_CHART_KEYWORDS:
                if kw.lower() in name.lower():
                    selected.append((int(cid), name, weight, domain))
                    break

        signals: List[PlatformSignal] = []
        for chart_id, chart_name, chart_weight, domain in selected:
            params = self._base_params()
            params["id"] = str(chart_id)
            params["limit"] = "40"
            try:
                tracks_resp = self._get_json(f"{base}/playlist/track/all", params=params)
            except Exception:
                continue

            tracks = tracks_resp.get("songs") or []
            total = max(1, len(tracks))
            for idx, song in enumerate(tracks):
                title = (song.get("name") or "").strip()
                if not title:
                    continue
                artists = ", ".join(a.get("name", "") for a in (song.get("ar") or []) if a.get("name"))
                album = (song.get("al") or {}).get("name") or ""
                if is_chinese_song_related(title, artists, album):
                    continue
                pop = float(song.get("pop") or 50.0)
                rank_score = (float(total - idx) / total) * 100.0
                raw = (rank_score * 0.7 + pop * 0.3) * chart_weight
                song_id = song.get("id")
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market="CN",
                        region="CN",
                        domain=domain,
                        entity_hint=title,
                        anime_hint=album,
                        artist_hint=artists,
                        raw_score=raw,
                        url=f"https://music.163.com/#/song?id={song_id}" if song_id else "",
                        extra={
                            "chart_name": chart_name,
                            "rank": idx + 1,
                            "pop": pop,
                            "netease_id": song_id,
                        },
                    )
                )
        return signals
