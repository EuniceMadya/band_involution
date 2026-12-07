"""FastAPI server for the simplified !NVOLUTION Trend Radar API."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .config import load_settings
from .pipeline import REGIONS_META, TrendRadarPipeline
from .related import fetch_live_related_songs
from .repertoire import parse_repertoire

settings = load_settings()
pipeline = TrendRadarPipeline(settings=settings)

app = FastAPI(
    title="!NVOLUTION Trend Radar API",
    version="2.0.0",
    description="Clean songs/anime/games 4-window leaderboards and 4-dimension evaluation Matrix backend.",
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
        "version": snap.get("version", "2.0"),
        "mode": snap["mode"],
        "synced_at": snap["synced_at"],
        "entity_count": len(snap["entities"]),
        "sources": snap["sources"],
    }


@app.get("/api/regions")
def list_regions() -> Dict[str, Any]:
    return {"regions": REGIONS_META}


@app.get("/api/trends")
def get_trends(
    item_type: str = Query("song", pattern="^(song|anime|game)$"),
    sub_category: str = Query("all", pattern="^(all|anime|jrock|game|vocaloid|crossover)$"),
    region: str = Query("ALL", pattern="^(ALL|CN|AU|JP|TWHK|US)$"),
    window: str = Query("7d", pattern="^(7d|3m|6m|classic)$"),
    q: Optional[str] = Query(None, max_length=80),
) -> Dict[str, Any]:
    """Return ranked leaderboard items for the chosen list window, category, and region."""
    snap = pipeline.get_latest_or_seed()
    items: List[Dict[str, Any]] = []

    for ent in snap["entities"]:
        if ent.get("item_type") != item_type:
            continue
        if item_type == "song" and sub_category != "all" and ent.get("sub_category") != sub_category:
            continue
        if q:
            needle = q.lower()
            hay = " ".join(
                [
                    ent.get("canonical_title", ""),
                    ent.get("title_cn", ""),
                    ent.get("title_jp", ""),
                    ent.get("tie_in_title", ""),
                    ent.get("tie_in_title_cn", ""),
                    ent.get("artist", ""),
                ]
            ).lower()
            if needle not in hay:
                continue

        score = float(((ent.get("region_scores") or {}).get(region) or {}).get(window, 0.0))
        enriched = dict(ent)
        enriched["active_score"] = score
        items.append(enriched)

    items.sort(key=lambda e: e["active_score"], reverse=True)
    return {
        "synced_at": snap["synced_at"],
        "mode": snap["mode"],
        "query": {"item_type": item_type, "sub_category": sub_category, "region": region, "window": window},
        "regions": REGIONS_META,
        "count": len(items),
        "entities": items,
    }


@app.get("/api/related")
def get_related_songs(
    q: str = Query(..., min_length=1, max_length=80),
    region: str = Query("ALL", pattern="^(ALL|CN|AU|JP|TWHK|US)$"),
    window: str = Query("7d", pattern="^(7d|3m|6m|classic)$"),
) -> Dict[str, Any]:
    """Real-time Related Song Finder: discover & rank songs related to user input with the same 4D Matrix."""
    snap = pipeline.get_latest_or_seed()
    repertoire = parse_repertoire(settings.songs_html_path)
    return fetch_live_related_songs(
        query=q,
        existing_entities=snap["entities"],
        repertoire=repertoire,
        region=region,
        window=window,
    )


@app.get("/api/snapshot")
def get_full_snapshot() -> Dict[str, Any]:
    return pipeline.get_latest_or_seed()


@app.post("/api/sync")
def trigger_sync(
    seed_only: bool = Query(False),
    x_sync_token: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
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
