"""Bangumi (bgm.tv) official v0 API ingestor for China ACG seasonal & core rankings."""

from __future__ import annotations

from typing import Dict, List

from ..models import PlatformSignal
from .base import BaseIngestor

BGM_CALENDAR_URL = "https://api.bgm.tv/calendar"
BGM_SUBJECTS_SEARCH_URL = "https://api.bgm.tv/v0/search/subjects"


class BangumiIngestor(BaseIngestor):
    source_id = "bangumi"

    def _headers(self) -> Dict[str, str]:
        headers = {"Accept": "application/json"}
        if self.settings.bangumi_access_token:
            headers["Authorization"] = f"Bearer {self.settings.bangumi_access_token}"
        return headers

    def fetch_signals(self) -> List[PlatformSignal]:
        signals: List[PlatformSignal] = []

        # 1. Daily airing calendar (current China seasonal buzz)
        calendar = self._get_json(BGM_CALENDAR_URL, headers=self._headers())
        if isinstance(calendar, list):
            for day_bucket in calendar:
                for item in day_bucket.get("items", []):
                    cn_name = item.get("name_cn") or ""
                    jp_name = item.get("name") or ""
                    title = cn_name or jp_name
                    if not title:
                        continue
                    collection = item.get("collection") or {}
                    doing = float(collection.get("doing") or 0)
                    rating = item.get("rating") or {}
                    total_votes = float(rating.get("total") or 0)
                    rank = item.get("rank") or 9999
                    raw = doing * 1.5 + total_votes * 0.4 + max(0.0, 2000.0 - float(rank)) * 0.25
                    signals.append(
                        PlatformSignal(
                            source_id=self.source_id,
                            market="CN",
                            region="CN",
                            domain="music",
                            entity_hint=title,
                            anime_hint=title,
                            raw_score=raw,
                            url=item.get("url") or f"https://bgm.tv/subject/{item.get('id')}",
                            extra={
                                "bangumi_id": item.get("id"),
                                "name_cn": cn_name,
                                "name_jp": jp_name,
                                "doing": doing,
                                "rank": rank,
                                "score": rating.get("score"),
                            },
                        )
                    )

        # 2. Top-ranked anime via v0 search (evergreen & seasonal CN favorites)
        payload = {
            "keyword": "",
            "sort": "heat",
            "filter": {"type": [2]},  # type 2 = Anime
        }
        try:
            search_resp = self._post_json(
                f"{BGM_SUBJECTS_SEARCH_URL}?limit=25&offset=0",
                payload,
                headers=self._headers(),
            )
            for item in search_resp.get("data", []):
                cn_name = item.get("name_cn") or ""
                jp_name = item.get("name") or ""
                title = cn_name or jp_name
                if not title:
                    continue
                coll = item.get("collection") or {}
                score = float((item.get("rating") or {}).get("score") or 0)
                total = float((item.get("rating") or {}).get("total") or 0)
                doing = float(coll.get("doing") or 0)
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market="CN",
                        region="CN",
                        domain="music",
                        entity_hint=title,
                        anime_hint=title,
                        raw_score=doing * 1.2 + total * 0.35 + score * 50.0,
                        url=f"https://bgm.tv/subject/{item.get('id')}",
                        extra={
                            "bangumi_id": item.get("id"),
                            "name_cn": cn_name,
                            "name_jp": jp_name,
                            "bucket": "heat",
                            "score": score,
                        },
                    )
                )
        except Exception:
            # Calendar alone is already sufficient if search endpoint throttles
            pass

        return signals
