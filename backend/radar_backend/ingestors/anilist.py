"""AniList GraphQL v2 ingestor (live trending, seasonal popularity, and MediaTrend history)."""

from __future__ import annotations

from typing import Dict, List

from ..models import PlatformSignal
from .base import BaseIngestor

ANILIST_URL = "https://graphql.anilist.co"

TRENDING_QUERY = """
query ($perPage: Int) {
  trending: Page(page: 1, perPage: $perPage) {
    media(type: ANIME, countryOfOrigin: JP, sort: [TRENDING_DESC]) {
      id
      idMal
      title { romaji english native }
      trending
      popularity
      averageScore
      seasonYear
      genres
      siteUrl
      trends(perPage: 14, sort: [DATE_DESC]) {
        nodes {
          date
          trending
          popularity
          inProgress
        }
      }
    }
  }
  popular: Page(page: 1, perPage: $perPage) {
    media(type: ANIME, countryOfOrigin: JP, sort: [POPULARITY_DESC]) {
      id
      idMal
      title { romaji english native }
      trending
      popularity
      averageScore
      seasonYear
      genres
      siteUrl
    }
  }
}
"""


class AniListIngestor(BaseIngestor):
    source_id = "anilist"

    def fetch_signals(self) -> List[PlatformSignal]:
        data = self._post_json(
            ANILIST_URL,
            {"query": TRENDING_QUERY, "variables": {"perPage": 25}},
            headers={"Accept": "application/json"},
        )
        root = data.get("data", {})
        signals: List[PlatformSignal] = []

        for item in root.get("trending", {}).get("media", []):
            title_obj = item.get("title") or {}
            title = title_obj.get("english") or title_obj.get("romaji") or title_obj.get("native") or ""
            if not title:
                continue
            trend_val = float(item.get("trending") or 0)
            pop_val = float(item.get("popularity") or 0)
            history = (item.get("trends") or {}).get("nodes") or []
            # AniList feeds both overseas music discovery & anime meme context
            extra: Dict = {
                "anilist_id": item.get("id"),
                "mal_id": item.get("idMal"),
                "title_romaji": title_obj.get("romaji") or "",
                "title_native": title_obj.get("native") or "",
                "popularity": pop_val,
                "average_score": item.get("averageScore"),
                "season_year": item.get("seasonYear"),
                "genres": item.get("genres") or [],
                "media_trends": history,
            }
            signals.append(
                PlatformSignal(
                    source_id=self.source_id,
                    market="OVERSEAS",
                    region="GLOBAL",
                    domain="music",
                    entity_hint=title,
                    anime_hint=title,
                    raw_score=trend_val * 100.0 + pop_val * 0.005,
                    url=item.get("siteUrl") or "",
                    extra=extra,
                )
            )

        for item in root.get("popular", {}).get("media", []):
            title_obj = item.get("title") or {}
            title = title_obj.get("english") or title_obj.get("romaji") or title_obj.get("native") or ""
            if not title:
                continue
            pop_val = float(item.get("popularity") or 0)
            signals.append(
                PlatformSignal(
                    source_id=self.source_id,
                    market="OVERSEAS",
                    region="GLOBAL",
                    domain="music",
                    entity_hint=title,
                    anime_hint=title,
                    raw_score=pop_val * 0.01,
                    url=item.get("siteUrl") or "",
                    extra={
                        "anilist_id": item.get("id"),
                        "mal_id": item.get("idMal"),
                        "title_romaji": title_obj.get("romaji") or "",
                        "title_native": title_obj.get("native") or "",
                        "bucket": "evergreen",
                        "popularity": pop_val,
                        "season_year": item.get("seasonYear"),
                    },
                )
            )
        return signals
