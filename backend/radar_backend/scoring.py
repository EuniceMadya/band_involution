"""Cross-platform 0-100 normalization, regional aggregation, lifecycle & band strategy scoring."""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from .config import (
    MEME_WEIGHTS_CN,
    MEME_WEIGHTS_OVERSEAS,
    MUSIC_WEIGHTS_CN,
    MUSIC_WEIGHTS_OVERSEAS,
    OVERSEAS_GLOBAL_WEIGHTS,
    QUADRANT_THRESHOLD,
)
from .models import CanonicalEntity, PlatformSignal, RepertoireTrack
from .repertoire import match_repertoire
from .resolver import ANCHOR_CATALOG


def normalize_signals(signals: List[PlatformSignal]) -> List[PlatformSignal]:
    """Normalize raw scores to 0-100 within each (source_id, region, domain) bucket."""
    buckets: Dict[Tuple[str, str, str], List[PlatformSignal]] = defaultdict(list)
    for sig in signals:
        buckets[(sig.source_id, sig.region, sig.domain)].append(sig)

    for _key, group in buckets.items():
        if not group:
            continue
        logs = [math.log1p(max(0.0, s.raw_score)) for s in group]
        min_v, max_v = min(logs), max(logs)
        span = max_v - min_v
        ranked_indices = sorted(range(len(group)), key=lambda i: logs[i])
        n = len(group)
        for rank_pos, idx in enumerate(ranked_indices):
            pct_score = ((rank_pos + 1) / n) * 100.0
            log_score = ((logs[idx] - min_v) / span) * 100.0 if span > 1e-9 else 72.0
            # Blend log magnitude (60%) + rank percentile (40%) to prevent outliers crushing mid-pack
            group[idx].normalized_score = round(min(100.0, max(5.0, log_score * 0.6 + pct_score * 0.4)), 1)
    return signals


def _weighted_avg(scores: Dict[str, float], weights: Dict[str, float]) -> float:
    num = 0.0
    den = 0.0
    for src, val in scores.items():
        w = weights.get(src, 0.15)
        num += val * w
        den += w
    return round(num / den, 1) if den > 0 else 0.0


def classify_quadrant(cn_score: float, os_score: float, threshold: float = QUADRANT_THRESHOLD) -> str:
    if cn_score >= threshold and os_score >= threshold:
        return "universal"
    if cn_score >= threshold and os_score < threshold:
        return "cn_dominant"
    if cn_score < threshold and os_score >= threshold:
        return "overseas_dominant"
    return "niche"


def build_strategy_note(entity: CanonicalEntity) -> str:
    au_live = entity.overseas_heat.get("AU", {}).get("live", 0.0)
    au_ever = entity.overseas_heat.get("AU", {}).get("evergreen", 0.0)
    cn_live = entity.china_heat.get("live", 0.0)
    jp_live = entity.overseas_heat.get("JP", {}).get("live", 0.0)
    twhk_live = entity.overseas_heat.get("TWHK", {}).get("live", 0.0)
    q = classify_quadrant(cn_live, au_live)

    prefix = "Already in !NVOLUTION setlist. " if entity.in_repertoire else ""

    if entity.kind == "meme":
        if entity.is_crossover and entity.velocity_7d_pct < -10:
            return f"{prefix}Fast-decay viral meme-song — better as a 15-30s medley gag than a full cover."
        if q == "cn_dominant":
            return f"{prefix}Huge CN/TW meme ecosystem (Bilibili 鬼畜 + Moegirl 梗), low Western Reddit visibility — gold for Chinese-heavy gigs."
        if q == "universal":
            return f"{prefix}Rare cross-border meme landing in both China and Australia — high audience recognition."
        if q == "overseas_dominant":
            return f"{prefix}Driven by English Reddit & AU/US Shorts — great crowd banter hook for Oz Comic-Con / SMASH!."
        return f"{prefix}Deep-cut cult meme — pays off with veteran otaku crowds."

    # Music mode guidance
    if q == "universal":
        if entity.in_repertoire:
            return f"{prefix}Core mixed-crowd pillar (strong across both CN and AU). Keep in rotation for Sydney cons."
        return f"{prefix}Universal bilingual hit (CN {int(cn_live)} / AU {int(au_live)}) — high-priority setlist candidate for mixed Sydney crowds."
    if q == "cn_dominant":
        if jp_live - au_live >= 20 or twhk_live - au_live >= 25:
            return f"{prefix}Massive in CN/TW/JP (CN {int(cn_live)}, TW {int(twhk_live)}), niche in AU ({int(au_live)}) — killer for Chinese-diaspora gigs."
        return f"{prefix}Strong China ACG signal, quieter in general AU charts — best for CN-heavy anime nights."
    if q == "overseas_dominant":
        return f"{prefix}Hotter in AU/US ({int(au_live)}) than China ({int(cn_live)}) — strong pick for general Western conventions."
    if au_ever >= 75 or entity.china_heat.get("evergreen", 0.0) >= 80:
        return f"{prefix}Low weekly churn but high evergreen nostalgia — reliable anchor for retro / Sound of Anime sets."
    return f"{prefix}Emerging or niche signal — keep on watchlist as regional velocity develops."


def compute_lead_lag(entity: CanonicalEntity) -> str:
    au = entity.overseas_heat.get("AU", {}).get("live", 0.0)
    cn = entity.china_heat.get("live", 0.0)
    jp = entity.overseas_heat.get("JP", {}).get("live", 0.0)
    twhk = entity.overseas_heat.get("TWHK", {}).get("live", 0.0)
    us = entity.overseas_heat.get("US", {}).get("live", 0.0)

    if cn - au >= 25:
        return f"CN leads AU by +{int(round(cn - au))} pts"
    if jp - au >= 16:
        return f"JP leads AU by +{int(round(jp - au))} pts (early rehearsal signal)"
    if twhk - au >= 20:
        return f"TW/HK leads AU by +{int(round(twhk - au))} pts"
    if au - cn >= 20 or us - cn >= 22:
        return f"Overseas (AU/US) leads CN by +{int(round(max(au, us) - cn))} pts"
    return "Balanced across China & Overseas"


def score_entities(
    entities: Dict[str, CanonicalEntity],
    grouped_signals: Dict[str, List[PlatformSignal]],
    repertoire: List[RepertoireTrack],
    historical_lookup: Optional[Dict[str, List[Dict[str, Any]]]] = None,
    use_seed_baselines: bool = False,
) -> List[CanonicalEntity]:
    """Compute final normalized CN & per-region Overseas scores, history, and band insights."""
    anchor_by_id = {a["entity_id"]: a for a in ANCHOR_CATALOG}
    historical_lookup = historical_lookup or {}
    today = datetime.now(timezone.utc).date()

    scored: List[CanonicalEntity] = []
    for eid, entity in entities.items():
        sigs = grouped_signals.get(eid, [])
        anchor = anchor_by_id.get(eid)

        # Skip unpopulated anchors if we are in pure live mode without seed fallback
        if not sigs and not (use_seed_baselines and anchor):
            continue

        # Cross-reference !NVOLUTION repertoire from songs.html (song titles only, never artist names)
        in_rep, rep_label = match_repertoire(
            [entity.canonical_title, entity.title_cn, entity.title_jp],
            repertoire,
        )
        entity.in_repertoire = in_rep
        entity.repertoire_match = rep_label

        if not sigs and use_seed_baselines and anchor:
            _apply_seed_scores(entity, anchor, today)
        else:
            _apply_live_scores(entity, sigs, anchor, historical_lookup.get(eid, []), today)

        # Drop metadata-only dynamic songs with zero actual China or Overseas trend activity
        max_os_live = max((v.get("live", 0.0) for v in entity.overseas_heat.values()), default=0.0)
        if eid.startswith("dyn-") and entity.china_heat.get("live", 0.0) <= 0.0 and max_os_live <= 0.0:
            continue

        # Compute Global blended Overseas heat across sub-regions
        entity.overseas_heat["GLOBAL"] = {}
        for win in ("live", "season", "evergreen"):
            total_w = 0.0
            acc = 0.0
            for reg, w in OVERSEAS_GLOBAL_WEIGHTS.items():
                if reg in entity.overseas_heat:
                    acc += entity.overseas_heat[reg].get(win, 0.0) * w
                    total_w += w
            entity.overseas_heat["GLOBAL"][win] = round(acc / total_w, 1) if total_w > 0 else 0.0

        entity.quadrant_au = classify_quadrant(
            entity.china_heat.get("live", 0.0),
            entity.overseas_heat.get("AU", {}).get("live", 0.0),
        )
        entity.lead_lag_note = compute_lead_lag(entity)
        entity.strategy_note = build_strategy_note(entity)
        scored.append(entity)

    # Sort primarily by combined live momentum (CN + AU)
    scored.sort(
        key=lambda e: (e.china_heat.get("live", 0.0) + e.overseas_heat.get("AU", {}).get("live", 0.0)),
        reverse=True,
    )
    return scored


def _apply_seed_scores(entity: CanonicalEntity, anchor: Dict[str, Any], today) -> None:
    entity.china_heat = {k: float(v) for k, v in anchor["seed_cn"].items()}
    entity.overseas_heat = {
        reg: {k: float(v) for k, v in vals.items()}
        for reg, vals in anchor["seed_os"].items()
    }
    entity.platform_scores_cn = {k: float(v) for k, v in anchor.get("seed_platforms_cn", {}).items()}
    entity.platform_scores_overseas = {
        reg: {k: float(v) for k, v in pmap.items()}
        for reg, pmap in anchor.get("seed_platforms_os", {}).items()
    }
    entity.velocity_7d_pct = float(anchor.get("seed_vel", 0.0))
    entity.lifecycle_type = anchor.get("seed_lifecycle", "Evergreen")

    spark = anchor.get("seed_spark") or [50, 55, 60, 65, 70, 72, 74]
    pts = []
    for i, val in enumerate(spark):
        d = (today - timedelta(days=(len(spark) - 1 - i) * 7)).isoformat()
        cn_ratio = entity.china_heat["live"] / max(1.0, entity.overseas_heat["AU"]["live"])
        pts.append(
            {
                "date": d,
                "cn": round(min(100.0, max(5.0, float(val) * min(1.2, max(0.75, cn_ratio)))), 1),
                "os": round(float(val), 1),
            }
        )
    entity.history_points = pts


def _apply_live_scores(
    entity: CanonicalEntity,
    signals: List[PlatformSignal],
    anchor: Optional[Dict[str, Any]],
    history: List[Dict[str, Any]],
    today,
) -> None:
    cn_weights = MEME_WEIGHTS_CN if entity.kind == "meme" else MUSIC_WEIGHTS_CN
    os_weights = MEME_WEIGHTS_OVERSEAS if entity.kind == "meme" else MUSIC_WEIGHTS_OVERSEAS

    # Collect max normalized score per source in China and each Overseas region
    cn_by_src: Dict[str, float] = {}
    os_by_reg_src: Dict[str, Dict[str, float]] = {r: {} for r in ("AU", "US", "JP", "TWHK")}
    global_os_src: Dict[str, float] = {}
    evergreen_hints: List[float] = []

    for sig in signals:
        score = sig.normalized_score
        if sig.extra.get("bucket") == "evergreen":
            evergreen_hints.append(score)
        if sig.market == "CN":
            cn_by_src[sig.source_id] = max(cn_by_src.get(sig.source_id, 0.0), score)
        elif sig.market == "OVERSEAS":
            if sig.region in os_by_reg_src:
                cur = os_by_reg_src[sig.region].get(sig.source_id, 0.0)
                os_by_reg_src[sig.region][sig.source_id] = max(cur, score)
            else:
                global_os_src[sig.source_id] = max(global_os_src.get(sig.source_id, 0.0), score)

    # Propagate global overseas sources (e.g. AniList) into each regional breakdown if missing
    for reg in ("AU", "US", "JP", "TWHK"):
        for src, val in global_os_src.items():
            os_by_reg_src[reg].setdefault(src, val)

    cn_live = _weighted_avg(cn_by_src, cn_weights)
    if cn_live == 0.0 and anchor:
        cn_live = round(anchor["seed_cn"]["live"] * 0.35, 1)

    os_heat: Dict[str, Dict[str, float]] = {}
    for reg in ("AU", "US", "JP", "TWHK"):
        reg_live = _weighted_avg(os_by_reg_src[reg], os_weights)
        if reg_live == 0.0 and global_os_src:
            reg_live = _weighted_avg(global_os_src, os_weights)
        elif reg_live == 0.0 and anchor:
            reg_live = round(anchor["seed_os"][reg]["live"] * 0.35, 1)

        hist_vals = [h.get(reg.lower(), h.get("os", reg_live)) for h in history[-30:]]
        reg_season = round(sum(hist_vals + [reg_live]) / (len(hist_vals) + 1), 1)
        ever_base = max(evergreen_hints) if evergreen_hints else (anchor["seed_os"][reg]["evergreen"] if anchor else reg_season)
        reg_ever = round(max(reg_season * 0.85, ever_base), 1)
        os_heat[reg] = {"live": reg_live, "season": reg_season, "evergreen": reg_ever}

    hist_cn = [h.get("cn", cn_live) for h in history[-30:]]
    cn_season = round(sum(hist_cn + [cn_live]) / (len(hist_cn) + 1), 1)
    cn_ever_base = anchor["seed_cn"]["evergreen"] if anchor else cn_season
    cn_ever = round(max(cn_season * 0.85, cn_ever_base), 1)

    entity.china_heat = {"live": cn_live, "season": cn_season, "evergreen": cn_ever}
    entity.overseas_heat = os_heat
    entity.platform_scores_cn = cn_by_src
    entity.platform_scores_overseas = os_by_reg_src

    # Velocity & lifecycle from SQLite history if available
    if len(history) >= 2:
        prev = history[0]
        prev_avg = (prev.get("cn", 0.0) + prev.get("au", prev.get("os", 0.0))) / 2.0
        cur_avg = (cn_live + os_heat["AU"]["live"]) / 2.0
        vel = ((cur_avg - prev_avg) / max(10.0, prev_avg)) * 100.0
        entity.velocity_7d_pct = round(max(-60.0, min(150.0, vel)), 1)
        entity.history_points = history[-14:] + [{"date": today.isoformat(), "cn": cn_live, "os": os_heat["AU"]["live"]}]
    else:
        entity.velocity_7d_pct = round((cn_live + os_heat["AU"]["live"]) * 0.12 - 4.0, 1)
        entity.history_points = [
            {"date": (today - timedelta(days=7)).isoformat(), "cn": round(cn_live * 0.9, 1), "os": round(os_heat["AU"]["live"] * 0.9, 1)},
            {"date": today.isoformat(), "cn": cn_live, "os": os_heat["AU"]["live"]},
        ]

    if entity.velocity_7d_pct >= 20:
        entity.lifecycle_type = "Seasonal Rocket"
    elif entity.velocity_7d_pct <= -12:
        entity.lifecycle_type = "Viral Spike → Decay"
    elif cn_ever >= 85 or os_heat["AU"]["evergreen"] >= 85:
        entity.lifecycle_type = "Evergreen Classic"
    elif cn_live - os_heat["AU"]["live"] >= 30:
        entity.lifecycle_type = "CN Cult Ecosystem"
    else:
        entity.lifecycle_type = "Steady Momentum"


def build_repertoire_gap_report(
    entities: List[CanonicalEntity],
    repertoire: List[RepertoireTrack],
) -> Dict[str, Any]:
    """Summarize !NVOLUTION setlist balance and top uncovered song/meme opportunities."""
    music = [e for e in entities if e.kind == "music"]
    covered = [e for e in music if e.in_repertoire]
    uncovered = [e for e in music if not e.in_repertoire]

    mixed_sydney = sorted(
        [e for e in uncovered if e.quadrant_au == "universal"],
        key=lambda e: e.china_heat["live"] + e.overseas_heat["AU"]["live"],
        reverse=True,
    )[:5]
    cn_diaspora = sorted(
        [e for e in uncovered if e.quadrant_au == "cn_dominant"],
        key=lambda e: e.china_heat["live"],
        reverse=True,
    )[:5]
    overseas_con = sorted(
        [e for e in uncovered if e.quadrant_au == "overseas_dominant"],
        key=lambda e: e.overseas_heat["AU"]["live"],
        reverse=True,
    )[:5]
    meme_gags = sorted(
        [e for e in entities if e.is_crossover and not e.in_repertoire],
        key=lambda e: max(e.china_heat["live"], e.overseas_heat["AU"]["live"]),
        reverse=True,
    )[:5]

    avg_cn = round(sum(e.china_heat["evergreen"] for e in covered) / max(1, len(covered)), 1)
    avg_au = round(sum(e.overseas_heat["AU"]["evergreen"] for e in covered) / max(1, len(covered)), 1)

    return {
        "total_songs_in_html": len(repertoire),
        "tracked_repertoire_matches": len(covered),
        "repertoire_evergreen_balance": {"china": avg_cn, "au": avg_au},
        "opportunities": {
            "mixed_sydney_crowd": [
                {
                    "entity_id": e.entity_id,
                    "title": e.canonical_title,
                    "anime": e.anime_title,
                    "artist": e.artist,
                    "cn": e.china_heat["live"],
                    "au": e.overseas_heat["AU"]["live"],
                    "reason": e.strategy_note,
                }
                for e in mixed_sydney
            ],
            "cn_diaspora_hits": [
                {
                    "entity_id": e.entity_id,
                    "title": e.canonical_title,
                    "anime": e.anime_title,
                    "artist": e.artist,
                    "cn": e.china_heat["live"],
                    "au": e.overseas_heat["AU"]["live"],
                    "reason": e.strategy_note,
                }
                for e in cn_diaspora
            ],
            "overseas_con_hits": [
                {
                    "entity_id": e.entity_id,
                    "title": e.canonical_title,
                    "anime": e.anime_title,
                    "artist": e.artist,
                    "cn": e.china_heat["live"],
                    "au": e.overseas_heat["AU"]["live"],
                    "reason": e.strategy_note,
                }
                for e in overseas_con
            ],
            "meme_medley_gags": [
                {
                    "entity_id": e.entity_id,
                    "title": e.canonical_title,
                    "anime": e.anime_title,
                    "cn": e.china_heat["live"],
                    "au": e.overseas_heat["AU"]["live"],
                    "velocity": e.velocity_7d_pct,
                }
                for e in meme_gags
            ],
        },
    }
