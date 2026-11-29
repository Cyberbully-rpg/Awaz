"""Tier 1 template matching and the dedicated "हाँ" verifier."""

from dataclasses import dataclass

import librosa
import numpy as np
from scipy.spatial.distance import cdist

from . import config, dsp

FRAMES_PER_SECOND = config.SAMPLE_RATE / dsp.HOP_LENGTH

def dtw_distance(template: np.ndarray, live: np.ndarray) -> float:
    """Path-normalised cosine DTW cost between two (26, T) feature arrays.

    When the live clip is at least as long as the template, subsequence DTW
    lets a leading "umm" be skipped.
    """
    cost = np.nan_to_num(cdist(template.T, live.T, metric="cosine"), nan=1.0)
    subseq = live.shape[1] >= template.shape[1]
    accumulated, path = librosa.sequence.dtw(C=cost, subseq=subseq)
    end_n, end_m = path[0]
    return float(accumulated[end_n, end_m] / len(path))


def length_ratio_ok(live_frames: int, templates: list[np.ndarray], low: float, high: float) -> bool:
    lengths = [t.shape[1] for t in templates]
    slack = config.LENGTH_SLACK_SECONDS * FRAMES_PER_SECOND
    return low * min(lengths) <= live_frames <= high * max(lengths) + slack


def take_spread(takes: list[np.ndarray]) -> float | None:
    """How different the speaker's own takes of one phrase are."""
    if len(takes) < 2:
        return None
    shorter, longer = sorted(takes[:2], key=lambda t: t.shape[1])
    return dtw_distance(shorter, longer)


def adaptive_threshold(takes, scale, offset, floor, ceiling) -> float:
    """Allow a little more variation than the speaker showed when enrolling."""
    spread = take_spread(takes)
    if spread is None:
        return ceiling
    return float(np.clip(spread * scale + offset, floor, ceiling))


@dataclass
class Candidate:
    phrase_id: str
    hindi: str
    hinglish: str
    distance: float
    length_ok: bool
    threshold: float
    context: str = ""
    # Distance minus the bonus for being in the current place; used for ranking only.
    score: float = 0.0


@dataclass
class MatchResult:
    candidates: list[Candidate]  # best first
    accepted: bool
    confidence: float


def match_phrases(live: np.ndarray, templates: list[dict], context: str | None = None) -> MatchResult:
    """Compare a live clip with every saved phrase. `context` favours the current place."""
    candidates = []
    for phrase in templates:
        if phrase["is_confirm"]:
            continue
        feats = phrase["features"]
        candidates.append(
            Candidate(
                phrase_id=phrase["id"],
                hindi=phrase["hindi"],
                hinglish=phrase["hinglish"],
                distance=min(dtw_distance(f, live) for f in feats),
                length_ok=length_ratio_ok(
                    live.shape[1], feats, config.MIN_LENGTH_RATIO, config.MAX_LENGTH_RATIO
                ),
                threshold=phrase.get("threshold")
                or adaptive_threshold(
                    feats, 2.0, 0.12, config.DIST_THRESHOLD_FLOOR, config.DIST_THRESHOLD
                ),
                context=phrase.get("context", ""),
            )
        )
    return decide(candidates, context)


def decide(candidates: list[Candidate], context: str | None = None) -> MatchResult:
    """Rank candidates and decide whether the best one is safe to offer.

    Phrases from the current place rank a little higher (config.CONTEXT_BONUS).
    The best phrase must still be within its own distance threshold, and must
    beat every other plausible phrase by the margin after that bonus. So an
    in-place phrase needs a smaller lead over phrases from other places, and an
    other-place phrase needs a larger lead over in-place ones.
    """
    if not candidates:
        return MatchResult([], False, 0.0)
    for c in candidates:
        c.score = c.distance - (config.CONTEXT_BONUS if context and c.context == context else 0.0)

    # Phrases with a plausible length rank ahead of those without.
    candidates.sort(key=lambda c: (not c.length_ok, c.score))
    best = candidates[0]
    rivals = [c.score for c in candidates[1:] if c.length_ok]
    margin_ok = not rivals or min(rivals) - best.score >= config.MARGIN_THRESHOLD
    accepted = best.length_ok and best.distance <= best.threshold and margin_ok
    # 1.0 at a perfect match, 0.5 exactly on the phrase's threshold.
    confidence = float(np.clip(1.0 - 0.5 * best.distance / best.threshold, 0.0, 1.0))
    return MatchResult(candidates, accepted, round(confidence, 3))


def confirm_threshold(takes: list[np.ndarray]) -> float:
    return adaptive_threshold(
        takes, 1.25, 0.05, config.CONFIRM_THRESHOLD_FLOOR, config.CONFIRM_THRESHOLD_CEILING
    )


def verify_confirm(live: np.ndarray, templates: list[dict]) -> dict:
    confirm = next((p for p in templates if p["is_confirm"]), None)
    if confirm is None:
        return {"confirmed": False, "confidence": 0.0, "distance": 2.0, "reason": "not_enrolled"}

    takes = confirm["features"]
    distance = min(dtw_distance(t, live) for t in takes)
    threshold = confirm_threshold(takes)

    if not length_ratio_ok(
        live.shape[1], takes, config.CONFIRM_MIN_LENGTH_RATIO, config.CONFIRM_MAX_LENGTH_RATIO
    ):
        reason = "length"
    elif distance > threshold:
        reason = "distance"
    else:
        # Reject audio that sounds more like one of the saved phrases.
        phrases = match_phrases(live, templates).candidates
        closer = any(c.length_ok and c.distance < distance for c in phrases)
        reason = "closer_to_phrase" if closer else None

    confidence = float(np.clip(1.0 - 0.5 * distance / threshold, 0.0, 1.0))
    return {
        "confirmed": reason is None,
        "confidence": round(confidence, 3),
        "distance": round(distance, 4),
        "reason": reason,
    }
