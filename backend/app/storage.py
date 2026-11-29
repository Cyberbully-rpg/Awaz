"""Disk persistence: JSON manifest plus per-take WAV and feature files."""

import json
import os
import re
import threading
import uuid

import numpy as np
import soundfile as sf

from . import config

_lock = threading.RLock()
_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,40}$")


def _manifest_path():
    return config.DATA_DIR / "manifest.json"


def _wav_path(phrase_id: str, take: int):
    return config.DATA_DIR / "wavs" / f"{phrase_id}_{take}.wav"


def _feature_path(phrase_id: str, take: int):
    return config.DATA_DIR / "features" / f"{phrase_id}_{take}.npy"


def _write_manifest(phrases: list[dict]) -> None:
    path = _manifest_path()
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps({"phrases": phrases}, ensure_ascii=False, indent=2), "utf-8")
    os.replace(tmp, path)


def init() -> None:
    with _lock:
        (config.DATA_DIR / "wavs").mkdir(parents=True, exist_ok=True)
        (config.DATA_DIR / "features").mkdir(parents=True, exist_ok=True)
        if not _manifest_path().exists():
            _write_manifest([dict(p, takes=[]) for p in config.DEFAULT_PHRASES])


def _read() -> list[dict]:
    init()
    return json.loads(_manifest_path().read_text("utf-8"))["phrases"]


def _public(phrase: dict) -> dict:
    return {
        "id": phrase["id"],
        "hindi": phrase["hindi"],
        "hinglish": phrase["hinglish"],
        "context": phrase["context"],
        "takes_count": len(phrase["takes"]),
        "is_confirm": phrase["id"] == config.CONFIRM_ID,
    }


def list_phrases() -> list[dict]:
    with _lock:
        return [_public(p) for p in _read()]


def get_phrase(phrase_id: str) -> dict | None:
    return next((p for p in list_phrases() if p["id"] == phrase_id), None)


def _clear_takes(phrase: dict) -> None:
    for take in (1, 2):
        _wav_path(phrase["id"], take).unlink(missing_ok=True)
        _feature_path(phrase["id"], take).unlink(missing_ok=True)
    phrase["takes"] = []


def upsert_phrase(phrase_id: str | None, hindi: str, hinglish: str, context: str) -> dict:
    """Create or update a phrase. Changing the Hindi text discards its takes."""
    with _lock:
        phrases = _read()
        if phrase_id:
            if not _ID_PATTERN.match(phrase_id):
                raise KeyError(phrase_id)
            phrase = next((p for p in phrases if p["id"] == phrase_id), None)
            if phrase is None:
                raise KeyError(phrase_id)
            if phrase["hindi"] != hindi:
                _clear_takes(phrase)
        else:
            phrase = {"id": f"c{uuid.uuid4().hex[:8]}", "takes": []}
            phrases.append(phrase)
        phrase.update(hindi=hindi, hinglish=hinglish, context=context)
        _write_manifest(phrases)
        return _public(phrase)


def save_take(phrase_id: str, take: int, audio: np.ndarray, features: np.ndarray) -> int:
    with _lock:
        phrases = _read()
        phrase = next((p for p in phrases if p["id"] == phrase_id), None)
        if phrase is None:
            raise KeyError(phrase_id)
        sf.write(_wav_path(phrase_id, take), audio, config.SAMPLE_RATE, subtype="PCM_16")
        np.save(_feature_path(phrase_id, take), features)
        phrase["takes"] = sorted(set(phrase["takes"]) | {take})
        _write_manifest(phrases)
        return len(phrase["takes"])


def reset_takes(phrase_id: str) -> None:
    with _lock:
        phrases = _read()
        phrase = next((p for p in phrases if p["id"] == phrase_id), None)
        if phrase is None:
            raise KeyError(phrase_id)
        _clear_takes(phrase)
        _write_manifest(phrases)


def templates() -> list[dict]:
    """Every phrase that has at least one take, with its features loaded."""
    with _lock:
        result = []
        for phrase in _read():
            feats = [
                np.load(_feature_path(phrase["id"], t))
                for t in phrase["takes"]
                if _feature_path(phrase["id"], t).exists()
            ]
            if feats:
                result.append(dict(_public(phrase), features=feats))
        return result


def reference_clips(context: str, limit: int = 3) -> list[tuple[str, bytes]]:
    """(transcript, wav) pairs used as speaker references for Tier 2.

    One take per phrase, preferring the current context and then the longest
    clips, because they carry the most information about the speaker's voice.
    """
    with _lock:
        candidates = []
        for phrase in _read():
            if phrase["id"] == config.CONFIRM_ID:
                continue
            paths = [_wav_path(phrase["id"], t) for t in phrase["takes"]]
            paths = [p for p in paths if p.exists()]
            if paths:
                best = max(paths, key=lambda p: p.stat().st_size)
                candidates.append((phrase["context"] == context, best.stat().st_size, phrase["hindi"], best))
        candidates.sort(key=lambda c: (c[0], c[1]), reverse=True)
        return [(hindi, path.read_bytes()) for _, _, hindi, path in candidates[:limit]]
