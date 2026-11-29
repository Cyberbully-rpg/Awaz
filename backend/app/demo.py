"""Bundled computer-generated sample voice.

It lets the whole loop be shown without a microphone or any recordings. Its
templates live only in memory, so it never reads or changes the user's profile.
"""

import json
from functools import lru_cache
from pathlib import Path

from . import config, dsp

AUDIO_DIR = Path(__file__).parent / "demo_audio"


@lru_cache
def _manifest() -> dict:
    return json.loads((AUDIO_DIR / "demo.json").read_text("utf-8"))


@lru_cache
def templates() -> tuple[dict, ...]:
    """Same shape as storage.templates()."""
    result = []
    for phrase in _manifest()["phrases"]:
        is_confirm = phrase["id"] == config.CONFIRM_ID
        min_speech = config.MIN_CONFIRM_SPEECH_SECONDS if is_confirm else config.MIN_SPEECH_SECONDS
        features = [
            dsp.extract_features(dsp.preprocess((AUDIO_DIR / name).read_bytes(), min_speech))
            for name in phrase["takes"]
        ]
        result.append(
            {
                "id": phrase["id"],
                "hindi": phrase["hindi"],
                "hinglish": phrase["hinglish"],
                "context": phrase["context"],
                "is_confirm": is_confirm,
                "features": features,
            }
        )
    return tuple(result)


def reference_clips(limit: int = 3) -> list[tuple[str, bytes]]:
    phrases = [p for p in _manifest()["phrases"] if p["id"] != config.CONFIRM_ID]
    return [(p["hindi"], (AUDIO_DIR / p["takes"][0]).read_bytes()) for p in phrases[:limit]]


def samples() -> list[dict]:
    """Clips the browser can play and send back, with the text each one says."""
    return [{k: s[k] for k in ("id", "label", "script")} for s in _manifest()["samples"]]


def sample_path(sample_id: str) -> Path | None:
    sample = next((s for s in _manifest()["samples"] if s["id"] == sample_id), None)
    return AUDIO_DIR / sample["file"] if sample else None
