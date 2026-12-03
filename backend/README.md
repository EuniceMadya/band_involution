# !NVOLUTION Anime Music & Meme Trend Radar Backend

Private analytics backend powering the unlisted `involution.band/radar.html` dashboard.

## What It Tracks

| Market | Sources | Primary Signals |
| :--- | :--- | :--- |
| **China** | **NetEase Cloud Music** (via private `api-enhanced` sidecar), **Bilibili** (Music `rid=3`, Anime `rid=1`, 鬼畜 Memes `rid=119`, Bangumi rank), **Bangumi (`api.bgm.tv`)**, **Moegirlpedia** (`recentchanges` meme edit bursts), **Apple Music CN** | ACG动画榜 / ACG音乐榜 / VOCALOID榜, CN viral memes (`梗`), CN↔JP title anchoring |
| **Overseas (Per-Region: `AU`, `US`, `JP`, `TW/HK`, `Global`)** | **YouTube Data API v3** (`regionCode=AU,US,JP,TW`), **AniList GraphQL** (`TRENDING_DESC` + `MediaTrend`), **Reddit** (`r/anime`, `r/animemes`, `r/goodanimemes`, `r/japanesemusic`), **Apple Music RSS** (`au/us/jp/tw`), **AnimeThemes** | Sydney/AU gig relevance, JP leading indicators, Western meme velocity, OP/ED mapping |

It also parses `../songs.html` directly so the dashboard highlights tracks already in `!NVOLUTION`'s repertoire and surfaces setlist gaps.

## Quick Start (Docker Compose — Backend + Private NetEase Sidecar)

```bash
cd backend
cp .env.example .env
# Add YOUTUBE_API_KEY (and optional REDDIT / BANGUMI credentials) in .env
docker compose up -d --build
```

Trigger a sync and check status:

```bash
curl http://localhost:8000/api/health
curl -X POST "http://localhost:8000/api/sync" -H "X-Sync-Token: change-me-to-a-random-string"
```

Then open `radar.html` locally (or on `https://involution.band/radar.html`) and paste your backend URL into the **Backend Endpoint** bar (e.g., `http://localhost:8000` or `https://api.involution.band`).

## Local Zero-Dependency Quick Run (No Docker / No FastAPI Required)

```bash
cd backend
# Generate / refresh static snapshot JSON into ../data/radar-snapshot.json
python3 -m radar_backend.cli sync

# Or generate offline seed baseline without network
python3 -m radar_backend.cli sync --seed-only

# Or start a lightweight dev API server on port 8000
python3 -m radar_backend.cli serve-dev
```

## Deploying to Google Cloud Run (Free Tier Scale-to-Zero)

Build from the repository root (`band_involution/`):

```bash
gcloud run deploy involution-radar-api \
  --source . \
  --region australia-southeast1 \
  --allow-unauthenticated
```

*(Point `Dockerfile` to `backend/Dockerfile`, set env vars from `.env.example`, and schedule a daily Cloud Scheduler `POST /api/sync` with `X-Sync-Token` — or rely on `.github/workflows/update-radar.yml` for $0 daily static JSON updates to GitHub Pages.)*
