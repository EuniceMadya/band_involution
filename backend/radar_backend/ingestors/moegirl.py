"""Moegirlpedia (萌娘百科) MediaWiki recent-changes burst detector for China ACG memes (梗/成句)."""

from __future__ import annotations

from collections import Counter
from typing import Dict, List, Tuple

from ..filters import is_chinese_song_related
from ..models import PlatformSignal
from .base import BaseIngestor

MOEGIRL_API = "https://zh.moegirl.org.cn/api.php"


class MoegirlIngestor(BaseIngestor):
    source_id = "moegirl"

    def is_enabled(self) -> Tuple[bool, str]:
        if not self.settings.enable_moegirl:
            return False, "Disabled via ENABLE_MOEGIRL=false"
        return True, ""

    def fetch_signals(self) -> List[PlatformSignal]:
        """Use recent edit-burst density as a polite proxy for surging CN memes & anime articles."""
        params = {
            "action": "query",
            "list": "recentchanges",
            "rcnamespace": "0",
            "rcprop": "title|sizes|timestamp|comment|tags",
            "rclimit": "200",
            "format": "json",
        }
        data = self._get_json(MOEGIRL_API, params=params)
        changes = (data.get("query") or {}).get("recentchanges") or []
        edit_counts: Counter[str] = Counter()
        byte_churn: Dict[str, int] = {}

        for rc in changes:
            title = (rc.get("title") or "").strip()
            if not title:
                continue
            edit_counts[title] += 1
            delta = abs(int(rc.get("newlen") or 0) - int(rc.get("oldlen") or 0))
            byte_churn[title] = byte_churn.get(title, 0) + min(delta, 5000)

        signals: List[PlatformSignal] = []
        for title, count in edit_counts.most_common(40):
            if is_chinese_song_related(title):
                continue
            # Focus on articles seeing active multi-editor bursts
            churn = byte_churn.get(title, 0)
            raw = count * 100.0 + churn * 0.05
            signals.append(
                PlatformSignal(
                    source_id=self.source_id,
                    market="CN",
                    region="CN",
                    domain="meme",
                    entity_hint=title,
                    raw_score=raw,
                    url=f"https://zh.moegirl.org.cn/{title}",
                    extra={"recent_edits": count, "byte_churn": churn, "allow_dynamic_spawn": False},
                )
            )
        return signals
