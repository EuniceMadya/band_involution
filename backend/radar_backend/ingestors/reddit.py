"""Reddit ingestor for overseas anime hype (r/anime, r/japanesemusic, r/Vocaloid) and memes (r/animemes).

4-tier fallback chain (no Reddit API app required):
  1. Official OAuth (`oauth.reddit.com`) when REDDIT_CLIENT_ID / SECRET are configured
  2. Public JSON (`www.reddit.com/r/.../top.json`)
  3. Public Atom RSS (`www.reddit.com/r/.../top/.rss`)
  4. PullPush community archive API (`api.pullpush.io/reddit/search/submission/`) —
     works from GitHub Actions cloud runner IPs where Reddit blocks unauthenticated `.json`/`.rss`.
"""

from __future__ import annotations

import time
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

from ..models import PlatformSignal
from .base import BaseIngestor

SUBREDDITS: List[Tuple[str, str]] = [
    ("anime", "music"),
    ("japanesemusic", "music"),
    ("Vocaloid", "music"),
    ("animemes", "meme"),
]

ATOM_NS = {"atom": "http://www.w3.org/2005/Atom"}
PULLPUSH_URL = "https://api.pullpush.io/reddit/search/submission/"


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


def parse_pullpush_submissions(posts: List[Dict[str, Any]], subreddit: str, domain: str) -> List[PlatformSignal]:
    """Parse PullPush submission JSON items into ranked PlatformSignals."""
    signals: List[PlatformSignal] = []
    for idx, post in enumerate(posts[:25]):
        title = (post.get("title") or "").strip()
        if not title:
            continue
        score = float(post.get("score") or 0)
        comments = float(post.get("num_comments") or 0)
        upvote_ratio = float(post.get("upvote_ratio") or 0.75)
        raw = max(float(25 - idx) * 40.0, (score + comments * 2.5) * upvote_ratio)
        permalink = post.get("permalink") or ""
        url = (
            f"https://www.reddit.com{permalink}"
            if permalink.startswith("/")
            else (post.get("full_link") or post.get("url") or "")
        )
        signals.append(
            PlatformSignal(
                source_id="reddit",
                market="OVERSEAS",
                region="US",
                domain=domain,
                entity_hint=title,
                raw_score=raw,
                url=url,
                extra={
                    "subreddit": subreddit,
                    "via": "pullpush",
                    "score": score,
                    "comments": comments,
                    "flair": post.get("link_flair_text") or "",
                },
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

    def _fetch_pullpush_fallback(self, sub: str, domain: str) -> List[PlatformSignal]:
        """Query PullPush mirror (no auth needed; resilient to GitHub Actions IP blocks)."""
        after_ts = int(time.time()) - 14 * 86400
        payload = self._get_json(
            PULLPUSH_URL,
            params={
                "subreddit": sub,
                "size": 25,
                "sort": "desc",
                "sort_type": "score",
                "after": after_ts,
            },
            headers={"Accept": "application/json"},
        )
        posts = payload.get("data") if isinstance(payload, dict) else []
        if not posts:
            # Retry without `after` window in case mirror indexing lags by a few days
            payload = self._get_json(
                PULLPUSH_URL,
                params={"subreddit": sub, "size": 25, "sort": "desc", "sort_type": "created_utc"},
                headers={"Accept": "application/json"},
            )
            posts = payload.get("data") if isinstance(payload, dict) else []
        return parse_pullpush_submissions(posts or [], sub, domain)

    def fetch_signals(self) -> List[PlatformSignal]:
        token = self._get_oauth_token()
        headers: Dict[str, str] = {"User-Agent": self.settings.reddit_user_agent}
        base = "https://oauth.reddit.com" if token else "https://www.reddit.com"
        if token:
            headers["Authorization"] = f"Bearer {token}"

        signals: List[PlatformSignal] = []
        last_err: Optional[Exception] = None

        for sub, domain in SUBREDDITS:
            url = f"{base}/r/{sub}/top.json" if not token else f"{base}/r/{sub}/top"
            try:
                data = self._get_json(url, params={"t": "week", "limit": 25}, headers=headers)
            except Exception as err1:
                last_err = err1
                # Tier 3: Public Atom RSS
                try:
                    rss_sigs = self._fetch_rss_fallback(sub, domain, headers)
                    if rss_sigs:
                        signals.extend(rss_sigs)
                        continue
                except Exception as err2:
                    last_err = err2

                # Tier 4: PullPush community mirror (GitHub Actions friendly)
                try:
                    pp_sigs = self._fetch_pullpush_fallback(sub, domain)
                    if pp_sigs:
                        signals.extend(pp_sigs)
                except Exception as err3:
                    last_err = err3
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
                            "via": "oauth" if token else "json",
                            "score": score,
                            "comments": comments,
                            "flair": post.get("link_flair_text") or "",
                        },
                    )
                )

        if not signals and last_err is not None:
            raise last_err
        return signals
