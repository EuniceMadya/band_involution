"""Reddit ingestor for overseas anime hype (r/anime, r/japanesemusic) and memes (r/animemes).

Supports OAuth (when configured), public JSON, and an unauthenticated Atom `.rss` fallback
so Reddit data still works without creating a Reddit API app.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Dict, List, Optional, Tuple

from ..models import PlatformSignal
from .base import BaseIngestor

SUBREDDITS: List[Tuple[str, str]] = [
    ("anime", "music"),
    ("japanesemusic", "music"),
    ("animemes", "meme"),
    ("goodanimemes", "meme"),
]

ATOM_NS = {"atom": "http://www.w3.org/2005/Atom"}


def parse_reddit_atom_rss(xml_text: str, subreddit: str, domain: str) -> List[PlatformSignal]:
    """Parse Reddit's public Atom `.rss` feed into ranked PlatformSignals."""
    root = ET.fromstring(xml_text)
    entries = root.findall("atom:entry", ATOM_NS)
    total = max(1, len(entries))
    signals: List[PlatformSignal] = []

    for idx, entry in enumerate(entries[:25]):
        title_el = entry.find("atom:title", ATOM_NS)
        link_el = entry.find("atom:link", ATOM_NS)
        title = (title_el.text or "").strip() if title_el is not None else ""
        if not title:
            continue
        href = link_el.attrib.get("href", "") if link_el is not None else ""
        # Rank-weighted proxy score (since Atom RSS omits upvote counts)
        rank_score = float(total - idx) * 150.0
        signals.append(
            PlatformSignal(
                source_id="reddit",
                market="OVERSEAS",
                region="US",
                domain=domain,
                entity_hint=title,
                raw_score=rank_score,
                url=href,
                extra={"subreddit": subreddit, "via": "rss", "rank": idx + 1},
            )
        )
    return signals


class RedditIngestor(BaseIngestor):
    source_id = "reddit"

    def _get_oauth_token(self) -> Optional[str]:
        if not (self.settings.reddit_client_id and self.settings.reddit_client_secret):
            return None
        resp = self.session.post(
            "https://www.reddit.com/api/v1/access_token",
            auth=(self.settings.reddit_client_id, self.settings.reddit_client_secret),
            data={"grant_type": "client_credentials"},
            headers={"User-Agent": self.settings.reddit_user_agent},
            timeout=self.settings.request_timeout_sec,
        )
        resp.raise_for_status()
        return resp.json().get("access_token")

    def _fetch_rss_fallback(self, sub: str, domain: str, headers: Dict[str, str]) -> List[PlatformSignal]:
        url = f"https://www.reddit.com/r/{sub}/top/.rss"
        resp = self.session.get(
            url,
            params={"t": "week", "limit": 25},
            headers={**headers, "Accept": "application/atom+xml,application/xml"},
            timeout=self.settings.request_timeout_sec,
        )
        resp.raise_for_status()
        return parse_reddit_atom_rss(resp.text, sub, domain)

    def fetch_signals(self) -> List[PlatformSignal]:
        token = self._get_oauth_token()
        headers: Dict[str, str] = {"User-Agent": self.settings.reddit_user_agent}
        base = "https://oauth.reddit.com" if token else "https://www.reddit.com"
        if token:
            headers["Authorization"] = f"Bearer {token}"

        signals: List[PlatformSignal] = []
        for sub, domain in SUBREDDITS:
            url = f"{base}/r/{sub}/top.json" if not token else f"{base}/r/{sub}/top"
            try:
                data = self._get_json(url, params={"t": "week", "limit": 25}, headers=headers)
            except Exception:
                # Fall back to Reddit's public Atom RSS feed (no API app/keys needed)
                try:
                    signals.extend(self._fetch_rss_fallback(sub, domain, headers))
                except Exception:
                    pass
                continue

            for child in data.get("data", {}).get("children", []):
                post = child.get("data") or {}
                title = (post.get("title") or "").strip()
                if not title:
                    continue
                score = float(post.get("score") or 0)
                comments = float(post.get("num_comments") or 0)
                upvote_ratio = float(post.get("upvote_ratio") or 0.5)
                raw = (score + comments * 2.5) * upvote_ratio
                permalink = post.get("permalink") or ""
                signals.append(
                    PlatformSignal(
                        source_id=self.source_id,
                        market="OVERSEAS",
                        region="US",  # English-Global / Western core
                        domain=domain,
                        entity_hint=title,
                        raw_score=raw,
                        url=f"https://www.reddit.com{permalink}" if permalink else "",
                        extra={
                            "subreddit": sub,
                            "score": score,
                            "comments": comments,
                            "flair": post.get("link_flair_text") or "",
                        },
                    )
                )
        return signals
