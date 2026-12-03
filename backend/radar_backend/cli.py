"""CLI entry point for syncing data, exporting static JSON, or running a zero-dep dev server."""

from __future__ import annotations

import argparse
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .config import load_settings
from .pipeline import TrendRadarPipeline


def _run_stdlib_dev_server(pipeline: TrendRadarPipeline, host: str, port: int) -> None:
    """Zero-dependency HTTP API server for local testing when FastAPI isn't installed yet."""

    class Handler(BaseHTTPRequestHandler):
        def _send_json(self, code: int, payload: dict) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Sync-Token")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:  # noqa: N802
            self._send_json(200, {"ok": True})

        def do_GET(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            if parsed.path in ("/api/health", "/health"):
                snap = pipeline.get_latest_or_seed()
                self._send_json(
                    200,
                    {
                        "status": "ok",
                        "mode": snap["mode"],
                        "synced_at": snap["synced_at"],
                        "entity_count": len(snap["entities"]),
                        "sources": snap["sources"],
                    },
                )
            elif parsed.path in ("/api/snapshot", "/api/trends"):
                snap = pipeline.get_latest_or_seed()
                self._send_json(200, snap)
            else:
                self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            if parsed.path == "/api/sync":
                qs = parse_qs(parsed.query)
                seed_only = qs.get("seed_only", ["false"])[0].lower() == "true"
                snap = pipeline.run_sync(seed_only=seed_only)
                self._send_json(
                    200,
                    {
                        "status": "synced",
                        "mode": snap["mode"],
                        "synced_at": snap["synced_at"],
                        "entity_count": len(snap["entities"]),
                    },
                )
            else:
                self._send_json(404, {"error": "Not found"})

    server = HTTPServer((host, port), Handler)
    print(f"[radar-dev-api] Listening on http://{host}:{port} (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def main() -> None:
    parser = argparse.ArgumentParser(description="!NVOLUTION Anime Trend Radar CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_sync = sub.add_parser("sync", help="Run live ingestors and export data/radar-snapshot.json")
    p_sync.add_argument("--seed-only", action="store_true", help="Generate baseline seed snapshot without network")
    p_sync.add_argument("--out", type=Path, default=None, help="Custom snapshot JSON output path")

    p_serve = sub.add_parser("serve-dev", help="Run zero-dependency local dev API server")
    p_serve.add_argument("--host", default="127.0.0.1")
    p_serve.add_argument("--port", type=int, default=8000)

    args = parser.parse_args()
    settings = load_settings()
    pipeline = TrendRadarPipeline(settings=settings)

    if args.command == "sync":
        snap = pipeline.run_sync(seed_only=args.seed_only, export_json_path=args.out)
        print(
            f"[radar] Synced ({snap['mode']}) at {snap['synced_at']} | "
            f"entities={len(snap['entities'])} | repertoire_tracks={len(snap['repertoire_tracks'])}"
        )
        for src in snap["sources"]:
            print(f"  - {src['source_id']:18s} [{src['status']:8s}] items={src['items_fetched']:3d} | {src['message']}")
    elif args.command == "serve-dev":
        _run_stdlib_dev_server(pipeline, args.host, args.port)


if __name__ == "__main__":
    main()
