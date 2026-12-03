"""Reddit ingestor for overseas anime hype (r/anime, r/japanesemusic) and memes (r/animemes)."""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

from ..models import PlatformSignal
from .base import BaseIngestor

SUBREDDITS: List[Tuple[str, str]] = [
    ("anime", "music"),
    ("japanesemusic", "music"),
    ("animemes", "meme"),
    ("goodanimemes", "meme"),
]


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
