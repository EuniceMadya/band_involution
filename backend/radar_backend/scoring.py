"""Scoring engine for the 4 time-window leaderboards (7d/3m/6m/classic) and 4-dimension Matrix.

4 Matrix Dimensions (0-100):
  - song_fame:   歌曲本身有名程度 (Song fame & recognition)
  - tie_in_buzz: 联动动漫/游戏讨论度 (Linked anime/game buzz)
  - artist_fame: 歌手知名度 (Artist recognition)
  - trendy:      Trendy 程度 (Rising momentum / current hype)
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from .artist_fame import estimate_artist_fame
from .catalog import ANCHOR_CATALOG, DEFAULT_UPCOMING_CATALYSTS
from .config import OVERSEAS_GLOBAL_WEIGHTS
from .models import CanonicalEntity, PlatformSignal, RepertoireTrack
from .repertoire import match_repertoire
from .song_cleaner import normalize_for_fuzzy

ALL_REGIONS = ("CN", "AU", "JP", "TWHK", "US")
WINDOWS = ("7d", "3m", "6m", "classic")

# Blend weights for "ALL" combined region leaderboard
ALL_REGION_WEIGHTS: Dict[str, float] = {
    "CN": 0.28,
    "AU": 0.24,
    "JP": 0.22,
    "TWHK": 0.14,
    "US": 0.12,
}


def normalize_signals(signals: List[PlatformSignal]) -> List[PlatformSignal]:
    """Normalize raw scores to 0-100 within each (source_id, region) bucket."""
    buckets: Dict[Tuple[str, str], List[PlatformSignal]] = defaultdict(list)
    for sig in signals:
        buckets[(sig.source_id, sig.region)].append(sig)

    for _key, group in buckets.items():
        if not group:
            continue
        logs = [math.log1p(max(0.0, s.raw_score)) for s in group]
        min_v, max_v = min(logs), max(logs)
        span = max_v - min_v
        ranked = sorted(range(len(group)), key=lambda i: logs[i])
        n = len(group)
        for rank_pos, idx in enumerate(ranked):
            pct_score = ((rank_pos + 1) / n) * 100.0
            log_score = ((logs[idx] - min_v) / span) * 100.0 if span > 1e-9 else 72.0
            group[idx].normalized_score = round(min(100.0, max(12.0, log_score * 0.6 + pct_score * 0.4)), 1)
    return signals


def classify_trend_status(trendy: float, vel: float, classic_score: float) -> Tuple[str, str]:
    """Return (status_code, bilingual English/Chinese trend badge)."""
    if vel >= 20.0 or trendy >= 88.0:
        return "rising_fast", "🔥 Rising Fast / 急速上升"
    if vel >= 8.0 or trendy >= 74.0:
        return "rising", "📈 Trending Up / 热度走高"
    if vel <= -8.0:
        return "cooling", "📉 Cooling / 峰值回落"
    if classic_score >= 85.0 and trendy < 60.0:
        return "evergreen", "⭐ Evergreen / 经典常青"
    return "steady", "⚡ Steady / 稳步流行"


def classify_shelf_life(entity: CanonicalEntity) -> Tuple[str, str]:
    """Estimate rehearsal ROI / trend half-life from 7d/3m/6m/classic trajectory."""
    all_w = entity.region_scores.get("ALL") or {}
    w7 = float(all_w.get("7d", 0.0))
    w3m = float(all_w.get("3m", 0.0))
    w6m = float(all_w.get("6m", 0.0))
    wcl = float(all_w.get("classic", 0.0))
    sf = float(entity.matrix.get("song_fame", 0.0))
    tr = float(entity.matrix.get("trendy", 0.0))
    tags = {t.lower() for t in (entity.tags or [])}

    if ("meme" in tags or "viral" in tags) and wcl < 81.0 and tr >= 75.0:
        return "short_flash", "⚡ Short Flash / 短期抢热"
    if (w7 - wcl >= 14.0 and wcl < 78.0 and tr >= 80.0):
        return "short_flash", "⚡ Short Flash / 短期抢热"
    if wcl >= 86.0 and tr < 62.0:
        return "classic", "⭐ Timeless Classic / 经典常青"
    if (sf >= 82.0 and wcl >= 80.0) or (w3m >= 78.0 and w6m >= 76.0):
        return "long_tail", "💎 Long-Tail ROI / 长期必排"
    return "rising_watch", "🌱 Rising Watch / 潜力观察"


def classify_audience_fit(entity: CanonicalEntity) -> Tuple[str, str]:
    """Classify Sydney gig audience fit by comparing Greater China vs AU/US vs JP strength."""
    rs = entity.region_scores or {}

    def _blend(reg: str) -> float:
        w = rs.get(reg) or {}
        return float(w.get("7d", 0.0)) * 0.65 + float(w.get("classic", 0.0)) * 0.35

    cn_score = max(_blend("CN"), _blend("TWHK"))
    west_score = max(_blend("AU"), _blend("US"))
    jp_score = _blend("JP")
    diff = cn_score - west_score

    if diff >= 12.0:
        return "cn_heavy", "🏮 CN Crowd Bomb / 华语专场核弹"
    if diff <= -12.0:
        return "au_west", "🇦🇺 AU·West Con Bomb / 澳洲西人漫展核弹"
    if jp_score - max(cn_score, west_score) >= 9.0:
        return "jp_leading", "🇯🇵 JP Leading / 日本先行热曲"
    if cn_score >= 68.0 and west_score >= 68.0:
        return "dual", "🤝 Dual-Crowd Safe / 双圈通吃"
    return "niche", "🎯 Cult / Niche / 特色选曲"


def build_upcoming_catalysts(upcoming_signals: List[PlatformSignal]) -> List[Dict[str, Any]]:
    """Build ranked list of upcoming anime sequels/movies combining live AniList + curated baseline."""
    catalysts: List[Dict[str, Any]] = []
    seen_norms: set[str] = set()

    # Map curated baselines by franchise norm so live AniList items inherit CN titles & rehearsal tips
    baseline_by_norm: Dict[str, Dict[str, Any]] = {}
    for item in DEFAULT_UPCOMING_CATALYSTS:
        for key in (item["title"], item.get("franchise_match", "")):
            nk = normalize_for_fuzzy(key)
            if len(nk) >= 4:
                baseline_by_norm[nk] = item

    # 1. Live AniList NOT_YET_RELEASED items first (sorted by popularity)
    ordered_live = sorted(upcoming_signals, key=lambda s: float(s.raw_score or 0.0), reverse=True)
    for sig in ordered_live[:12]:
        title = (sig.entity_hint or "").strip()
        nt = normalize_for_fuzzy(title)
        if not nt or nt in seen_norms:
            continue
        matched_base = None
        for bnorm, bitem in baseline_by_norm.items():
            if bnorm in nt or nt in bnorm:
                matched_base = bitem
                break
        seen_norms.add(nt)
        if matched_base:
            seen_norms.add(normalize_for_fuzzy(matched_base["title"]))

        pop = float(sig.extra.get("popularity") or sig.raw_score or 20000.0)
        hype = int(min(99, max(72, round(68 + (pop / 180000.0) * 30))))
        franchise = matched_base["franchise_match"] if matched_base else title.split(":")[0].strip()
        catalysts.append(
            {
                "title": title,
                "title_cn": (matched_base or {}).get("title_cn") or sig.extra.get("title_native") or "",
                "franchise_match": franchise,
                "window": sig.extra.get("window") or "Upcoming / 即将开播",
                "hype_score": hype,
                "format": sig.extra.get("format") or "TV",
                "rehearsal_tip": (matched_base or {}).get(
                    "rehearsal_tip",
                    "High-hype upcoming release — rehearse franchise OP/EDs early before premiere. / 高期待新作，建议提前排练同系列曲目抢占开播红利。",
                ),
                "url": sig.url or "",
                "live": True,
            }
        )

    # 2. Fill remaining slots with curated baseline catalysts (ensures rich preview even in seed mode)
    for item in DEFAULT_UPCOMING_CATALYSTS:
        nt = normalize_for_fuzzy(item["title"])
        nf = normalize_for_fuzzy(item.get("franchise_match", ""))
        if nt in seen_norms or any(nf and len(nf) >= 4 and (nf in sn or sn in nf) for sn in seen_norms):
            continue
        seen_norms.add(nt)
        catalysts.append({**item, "live": False})

    catalysts.sort(key=lambda c: int(c.get("hype_score", 0)), reverse=True)
    return catalysts[:10]


def attach_upcoming_catalysts(
    entities: List[CanonicalEntity],
    catalysts: List[Dict[str, Any]],
) -> None:
    """Tag entities whose franchise has a major upcoming sequel / movie release."""
    cat_keys: List[Tuple[str, str]] = []
    for cat in catalysts:
        fm = normalize_for_fuzzy(cat.get("franchise_match") or cat.get("title") or "")
        if len(fm) >= 4:
            cat_keys.append((fm, f"⏳ Upcoming: {cat['title']} / 续作前瞻"))

    if not cat_keys:
        return

    for ent in entities:
        hay = normalize_for_fuzzy(f"{ent.tie_in_title} {ent.canonical_title}")
        if not hay:
            continue
        for fm, label in cat_keys:
            if fm in hay:
                ent.catalyst_label = label
                break


def build_strategy_note(entity: CanonicalEntity) -> str:
    m = entity.matrix
    sf, tb, af, tr = m["song_fame"], m["tie_in_buzz"], m["artist_fame"], m["trendy"]
    cn7 = entity.region_scores.get("CN", {}).get("7d", 0.0)
    au7 = entity.region_scores.get("AU", {}).get("7d", 0.0)
    en_prefix = "In !NVOLUTION setlist. " if entity.in_repertoire else ""
    cn_prefix = "✓ 已在乐队歌单中。" if entity.in_repertoire else ""

    if entity.item_type in ("anime", "game"):
        if tr >= 85:
            return (
                f"{en_prefix}Surging discussion right now (Trendy {int(tr)}) — prioritize its OP/ED tracks. / "
                f"{cn_prefix}当前讨论度正处于高爆发期 (Trendy {int(tr)})，建议优先关注其 OP/ED。"
            )
        if cn7 - au7 >= 25:
            return (
                f"{en_prefix}Much hotter in China than AU (CN {int(cn7)} vs AU {int(au7)}) — huge for Chinese ACG crowds. / "
                f"{cn_prefix}中区热度显著高于澳洲 (CN {int(cn7)} vs AU {int(au7)})，华语二次元专场反响极强。"
            )
        if au7 - cn7 >= 20:
            return (
                f"{en_prefix}Stronger in Australia/West (AU {int(au7)} vs CN {int(cn7)}) — great fit for local Sydney cons. / "
                f"{cn_prefix}澳洲/海外讨论度领跑 (AU {int(au7)} vs CN {int(cn7)})，适合本地漫展演出。"
            )
        return (
            f"{en_prefix}Balanced popularity across China and overseas — reliable crowd recognition. / "
            f"{cn_prefix}中海外讨论度均衡，属于稳健高认知作品。"
        )

    # Song guidance based on 4-dimension Matrix shape (bilingual EN / CN)
    if sf >= 85 and tb >= 82 and tr >= 75:
        return (
            f"{en_prefix}All-rounder hit (famous song + hyped anime + strong trend) — safe win for mixed Sydney crowds. / "
            f"{cn_prefix}四维全能热门曲（歌红+番火+趋势高），悉尼混合观众场闭眼稳赢。"
        )
    if tr >= 85 and tb >= 80:
        return (
            f"{en_prefix}Fast-rising seasonal hit driven by show hype (Trendy {int(tr)}) — great near-term addition. / "
            f"{cn_prefix}新番/高讨论度驱动的急速上升曲 (Trendy {int(tr)})，建议趁热度排进近期歌单。"
        )
    if sf >= 82 and tb <= 35:
        return (
            f"{en_prefix}Stands on its own without an anime tie-in (Song Fame {int(sf)} / Tie-In {int(tb)}) — broad J-Pop/Vocaloid appeal. / "
            f"{cn_prefix}不靠动漫联动、纯靠歌曲本身出圈 (歌曲知名度 {int(sf)} / 联动 {int(tb)})，泛J-Pop/Vocaloid受众通吃。"
        )
    if cn7 - au7 >= 25:
        return (
            f"{en_prefix}Huge across China (Mainland, Taiwan & Hong Kong) (CN {int(cn7)} vs AU {int(au7)}) — killer for Chinese-heavy gigs; pair with mainstream hits at Western cons. / "
            f"{cn_prefix}中国大陆及中国台湾香港热度极高 (CN {int(cn7)} vs AU {int(au7)})，华语二次元场大杀器，纯西人漫展需搭配大众曲。"
        )
    if au7 - cn7 >= 20:
        return (
            f"{en_prefix}Hotter in Australia/US (AU {int(au7)} vs CN {int(cn7)}) — ideal for Oz Comic-Con / SMASH!. / "
            f"{cn_prefix}澳洲/欧美热度更高 (AU {int(au7)} vs CN {int(cn7)})，非常适合 Oz Comic-Con / SMASH! 等本地漫展。"
        )
    if sf >= 84 and tr < 58:
        return (
            f"{en_prefix}Evergreen classic (Song Fame {int(sf)}) — timeless sing-along regardless of seasonal hype. / "
            f"{cn_prefix}高知名经典常青曲 (歌曲知名度 {int(sf)})，不追短期热点、任何时候演都不会冷场。"
        )
    if af >= 90:
        return (
            f"{en_prefix}Backed by a marquee artist (Artist Fame {int(af)}) — strong live crowd pull. / "
            f"{cn_prefix}顶流歌手加持 (歌手知名度 {int(af)})，乐队现场极易带动熟悉该歌手的观众。"
        )
    return (
        f"{en_prefix}Balanced candidate — match to your venue's CN/AU audience split. / "
        f"{cn_prefix}表现均衡的候选曲目，可结合演出地区观众结构搭配使用。"
    )


def score_entities(
    entities: Dict[str, CanonicalEntity],
    grouped_signals: Dict[str, List[PlatformSignal]],
    repertoire: List[RepertoireTrack],
    historical_lookup: Optional[Dict[str, List[Dict[str, Any]]]] = None,
    use_seed_baselines: bool = False,
) -> List[CanonicalEntity]:
    """Compute regional 4-window leaderboard scores + 4-dimension evaluation Matrix."""
    anchor_by_id = {a["entity_id"]: a for a in ANCHOR_CATALOG}
    historical_lookup = historical_lookup or {}
    today = datetime.now(timezone.utc).date()

    # Pass 1: Score Anime & Game entities first so linked Songs inherit real live `tie_in_buzz`!
    tie_in_buzz_map: Dict[str, float] = {}
    ordered_ids = sorted(entities.keys(), key=lambda eid: 0 if entities[eid].item_type in ("anime", "game") else 1)

    scored: List[CanonicalEntity] = []
    for eid in ordered_ids:
        entity = entities[eid]
        sigs = grouped_signals.get(eid, [])
        anchor = anchor_by_id.get(eid)

        # Always keep canonical anchors cleanly hydrated with live signals overlaid on baseline priors
        # (prevents live runs from wiping classic/benchmark songs when AnimeThemes or Reddit has an outage)
        if not sigs and not anchor:
            continue

        if entity.item_type == "song":
            in_rep, rep_label = match_repertoire(
                [entity.canonical_title, entity.title_cn, entity.title_jp],
                repertoire,
            )
            entity.in_repertoire = in_rep
            entity.repertoire_match = rep_label

        if not sigs and anchor:
            _apply_seed_scores(entity, anchor, today)
        else:
            _apply_live_scores(
                entity,
                sigs,
                anchor,
                historical_lookup.get(eid, []),
                tie_in_buzz_map,
                today,
            )

        # Drop metadata-only dynamic songs that have zero actual CN/Overseas chart heat
        all_7d = entity.region_scores.get("ALL", {}).get("7d", 0.0)
        if eid.startswith("dyn-") and all_7d <= 0.0:
            continue

        # Record Anime / Game live discussion buzz so tied songs pick it up automatically
        if entity.item_type in ("anime", "game"):
            buzz_val = max(
                entity.matrix.get("tie_in_buzz", 0.0),
                entity.region_scores.get("ALL", {}).get("7d", 0.0),
            )
            for key in (entity.canonical_title, entity.title_cn, entity.title_jp, *entity.aliases):
                nk = normalize_for_fuzzy(key)
                if len(nk) >= 2:
                    tie_in_buzz_map[nk] = max(tie_in_buzz_map.get(nk, 0.0), buzz_val)

        classic_all = entity.region_scores.get("ALL", {}).get("classic", 0.0)
        status, label = classify_trend_status(entity.matrix["trendy"], entity.velocity_7d_pct, classic_all)
        entity.trend_status = status
        entity.trend_label = label
        sl_code, sl_label = classify_shelf_life(entity)
        entity.shelf_life = sl_code
        entity.shelf_life_label = sl_label
        af_code, af_label = classify_audience_fit(entity)
        entity.audience_fit = af_code
        entity.audience_fit_label = af_label
        entity.strategy_note = build_strategy_note(entity)
        scored.append(entity)

    scored.sort(
        key=lambda e: (e.region_scores.get("ALL", {}).get("7d", 0.0) + e.matrix.get("song_fame", 0.0) * 0.25),
        reverse=True,
    )
    return scored


def _compute_all_region(reg_scores: Dict[str, Dict[str, float]]) -> Dict[str, float]:
    out: Dict[str, float] = {}
    for win in WINDOWS:
        num = 0.0
        den = 0.0
        for reg, w in ALL_REGION_WEIGHTS.items():
            if reg in reg_scores:
                num += reg_scores[reg].get(win, 0.0) * w
                den += w
        out[win] = round(num / den, 1) if den > 0 else 0.0
    return out


def _apply_seed_scores(entity: CanonicalEntity, anchor: Dict[str, Any], today) -> None:
    reg_scores = {
        reg: {win: float(val) for win, val in wmap.items()}
        for reg, wmap in anchor["seed_regions"].items()
    }
    reg_scores["ALL"] = _compute_all_region(reg_scores)
    entity.region_scores = reg_scores

    entity.matrix = {k: float(v) for k, v in anchor["seed_matrix"].items()}
    entity.velocity_7d_pct = float(anchor.get("seed_vel", 0.0))

    # Build clean 7-point trajectory for history chart
    w_7d = reg_scores["ALL"]["7d"]
    w_3m = reg_scores["ALL"]["3m"]
    w_6m = reg_scores["ALL"]["6m"]
    curve = [w_6m * 0.94, w_6m, (w_6m + w_3m) / 2, w_3m, (w_3m + w_7d) / 2, w_7d * 0.98, w_7d]
    entity.history_points = [
        {"date": (today - timedelta(days=(6 - i) * 14)).isoformat(), "score": round(min(100.0, max(5.0, v)), 1)}
        for i, v in enumerate(curve)
    ]


def _apply_live_scores(
    entity: CanonicalEntity,
    signals: List[PlatformSignal],
    anchor: Optional[Dict[str, Any]],
    history: List[Dict[str, Any]],
    tie_in_buzz_map: Dict[str, float],
    today,
) -> None:
    # Aggregate max normalized score per region and per source
    by_region: Dict[str, List[float]] = defaultdict(list)
    by_source: Dict[str, float] = {}
    global_scores: List[float] = []

    for sig in signals:
        sc = float(sig.normalized_score)
        if sc <= 0:
            continue
        by_source[sig.source_id] = max(by_source.get(sig.source_id, 0.0), sc)
        if sig.region in ALL_REGIONS:
            by_region[sig.region].append(sc)
        elif sig.market == "CN":
            by_region["CN"].append(sc)
        elif sig.market == "OVERSEAS":
            global_scores.append(sc)

    entity.platform_scores = {k: round(v, 1) for k, v in by_source.items()}

    # Compute 4-window scores per region cleanly
    reg_scores: Dict[str, Dict[str, float]] = {}
    global_avg = (sum(global_scores) / len(global_scores)) if global_scores else 0.0

    for reg in ALL_REGIONS:
        seed_r = anchor["seed_regions"][reg] if anchor else None
        vals = by_region.get(reg, [])
        live_obs = max(vals) if vals else (global_avg if (reg != "CN" and global_avg > 0) else 0.0)

        if live_obs > 0 and seed_r:
            # Blend live observation (65%) with anchor prior (35%) for stability
            s_7d = round(live_obs * 0.65 + seed_r["7d"] * 0.35, 1)
            s_3m = round(live_obs * 0.35 + seed_r["3m"] * 0.65, 1)
            s_6m = round(live_obs * 0.20 + seed_r["6m"] * 0.80, 1)
            s_classic = round(max(seed_r["classic"], live_obs * 0.55), 1)
        elif live_obs > 0:
            s_7d = round(live_obs, 1)
            s_3m = round(live_obs * 0.88, 1)
            s_6m = round(live_obs * 0.78, 1)
            s_classic = round(live_obs * 0.62, 1)
        elif seed_r:
            s_7d = float(seed_r["7d"])
            s_3m = float(seed_r["3m"])
            s_6m = float(seed_r["6m"])
            s_classic = float(seed_r["classic"])
        else:
            # Dynamic song charted in one region (e.g. JP) — estimate modest spillover in adjacent regions
            other_live = [max(v) for v in by_region.values() if v]
            peak = max(other_live) if other_live else 0.0
            spill = 0.45 if reg in ("TWHK", "AU") else 0.32
            s_7d = round(peak * spill, 1)
            s_3m = round(s_7d * 0.9, 1)
            s_6m = round(s_7d * 0.8, 1)
            s_classic = round(s_7d * 0.65, 1)

        reg_scores[reg] = {"7d": s_7d, "3m": s_3m, "6m": s_6m, "classic": s_classic}

    reg_scores["ALL"] = _compute_all_region(reg_scores)
    entity.region_scores = reg_scores

    # --- Compute the 4 Matrix Dimensions (0-100) ---
    all_7d = reg_scores["ALL"]["7d"]
    all_3m = reg_scores["ALL"]["3m"]
    all_6m = reg_scores["ALL"]["6m"]
    all_classic = reg_scores["ALL"]["classic"]
    max_live = max((reg_scores[r]["7d"] for r in ALL_REGIONS), default=all_7d)

    # 1. 歌曲本身有名程度 (song_fame)
    if anchor:
        song_fame = round(min(100.0, anchor["seed_matrix"]["song_fame"] * 0.65 + max(all_classic, max_live) * 0.35), 1)
    else:
        song_fame = round(min(100.0, max(45.0, max_live * 0.78 + all_classic * 0.22)), 1)

    # 2. 联动动漫/游戏讨论度 (tie_in_buzz)
    linked_buzz = 0.0
    if entity.tie_in_title:
        nk = normalize_for_fuzzy(entity.tie_in_title)
        linked_buzz = tie_in_buzz_map.get(nk, 0.0)
    if linked_buzz == 0.0 and entity.tie_in_title_cn:
        linked_buzz = tie_in_buzz_map.get(normalize_for_fuzzy(entity.tie_in_title_cn), 0.0)

    if entity.item_type in ("anime", "game"):
        tie_in_buzz = round(min(100.0, max(max_live, all_3m)), 1)
    elif entity.sub_category in ("jrock", "vocaloid") and linked_buzz == 0.0:
        tie_in_buzz = float(anchor["seed_matrix"]["tie_in_buzz"]) if anchor else 22.0
    elif linked_buzz > 0.0:
        base_tb = float(anchor["seed_matrix"]["tie_in_buzz"]) if anchor else linked_buzz
        tie_in_buzz = round(min(100.0, linked_buzz * 0.6 + base_tb * 0.4), 1)
    else:
        tie_in_buzz = float(anchor["seed_matrix"]["tie_in_buzz"]) if anchor else round(max_live * 0.65, 1)

    # 3. 歌手知名度 (artist_fame)
    if anchor:
        artist_fame = float(anchor["seed_matrix"]["artist_fame"])
    else:
        artist_fame = estimate_artist_fame(entity.artist, live_chart_score=max_live)

    # 4. Trendy 程度 (trendy — rising/current surge vs 3m/6m baseline)
    vel = round(((all_7d - all_6m) / max(15.0, all_6m)) * 100.0, 1)
    if anchor and abs(vel) < 2.0:
        vel = float(anchor.get("seed_vel", vel))
    entity.velocity_7d_pct = max(-45.0, min(95.0, vel))

    momentum_bonus = max(-15.0, min(22.0, entity.velocity_7d_pct * 0.55))
    raw_trendy = min(100.0, max(18.0, all_7d * 0.72 + max_live * 0.28 + momentum_bonus * 0.5))
    if anchor:
        trendy = round(min(100.0, anchor["seed_matrix"]["trendy"] * 0.45 + raw_trendy * 0.55), 1)
    else:
        trendy = round(raw_trendy, 1)

    entity.matrix = {
        "song_fame": song_fame,
        "tie_in_buzz": round(tie_in_buzz, 1),
        "artist_fame": round(artist_fame, 1),
        "trendy": trendy,
    }

    if len(history) >= 2:
        entity.history_points = history[-14:] + [{"date": today.isoformat(), "score": all_7d}]
    else:
        entity.history_points = [
            {"date": (today - timedelta(days=90)).isoformat(), "score": all_6m},
            {"date": (today - timedelta(days=45)).isoformat(), "score": all_3m},
            {"date": today.isoformat(), "score": all_7d},
        ]


def build_repertoire_gap_report(
    entities: List[CanonicalEntity],
    repertoire: List[RepertoireTrack],
) -> Dict[str, Any]:
    """Summarize !NVOLUTION repertoire coverage against tracked songs."""
    songs = [e for e in entities if e.item_type == "song"]
    covered = [e for e in songs if e.in_repertoire]
    uncovered = [e for e in songs if not e.in_repertoire]
    top_gaps = sorted(uncovered, key=lambda e: e.region_scores.get("ALL", {}).get("7d", 0.0), reverse=True)[:8]

    return {
        "total_songs_in_html": len(repertoire),
        "tracked_repertoire_matches": len(covered),
        "top_uncovered": [
            {
                "entity_id": e.entity_id,
                "title": e.canonical_title,
                "sub_category": e.sub_category,
                "artist": e.artist,
                "score_7d": e.region_scores.get("ALL", {}).get("7d", 0.0),
                "trendy": e.matrix.get("trendy", 0.0),
            }
            for e in top_gaps
        ],
    }
