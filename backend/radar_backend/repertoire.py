"""Parse !NVOLUTION's actual repertoire directly from songs.html."""

from __future__ import annotations

import html
import re
from pathlib import Path
from typing import List, Optional, Tuple

from .models import RepertoireTrack

_ROW_RE = re.compile(
    r'<div\s+class="song-log-row"\s+data-category="(?P<cat>[^"]+)"[^>]*>(?P<body>.*?)</div>\s*(?=<!--|<div\s+class="song-log-row"|</div>)',
    re.S,
)
_TITLE_RE = re.compile(r'<div\s+class="song-title"[^>]*>(?P<inner>.*?)</div>', re.S)
_ORIGIN_RE = re.compile(r'<div\s+class="song-origin"[^>]*>(?P<inner>.*?)</div>', re.S)
_ARTIST_RE = re.compile(r'<div\s+class="song-artist"[^>]*>(?P<inner>.*?)</div>', re.S)
_ALT_SPAN_RE = re.compile(r"<span[^>]*>\s*\((?P<alt>[^)]+)\)\s*</span>", re.S)
_TAG_STRIP_RE = re.compile(r"<[^>]+>")


def _clean_text(raw: str) -> str:
    text = _TAG_STRIP_RE.sub("", raw)
    return " ".join(html.unescape(text).split()).strip()


def parse_repertoire(songs_html_path: Path) -> List[RepertoireTrack]:
    """Extract all compiled tracks from band_involution/songs.html."""
    if not songs_html_path.exists():
        return []

    content = songs_html_path.read_text(encoding="utf-8")
    tracks: List[RepertoireTrack] = []

    # Split per row start for rock-solid extraction even with nested divs
    parts = re.split(r'(?=<div\s+class="song-log-row"\s+data-category=")', content)
    for chunk in parts[1:]:
        cat_match = re.search(r'data-category="([^"]+)"', chunk)
        title_match = _TITLE_RE.search(chunk)
        origin_match = _ORIGIN_RE.search(chunk)
        artist_match = _ARTIST_RE.search(chunk)
        if not (cat_match and title_match):
            continue

        title_raw = title_match.group("inner")
        alt_match = _ALT_SPAN_RE.search(title_raw)
        jp_alt = _clean_text(alt_match.group("alt")) if alt_match else ""
        title_without_alt = _ALT_SPAN_RE.sub("", title_raw)
        title_clean = _clean_text(title_without_alt)
        origin_clean = _clean_text(origin_match.group("inner")) if origin_match else ""
        artist_clean = _clean_text(artist_match.group("inner")) if artist_match else ""

        if title_clean:
            tracks.append(
                RepertoireTrack(
                    title=title_clean,
                    jp_or_alt=jp_alt,
                    origin=origin_clean,
                    artist=artist_clean,
                    category=cat_match.group(1).strip(),
                )
            )
    return tracks


def _norm(s: str) -> str:
    return re.sub(r"[\s\-_!?:;.,'\"()（）【】・…~～]+", "", s.lower())


def match_repertoire(
    candidate_titles: List[str],
    repertoire: List[RepertoireTrack],
) -> Tuple[bool, Optional[str]]:
    """Return (True, matched_track_label) if any candidate song title matches a !NVOLUTION song."""
    # Split slash-separated dual titles (e.g. "Alter Ego / Ave Mujica") into individual song names
    expanded: List[str] = []
    for raw in candidate_titles:
        if not raw:
            continue
        for part in re.split(r"[/|]", raw):
            # Strip parenthetical anime subtitles like "COLORS (反叛的鲁路修)"
            base = re.sub(r"\([^)]*\)|（[^）]*）", "", part).strip()
            for variant in (part.strip(), base):
                nv = _norm(variant)
                if len(nv) >= 2:
                    expanded.append(nv)

    if not expanded or not repertoire:
        return False, None

    for track in repertoire:
        t_norm = _norm(track.title)
        alt_norm = _norm(track.jp_or_alt)
        for cand in expanded:
            if t_norm and cand == t_norm:
                return True, f"{track.title} ({track.artist})"
            if alt_norm and len(alt_norm) >= 2 and cand == alt_norm:
                return True, f"{track.title} ({track.artist})"
            # Allow safe prefix containment only for long titles (>= 10 normalized chars)
            if (
                t_norm
                and len(t_norm) >= 10
                and len(cand) >= 10
                and (cand.startswith(t_norm) or t_norm.startswith(cand))
            ):
                return True, f"{track.title} ({track.artist})"
    return False, None
