"""FastAPI server exposing the China vs. Overseas Anime Music & Meme Trend Radar API."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .config import OVERSEAS_REGIONS, load_settings
from .pipeline import TrendRadarPipeline
from .scoring import classify_quadrant

settings = load_settings()
pipeline = TrendRadarPipeline(settings=settings)

app = FastAPI(
    title="!NVOLUTION Anime Music & Meme Trend Radar API",
    version="0.1.0",
    description="China vs. Overseas (AU/US/JP/TW-HK) anime music & meme trend analytics backend.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> Dict[str, Any]:
    snap = pipeline.get_latest_or_seed()
    return {
        "status": "ok",
        "mode": snap["mode"],
        "synced_at": snap["synced_at"],
        "entity_count": len(snap["entities"]),
        "sources": snap["sources"],
    }


@app.get("/api/regions")
def list_regions() -> Dict[str, Any]:
    return {"regions": OVERSEAS_REGIONS}


@app.get("/api/sources")
def list_sources() -> Dict[str, Any]:
    snap = pipeline.get_latest_or_seed()
    return {"synced_at": snap["synced_at"], "mode": snap["mode"], "sources": snap["sources"]}


@app.get("/api/trends")
def get_trends(
    mode: str = Query("music", pattern="^(music|meme|crossover|all)$"),
    category: str = Query("all", pattern="^(all|anime|vocaloid|game|jmusic|meme)$"),
    region: str = Query("AU", pattern="^(AU|US|JP|TWHK|GLOBAL)$"),
    window: str = Query("live", pattern="^(live|season|evergreen)$"),
    repertoire_only: Optional[bool] = Query(None),
    q: Optional[str] = Query(None, max_length=80),
) -> Dict[str, Any]:
    """Return filtered trend entities and quadrant groupings for the chosen lens & region."""
    snap = pipeline.get_latest_or_seed()
    items: List[Dict[str, Any]] = []

    for ent in snap["entities"]:
        if mode == "music" and ent["kind"] != "music":
            continue
        if mode == "meme" and ent["kind"] != "meme":
            continue
        if mode == "crossover" and not ent.get("is_crossover"):
            continue
        if category != "all" and ent.get("category", "anime") != category:
            continue
        if repertoire_only is True and not ent.get("in_repertoire"):
            continue
        if repertoire_only is False and ent.get("in_repertoire"):
            continue
        if q:
            needle = q.lower()
            hay = " ".join(
                [
                    ent.get("canonical_title", ""),
                    ent.get("title_cn", ""),
                    ent.get("title_jp", ""),
                    ent.get("anime_title", ""),
                    ent.get("anime_title_cn", ""),
                    ent.get("artist", ""),
                    " ".join(ent.get("tags") or []),
                ]
            ).lower()
            if needle not in hay:
                continue

        cn_val = float((ent.get("china_heat") or {}).get(window, 0.0))
        os_val = float(((ent.get("overseas_heat") or {}).get(region) or {}).get(window, 0.0))
        enriched = dict(ent)
        enriched["active_cn_score"] = cn_val
        enriched["active_os_score"] = os_val
        enriched["active_quadrant"] = classify_quadrant(cn_val, os_val)
        items.append(enriched)

    items.sort(key=lambda e: e["active_cn_score"] + e["active_os_score"], reverse=True)
    return {
        "synced_at": snap["synced_at"],
        "mode": snap["mode"],
        "query": {"mode": mode, "region": region, "window": window},
        "regions": OVERSEAS_REGIONS,
        "sources": snap["sources"],
        "count": len(items),
        "entities": items,
    }


@app.get("/api/entity/{entity_id}")
def get_entity(entity_id: str) -> Dict[str, Any]:
    snap = pipeline.get_latest_or_seed()
    for ent in snap["entities"]:
        if ent["entity_id"] == entity_id:
            history = pipeline.storage.get_entity_history(entity_id, limit=90)
            result = dict(ent)
            if history:
                result["db_history"] = history
            return result
    raise HTTPException(status_code=404, detail=f"Entity '{entity_id}' not found")


@app.get("/api/snapshot")
def get_full_snapshot() -> Dict[str, Any]:
    """Return the complete snapshot payload compatible with the static frontend fallback."""
    snap = pipeline.get_latest_or_seed()
    if "repertoire_summary" not in snap:
        # Ensure snapshot includes repertoire summary
        snap = pipeline.run_sync(seed_only=(snap["mode"] == "seed_baseline"), export_json_path=None)
    return snap


@app.post("/api/sync")
def trigger_sync(
    seed_only: bool = Query(False),
    x_sync_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Trigger a manual ingestion run (protected by RADAR_SYNC_TOKEN if configured)."""
    if settings.sync_token and x_sync_token != settings.sync_token:
        raise HTTPException(status_code=401, detail="Invalid or missing X-Sync-Token header")
    snap = pipeline.run_sync(seed_only=seed_only, export_json_path=settings.snapshot_output_path)
    return {
        "status": "synced",
        "mode": snap["mode"],
        "synced_at": snap["synced_at"],
        "entity_count": len(snap["entities"]),
        "sources": snap["sources"],
    }
