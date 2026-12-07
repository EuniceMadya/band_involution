"""Canonical catalog + fuzzy song/anime/game entity resolver.

Uses the expanded catalog from `catalog.py`, extracts pure song names via `song_cleaner.py`,
and fuzzy-matches YouTube / Bilibili / VocaDB / Bangumi / AniList / Apple Music / NetEase feeds.
"""

from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

from .catalog import ANCHOR_CATALOG
from .filters import (
    classify_music_category,
    is_chatter_or_noise_title,
    is_chinese_song_related,
    is_western_or_kpop_mainstream,
)
from .models import CanonicalEntity, PlatformSignal
from .song_cleaner import (
    clean_artist_name,
    extract_clean_song_title,
    fuzzy_match_best,
    is_non_acg_idol_or_tour_noise,
    normalize_for_fuzzy,
)

DYNAMIC_SONG_SPAWN_SOURCES = {"animethemes", "vocadb", "apple_music", "apple_music_cn", "spotify", "youtube", "netease"}
DYNAMIC_MEDIA_SPAWN_SOURCES = {"anilist", "bangumi"}

_FILTER_TO_SUBCAT = {
    "anime": "anime",
    "vocaloid": "vocaloid",
    "game": "game",
    "crossover": "crossover",
    "jmusic": "jrock",
}


def _slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+", "-", text.lower()).strip("-")
    return cleaned[:42] or "entity"


class EntityResolver:
    """Fuzzy-matches raw YouTube/Bilibili/API titles onto clean canonical songs, anime, and games."""

    def __init__(self, anchors: Optional[List[Dict]] = None) -> None:
        self.anchors = anchors if anchors is not None else ANCHOR_CATALOG
        self._song_aliases: List[Tuple[str, str]] = []
        self._media_aliases: List[Tuple[str, str]] = []
        self._anchor_by_id: Dict[str, Dict] = {}

        for entry in self.anchors:
            eid = entry["entity_id"]
            self._anchor_by_id[eid] = entry
            keys = set(entry.get("aliases") or [])
            keys.update(
                [
                    entry.get("canonical_title", ""),
                    entry.get("title_cn", ""),
                    entry.get("title_jp", ""),
                ]
            )
            target = self._song_aliases if entry["item_type"] == "song" else self._media_aliases
            for key in keys:
                if key and len(normalize_for_fuzzy(key)) >= 2:
                    target.append((key, eid))

        self._song_aliases.sort(key=lambda pair: len(normalize_for_fuzzy(pair[0])), reverse=True)
        self._media_aliases.sort(key=lambda pair: len(normalize_for_fuzzy(pair[0])), reverse=True)

    def build_entities_from_signals(
        self,
        signals: List[PlatformSignal],
        include_seed_anchors: bool = True,
    ) -> Tuple[Dict[str, CanonicalEntity], Dict[str, List[PlatformSignal]]]:
        """Resolve all signals using fuzzy matching and pure song title extraction."""
        entities: Dict[str, CanonicalEntity] = {}
        grouped_signals: Dict[str, List[PlatformSignal]] = {}

        if include_seed_anchors:
            for anchor in self.anchors:
                eid = anchor["entity_id"]
                entities[eid] = self._entity_from_anchor(anchor)
                grouped_signals[eid] = []

        dyn_song_aliases: List[Tuple[str, str]] = []
        dyn_media_aliases: List[Tuple[str, str]] = []

        def _ensure_anchor(eid: str) -> None:
            if eid not in entities:
                entities[eid] = self._entity_from_anchor(self._anchor_by_id[eid])
                grouped_signals[eid] = []

        def _register_dynamic_song(sig: PlatformSignal, pure_title: str) -> Optional[str]:
            if sig.source_id not in DYNAMIC_SONG_SPAWN_SOURCES:
                return None
            if sig.extra.get("allow_dynamic_spawn") is False:
                return None
            clean_art = clean_artist_name(sig.artist_hint)
            cat = (
                "vocaloid"
                if sig.source_id == "vocadb"
                else classify_music_category(
                    pure_title,
                    artist=clean_art,
                    anime=sig.anime_hint,
                    genres=sig.extra.get("genres") or (),
                    from_animethemes=(sig.source_id == "animethemes"),
                )
            )
            if not cat:
                return None
            sub_cat = _FILTER_TO_SUBCAT.get(cat, "jrock")

            existing = fuzzy_match_best(sig.entity_hint, pure_title, [], dyn_song_aliases, threshold=0.84)
            if existing:
                return existing

            eid = f"dyn-song-{_slugify(pure_title)}"
            if eid not in entities:
                entities[eid] = CanonicalEntity(
                    entity_id=eid,
                    item_type="song",
                    sub_category=sub_cat,
                    canonical_title=pure_title,
                    title_jp=sig.extra.get("title_native") or "",
                    tie_in_title=sig.anime_hint or ("Vocaloid Original" if sub_cat == "vocaloid" else "Standalone"),
                    artist=clean_art,
                    era=str(sig.extra.get("year") or sig.extra.get("season_year") or "2025-2026"),
                    tags=[sub_cat, sig.source_id],
                    aliases=[pure_title],
                )
                grouped_signals[eid] = []
                dyn_song_aliases.append((pure_title, eid))
            return eid

        def _register_dynamic_media(sig: PlatformSignal, item_type: str) -> Optional[str]:
            if sig.source_id not in DYNAMIC_MEDIA_SPAWN_SOURCES:
                return None
            title = (sig.entity_hint or "").strip()
            if not title or len(title) > 56 or is_chatter_or_noise_title(title):
                return None
            existing = fuzzy_match_best(
                title,
                title,
                [sig.extra.get("title_romaji", ""), sig.extra.get("name_cn", "")],
                dyn_media_aliases,
                threshold=0.84,
            )
            if existing:
                return existing

            eid = f"dyn-{item_type}-{_slugify(title)}"
            if eid not in entities:
                entities[eid] = CanonicalEntity(
                    entity_id=eid,
                    item_type=item_type,
                    sub_category=item_type,
                    canonical_title=title,
                    title_cn=sig.extra.get("name_cn") or "",
                    title_jp=sig.extra.get("name_jp") or sig.extra.get("title_native") or "",
                    tie_in_title=title,
                    era=str(sig.extra.get("season_year") or "2025-2026"),
                    tags=[item_type, sig.source_id],
                    aliases=[x for x in (title, sig.extra.get("name_cn", ""), sig.extra.get("title_romaji", "")) if x],
                )
                grouped_signals[eid] = []
                for alias in entities[eid].aliases:
                    if alias:
                        dyn_media_aliases.append((alias, eid))
            return eid

        ordered = sorted(signals, key=lambda s: 0 if s.source_id in ("animethemes", "vocadb") else 1)

        for sig in ordered:
            if sig.domain == "upcoming":
                continue
            genres = sig.extra.get("genres") or ()
            if is_chinese_song_related(sig.entity_hint, sig.artist_hint, sig.anime_hint, genres):
                continue
            if is_western_or_kpop_mainstream(sig.entity_hint, sig.artist_hint, sig.anime_hint, genres):
                continue

            bgm_type = sig.extra.get("bangumi_type")
            is_media_source = (
                sig.source_id == "anilist"
                or (sig.source_id == "bangumi" and bgm_type != 3)
                or bool(sig.extra.get("bangumi_rank"))
            )
            if is_media_source:
                target_type = "game" if (bgm_type == 4 or sig.domain == "game") else "anime"
                media_eid = fuzzy_match_best(
                    sig.entity_hint,
                    sig.entity_hint,
                    [sig.extra.get("name_cn", ""), sig.extra.get("name_jp", ""), sig.extra.get("title_romaji", "")],
                    self._media_aliases + dyn_media_aliases,
                    threshold=0.82,
                )
                if media_eid:
                    if media_eid in self._anchor_by_id:
                        _ensure_anchor(media_eid)
                    self._enrich_external_ids(entities[media_eid], sig)
                    grouped_signals[media_eid].append(sig)
                else:
                    new_mid = _register_dynamic_media(sig, target_type)
                    if new_mid:
                        self._enrich_external_ids(entities[new_mid], sig)
                        grouped_signals[new_mid].append(sig)
                continue

            if is_non_acg_idol_or_tour_noise(sig.entity_hint, sig.artist_hint):
                continue

            pure_title = (
                sig.entity_hint.strip()
                if sig.source_id in ("animethemes", "vocadb")
                else extract_clean_song_title(sig.entity_hint, sig.artist_hint)
            )

            song_eid = fuzzy_match_best(
                sig.entity_hint,
                pure_title,
                [],
                self._song_aliases + dyn_song_aliases,
                threshold=0.80,
            )
            if song_eid:
                if song_eid in self._anchor_by_id:
                    _ensure_anchor(song_eid)
                self._enrich_external_ids(entities[song_eid], sig)
                grouped_signals[song_eid].append(sig)
                continue

            media_eid = fuzzy_match_best(
                sig.entity_hint,
                pure_title,
                [sig.anime_hint],
                self._media_aliases,
                threshold=0.84,
            )
            if media_eid:
                _ensure_anchor(media_eid)
                self._enrich_external_ids(entities[media_eid], sig)
                grouped_signals[media_eid].append(sig)
                continue

            if pure_title:
                new_sid = _register_dynamic_song(sig, pure_title)
                if new_sid:
                    self._enrich_external_ids(entities[new_sid], sig)
                    grouped_signals[new_sid].append(sig)

        return entities, grouped_signals

    def _entity_from_anchor(self, anchor: Dict) -> CanonicalEntity:
        return CanonicalEntity(
            entity_id=anchor["entity_id"],
            item_type=anchor["item_type"],
            sub_category=anchor["sub_category"],
            canonical_title=anchor["canonical_title"],
            title_cn=anchor.get("title_cn", ""),
            title_jp=anchor.get("title_jp", ""),
            tie_in_title=anchor.get("tie_in_title", ""),
            tie_in_title_cn=anchor.get("tie_in_title_cn", ""),
            artist=anchor.get("artist", ""),
            era=anchor.get("era", ""),
            tags=list(anchor.get("tags") or []),
            aliases=list(anchor.get("aliases") or []),
            benchmark_role=anchor.get("benchmark_role", ""),
        )

    def _enrich_external_ids(self, entity: CanonicalEntity, sig: PlatformSignal) -> None:
        for id_key in ("anilist_id", "bangumi_id", "mal_id", "netease_id", "vocadb_id", "animethemes_anime_id"):
            if sig.extra.get(id_key) and id_key not in entity.external_ids:
                entity.external_ids[id_key] = sig.extra[id_key]
        if sig.url and len(entity.sample_links) < 4:
            existing_urls = {l["url"] for l in entity.sample_links}
            if sig.url not in existing_urls:
                entity.sample_links.append({"source": sig.source_id, "url": sig.url})
