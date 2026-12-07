"""Real-time Related Song Finder: given any user-typed anime song, anime, or artist,
discovers related songs (same franchise OP/EDs, same artist, recommended similar anime)
and ranks them using the exact same 4-window + 4-dimension Matrix scoring.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

import requests

from .artist_fame import estimate_artist_fame
from .filters import is_chinese_song_related, is_western_or_kpop_mainstream
from .ingestors.animethemes import parse_jikan_theme_line
from .models import RepertoireTrack
from .repertoire import match_repertoire
from .scoring import ALL_REGIONS, ALL_REGION_WEIGHTS, WINDOWS, classify_trend_status
from .song_cleaner import clean_artist_name, extract_clean_song_title, fuzzy_similarity, normalize_for_fuzzy

ANILIST_URL = "https://graphql.anilist.co"
JIKAN_ANIME_THEMES = "https://api.jikan.moe/v4/anime/{mal_id}/themes"
ITUNES_SEARCH_URL = "https://itunes.apple.com/search"
VOCADB_SEARCH_URL = "https://vocadb.net/api/songs"

ANILIST_RELATED_QUERY = """
query ($search: String) {
  Media(search: $search, type: ANIME, countryOfOrigin: JP) {
    id
    idMal
    title { romaji english native }
    popularity
    trending
    averageScore
    seasonYear
    recommendations(page: 1, perPage: 4, sort: [RATING_DESC]) {
      nodes {
        mediaRecommendation {
          id
          idMal
          title { romaji english native }
          popularity
          trending
          averageScore
          seasonYear
        }
      }
    }
  }
}
"""


def _norm_tokens(text: str) -> set[str]:
    return {t for t in re.split(r"[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+", (text or "").lower()) if len(t) >= 2}


def find_related_in_snapshot(
    query: str,
    entities: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Find & tag related songs already present in our scored snapshot (zero-latency)."""
    q = (query or "").strip()
    if not q:
        return []
    nq = normalize_for_fuzzy(q)
    songs = [e for e in entities if e.get("item_type") == "song"]

    # 1. Identify best matching seed song / anime / artist
    seed_song: Optional[Dict[str, Any]] = None
    best_sim = 0.0
    for s in songs:
        sim = max(
            fuzzy_similarity(q, s.get("canonical_title", "")),
            fuzzy_similarity(q, s.get("title_cn", "")),
            fuzzy_similarity(q, s.get("title_jp", "")),
            fuzzy_similarity(q, s.get("tie_in_title", "")),
            fuzzy_similarity(q, s.get("tie_in_title_cn", "")),
            fuzzy_similarity(q, s.get("artist", "")),
        )
        if sim > best_sim:
            best_sim = sim
            seed_song = s

    seed_artist = normalize_for_fuzzy(seed_song.get("artist", "")) if (seed_song and best_sim >= 0.6) else nq
    seed_tie_in = normalize_for_fuzzy(seed_song.get("tie_in_title", "")) if (seed_song and best_sim >= 0.6) else nq
    seed_sub = seed_song.get("sub_category", "") if (seed_song and best_sim >= 0.6) else ""
    seed_tags = set(seed_song.get("tags") or []) if (seed_song and best_sim >= 0.6) else _norm_tokens(q)

    results: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()

    for s in songs:
        eid = s["entity_id"]
        n_title = normalize_for_fuzzy(s.get("canonical_title", ""))
        n_cn = normalize_for_fuzzy(s.get("title_cn", ""))
        n_tie = normalize_for_fuzzy(s.get("tie_in_title", ""))
        n_tie_cn = normalize_for_fuzzy(s.get("tie_in_title_cn", ""))
        n_art = normalize_for_fuzzy(s.get("artist", ""))

        reason = ""
        rel_priority = 0
        if (seed_song and eid == seed_song["entity_id"] and best_sim >= 0.72) or (nq and (nq in n_title or nq in n_cn)):
            reason = "🎯 Direct Match / 匹配曲"
            rel_priority = 4
        elif (seed_tie_in and len(seed_tie_in) >= 3 and (seed_tie_in in n_tie or n_tie in seed_tie_in)) or (
            nq and len(nq) >= 3 and (nq in n_tie or nq in n_tie_cn)
        ):
            reason = "📺 Same Franchise / 同作品"
            rel_priority = 3
        elif seed_artist and len(seed_artist) >= 3 and (seed_artist in n_art or n_art in seed_artist):
            reason = "🎤 Same Artist / 同歌手"
            rel_priority = 2
        elif seed_sub and s.get("sub_category") == seed_sub and (set(s.get("tags") or []) & seed_tags - {seed_sub}):
            reason = "✨ Similar Vibe / 同风格推荐"
            rel_priority = 1

        if reason and eid not in seen_ids:
            seen_ids.add(eid)
            copy = dict(s)
            copy["relation_tag"] = reason
            copy["relation_priority"] = rel_priority
            results.append(copy)

    return results


def fetch_live_related_songs(
    query: str,
    existing_entities: List[Dict[str, Any]],
    repertoire: List[RepertoireTrack],
    region: str = "ALL",
    window: str = "7d",
    timeout: int = 10,
) -> Dict[str, Any]:
    """Combine local snapshot matches with live AniList + Jikan + iTunes related song discovery."""
    q = (query or "").strip()
    local_matches = find_related_in_snapshot(q, existing_entities)
    existing_norms = {normalize_for_fuzzy(e.get("canonical_title", "")) for e in local_matches}
    all_snap_by_norm = {
        normalize_for_fuzzy(e.get("canonical_title", "")): e
        for e in existing_entities
        if e.get("item_type") == "song"
    }

    discovered: List[Dict[str, Any]] = list(local_matches)
    seed_anime_query = q
    seed_artist_query = q
    if local_matches:
        top = sorted(local_matches, key=lambda x: x.get("relation_priority", 0), reverse=True)[0]
        if top.get("tie_in_title") and "standalone" not in top.get("tie_in_title", "").lower():
            seed_anime_query = top["tie_in_title"]
        if top.get("artist"):
            seed_artist_query = top["artist"]

    session = requests.Session()
    session.headers["User-Agent"] = "InvolutionTrendRadar/0.2 (+https://involution.band)"

    # 1. Live AniList -> Jikan OP/EDs for matched anime + recommended related anime
    try:
        resp = session.post(
            ANILIST_URL,
            json={"query": ANILIST_RELATED_QUERY, "variables": {"search": seed_anime_query}},
            timeout=timeout,
        )
        media = (resp.json().get("data") or {}).get("Media") if resp.ok else None
        if media:
            targets = [(media, "📺 Same Anime OP/ED / 同番主题曲", 3)]
            for rec in ((media.get("recommendations") or {}).get("nodes") or [])[:3]:
                rm = rec.get("mediaRecommendation")
                if rm and rm.get("idMal"):
                    targets.append((rm, "✨ Related Anime / 相似番剧曲", 2))

            for anime_obj, rel_tag, prio in targets:
                mal_id = anime_obj.get("idMal")
                if not mal_id:
                    continue
                anime_name = (anime_obj.get("title") or {}).get("english") or (anime_obj.get("title") or {}).get("romaji") or ""
                pop = float(anime_obj.get("popularity") or 20000)
                trending = float(anime_obj.get("trending") or 10)
                avg_score = float(anime_obj.get("averageScore") or 75)
                try:
                    t_resp = session.get(JIKAN_ANIME_THEMES.format(mal_id=mal_id), timeout=timeout)
                    tdata = (t_resp.json().get("data") or {}) if t_resp.ok else {}
                except Exception:
                    continue
                for line in (tdata.get("openings") or [])[:3] + (tdata.get("endings") or [])[:2]:
                    raw_song, raw_art = parse_jikan_theme_line(line)
                    pure = extract_clean_song_title(raw_song, raw_art) or raw_song.strip()
                    if not pure or is_chinese_song_related(pure, raw_art, anime_name):
                        continue
                    npure = normalize_for_fuzzy(pure)
                    if not npure or npure in existing_norms:
                        continue
                    existing_norms.add(npure)
                    if npure in all_snap_by_norm:
                        hit = dict(all_snap_by_norm[npure])
                        hit["relation_tag"] = rel_tag
                        hit["relation_priority"] = prio
                        discovered.append(hit)
                        continue
                    discovered.append(
                        _score_live_discovered_song(
                            title=pure,
                            artist=clean_artist_name(raw_art),
                            tie_in=anime_name,
                            sub_category="anime",
                            pop_hint=pop,
                            trend_hint=trending,
                            score_hint=avg_score,
                            era=str(anime_obj.get("seasonYear") or "2020s"),
                            rel_tag=rel_tag,
                            prio=prio,
                            repertoire=repertoire,
                        )
                    )
    except Exception:
        pass

    # 2. Live iTunes Search for same-artist songs
    try:
        it_resp = session.get(
            ITUNES_SEARCH_URL,
            params={"term": seed_artist_query, "media": "music", "entity": "song", "country": "jp", "limit": 12},
            timeout=timeout,
        )
        if it_resp.ok:
            for idx, item in enumerate((it_resp.json().get("results") or [])[:10]):
                raw_t = (item.get("trackName") or "").strip()
                art = clean_artist_name(item.get("artistName") or "")
                pure = extract_clean_song_title(raw_t, art)
                if not pure or is_chinese_song_related(pure, art) or is_western_or_kpop_mainstream(pure, art):
                    continue
                npure = normalize_for_fuzzy(pure)
                if not npure or npure in existing_norms:
                    continue
                existing_norms.add(npure)
                if npure in all_snap_by_norm:
                    hit = dict(all_snap_by_norm[npure])
                    hit["relation_tag"] = "🎤 Same Artist / 同歌手热门"
                    hit["relation_priority"] = 2
                    discovered.append(hit)
                    continue
                discovered.append(
                    _score_live_discovered_song(
                        title=pure,
                        artist=art,
                        tie_in=item.get("collectionName") or "Artist Track",
                        sub_category="jrock",
                        pop_hint=max(20000.0, (12 - idx) * 28000.0),
                        trend_hint=max(10.0, (12 - idx) * 6.0),
                        score_hint=78.0,
                        era=(item.get("releaseDate") or "")[:4] or "2020s",
                        rel_tag="🎤 Same Artist / 同歌手热门",
                        prio=2,
                        repertoire=repertoire,
                    )
                )
    except Exception:
        pass

    # 3. Live VocaDB Search for Vocaloid queries or thin results
    is_vocaloid_hint = any(e.get("sub_category") == "vocaloid" for e in local_matches[:2])
    if is_vocaloid_hint or len(discovered) < 6:
        try:
            v_resp = session.get(
                VOCADB_SEARCH_URL,
                params={
                    "query": seed_artist_query if is_vocaloid_hint else q,
                    "maxResults": 10,
                    "sort": "RatingScore",
                    "fields": "Artists",
                    "lang": "Default",
                },
                timeout=timeout,
            )
            if v_resp.ok:
                for item in (v_resp.json().get("items") or [])[:8]:
                    raw_t = (item.get("defaultName") or item.get("name") or "").strip()
                    art = clean_artist_name(item.get("artistString") or "")
                    pure = extract_clean_song_title(raw_t, art) or raw_t
                    if not pure or is_chinese_song_related(pure, art):
                        continue
                    npure = normalize_for_fuzzy(pure)
                    if not npure or npure in existing_norms:
                        continue
                    existing_norms.add(npure)
                    if npure in all_snap_by_norm:
                        hit = dict(all_snap_by_norm[npure])
                        hit["relation_tag"] = "💠 Vocaloid Match / 相关 Vocaloid"
                        hit["relation_priority"] = 2
                        discovered.append(hit)
                        continue
                    rating = float(item.get("ratingScore") or 120)
                    discovered.append(
                        _score_live_discovered_song(
                            title=pure,
                            artist=art,
                            tie_in="Vocaloid / SynthV",
                            sub_category="vocaloid",
                            pop_hint=min(420000.0, rating * 180.0),
                            trend_hint=min(45.0, rating * 0.04 + 12.0),
                            score_hint=80.0,
                            era=(item.get("publishDate") or "")[:4] or "2020s",
                            rel_tag="💠 Vocaloid Match / 相关 Vocaloid",
                            prio=2,
                            repertoire=repertoire,
                        )
                    )
        except Exception:
            pass

    # Rank using the EXACT SAME active region + window score as the main leaderboard
    discovered.sort(
        key=lambda e: (
            float(((e.get("region_scores") or {}).get(region) or (e.get("region_scores") or {}).get("ALL") or {}).get(window, 0.0)),
            float((e.get("matrix") or {}).get("song_fame", 0.0)),
        ),
        reverse=True,
    )
    return {
        "query": q,
        "region": region,
        "window": window,
        "count": len(discovered),
        "entities": discovered[:25],
    }


def _score_live_discovered_song(
    *,
    title: str,
    artist: str,
    tie_in: str,
    sub_category: str,
    pop_hint: float,
    trend_hint: float,
    score_hint: float,
    era: str,
    rel_tag: str,
    prio: int,
    repertoire: List[RepertoireTrack],
) -> Dict[str, Any]:
    """Compute compatible 4-window region scores + 4-dimension Matrix for live discovered songs."""
    # Convert AniList popularity / rank hints cleanly into 0-100
    pop_norm = min(96.0, max(45.0, (pop_hint / 450000.0) * 55.0 + 40.0))
    trend_norm = min(96.0, max(35.0, trend_hint * 1.4 + 38.0))
    tie_in_buzz = round(min(96.0, max(25.0, pop_norm * 0.6 + score_hint * 0.4)), 1) if sub_category == "anime" else 28.0
    artist_fame = estimate_artist_fame(artist, live_chart_score=pop_norm)
    song_fame = round(min(95.0, max(48.0, pop_norm * 0.55 + artist_fame * 0.35 + 8.0)), 1)
    trendy = round(min(95.0, max(34.0, trend_norm * 0.65 + pop_norm * 0.35)), 1)

    base_7d = round(min(95.0, trendy * 0.65 + song_fame * 0.35), 1)
    base_3m = round(min(95.0, base_7d * 0.96 + 2.0), 1)
    base_6m = round(min(95.0, base_7d * 0.92 + 4.0), 1)
    base_classic = round(min(96.0, song_fame * 0.85 + 8.0), 1)

    reg_scores: Dict[str, Dict[str, float]] = {}
    for reg, mult in (("CN", 0.96), ("AU", 0.98), ("JP", 1.03), ("TWHK", 0.99), ("US", 0.97)):
        reg_scores[reg] = {
            "7d": round(min(98.0, base_7d * mult), 1),
            "3m": round(min(98.0, base_3m * mult), 1),
            "6m": round(min(98.0, base_6m * mult), 1),
            "classic": round(min(98.0, base_classic * mult), 1),
        }
    reg_scores["ALL"] = {
        w: round(sum(reg_scores[r][w] * ALL_REGION_WEIGHTS[r] for r in ALL_REGIONS), 1) for w in WINDOWS
    }

    in_rep, rep_match = match_repertoire([title], repertoire)
    vel = round((trendy - 60.0) * 0.65, 1)
    status, label = classify_trend_status(trendy, vel, base_classic)
    slug = re.sub(r"[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+", "-", title.lower()).strip("-")[:36] or "live"

    return {
        "entity_id": f"live-rel-{slug}",
        "item_type": "song",
        "sub_category": sub_category,
        "canonical_title": title,
        "title_cn": "",
        "title_jp": "",
        "tie_in_title": tie_in,
        "tie_in_title_cn": "",
        "artist": artist,
        "era": era,
        "tags": [sub_category, "live-related"],
        "aliases": [title],
        "external_ids": {},
        "in_repertoire": in_rep,
        "repertoire_match": rep_match,
        "region_scores": reg_scores,
        "matrix": {
            "song_fame": song_fame,
            "tie_in_buzz": tie_in_buzz,
            "artist_fame": artist_fame,
            "trendy": trendy,
        },
        "velocity_7d_pct": vel,
        "trend_status": status,
        "trend_label": label,
        "shelf_life": "long_tail" if song_fame >= 82 else "rising_watch",
        "shelf_life_label": "💎 Long-Tail ROI / 长期必排" if song_fame >= 82 else "🌱 Rising Watch / 潜力观察",
        "audience_fit": "dual",
        "audience_fit_label": "🤝 Dual-Crowd Safe / 双圈通吃",
        "catalyst_label": "",
        "benchmark_role": "",
        "relation_tag": rel_tag,
        "relation_priority": prio,
        "platform_scores": {},
        "history_points": [],
        "strategy_note": (
            f"Live related discovery ({rel_tag}) — Song Fame {int(song_fame)}, Tie-In Buzz {int(tie_in_buzz)}, "
            f"Artist Fame {int(artist_fame)}, Trendy {int(trendy)}. / "
            f"实时检索关联曲目（{rel_tag}）— 歌曲知名度 {int(song_fame)}、联动讨论度 {int(tie_in_buzz)}、"
            f"歌手知名度 {int(artist_fame)}、趋势 {int(trendy)}。"
        ),
        "sample_links": [],
    }
