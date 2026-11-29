"""FastAPI routes for Project Awaz."""

import logging
from contextlib import asynccontextmanager

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from . import cleanup, config, demo, dsp, gemini_fallback, matcher, storage

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("awaz")

NO_KEY_NOTICE = (
    "API key not set: open-speech AI for new sentences is off. "
    "Add GEMINI_API_KEY to .env to enable it."
)


def warmup() -> None:
    """Compile numba code paths before the first real request."""
    rng = np.random.default_rng(0)
    t = np.arange(config.SAMPLE_RATE // 2) / config.SAMPLE_RATE
    wave = (0.3 * np.sin(2 * np.pi * 220 * t) + 0.01 * rng.standard_normal(len(t))).astype(np.float32)
    features = dsp.extract_features(dsp.preprocess(dsp.to_wav_bytes(wave)))
    matcher.dtw_distance(features, features)  # subsequence path
    matcher.dtw_distance(features, features[:, :-5])  # standard path


@asynccontextmanager
async def lifespan(_: FastAPI):
    storage.init()
    warmup()
    demo.templates()  # compute the sample voice features once
    log.info("Awaz backend ready (Gemini key configured: %s)", bool(config.gemini_api_key()))
    yield


app = FastAPI(title="Project Awaz", lifespan=lifespan)


def _read_audio(upload: UploadFile, min_speech: float = config.MIN_SPEECH_SECONDS) -> np.ndarray:
    data = upload.file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Recording too large")
    try:
        return dsp.preprocess(data, min_speech)
    except dsp.AudioError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/api/health")
def health():
    phrases = storage.list_phrases()
    enrolled = sum(
        1 for p in phrases if not p["is_confirm"] and p["takes_count"] >= config.TAKES_REQUIRED
    )
    confirm = any(p["is_confirm"] and p["takes_count"] >= config.TAKES_REQUIRED for p in phrases)
    return {
        "status": "ok",
        "api_key_configured": bool(config.gemini_api_key()),
        "enrolled_phrases": enrolled,
        "confirm_enrolled": confirm,
        "ready": confirm and enrolled >= config.MIN_PHRASES_TO_UNLOCK,
    }


@app.get("/api/phrases")
def get_phrases():
    return {"phrases": storage.list_phrases()}


class PhraseIn(BaseModel):
    id: str | None = None
    hindi: str = Field(min_length=1, max_length=200)
    hinglish: str = Field(default="", max_length=200)
    context: str = "hospital"


@app.post("/api/phrases")
def save_phrase(body: PhraseIn):
    hindi = body.hindi.strip()
    if not hindi:
        raise HTTPException(400, "Hindi text is required")
    if body.context not in config.CONTEXTS:
        raise HTTPException(400, "Unknown context")
    if body.id == config.CONFIRM_ID:
        raise HTTPException(400, "The confirm slot cannot be edited")
    try:
        return storage.upsert_phrase(body.id, hindi, body.hinglish.strip(), body.context)
    except KeyError as exc:
        raise HTTPException(404, "Unknown phrase") from exc


@app.post("/api/enroll")
def enroll(
    phrase_id: str = Form(...),
    take_index: int = Form(...),
    audio: UploadFile = File(...),
):
    if take_index not in (1, 2):
        raise HTTPException(400, "take_index must be 1 or 2")
    if storage.get_phrase(phrase_id) is None:
        raise HTTPException(404, "Unknown phrase")
    is_confirm = phrase_id == config.CONFIRM_ID
    y = _read_audio(
        audio, config.MIN_CONFIRM_SPEECH_SECONDS if is_confirm else config.MIN_SPEECH_SECONDS
    )
    count = storage.save_take(phrase_id, take_index, y, dsp.extract_features(y))
    return {
        "ok": True,
        "phrase_id": phrase_id,
        "takes_count": count,
        "duration_ms": round(len(y) * 1000 / config.SAMPLE_RATE),
    }


@app.delete("/api/phrases/{phrase_id}/takes")
def delete_takes(phrase_id: str):
    try:
        storage.reset_takes(phrase_id)
    except KeyError as exc:
        raise HTTPException(404, "Unknown phrase") from exc
    return {"ok": True, "phrase_id": phrase_id, "takes_count": 0}


@app.post("/api/learn")
def learn(
    audio: UploadFile = File(...),
    context: str = Form("hospital"),
    phrase_id: str = Form(""),
    hindi: str = Form(""),
    hinglish: str = Form(""),
):
    """Keep the recording of a sentence the user just confirmed.

    With `phrase_id` it improves that saved phrase. Otherwise `hindi` is a new
    sentence (from live captions or AI) and is saved, so it matches offline next time.
    """
    if context not in config.CONTEXTS:
        raise HTTPException(400, "Unknown context")
    phrase_id, hindi = phrase_id.strip(), hindi.strip()[:200]
    if not phrase_id and not hindi:
        raise HTTPException(400, "Send phrase_id or hindi")
    y = _read_audio(audio)
    try:
        return storage.learn(phrase_id or None, hindi, hinglish.strip()[:200], context, y, dsp.extract_features(y))
    except storage.PhrasebookFull as exc:
        raise HTTPException(409, f"My voice is full ({config.MAX_PHRASES} phrases). Remove some to learn new ones.") from exc
    except KeyError as exc:
        raise HTTPException(404, "Unknown phrase") from exc


@app.delete("/api/phrases/{phrase_id}/takes/{take}")
def delete_take(phrase_id: str, take: int):
    try:
        return {"ok": True, "phrase_id": phrase_id, "takes_count": storage.delete_take(phrase_id, take)}
    except KeyError as exc:
        raise HTTPException(404, "Unknown recording") from exc


@app.delete("/api/phrases/{phrase_id}")
def delete_phrase(phrase_id: str):
    if not storage.is_custom(phrase_id):
        raise HTTPException(400, "Built-in phrases can be reset but not removed")
    try:
        storage.delete_phrase(phrase_id)
    except KeyError as exc:
        raise HTTPException(404, "Unknown phrase") from exc
    return {"ok": True, "phrase_id": phrase_id}


def _flag(value: str) -> bool:
    return value.strip().lower() == "true"


def _templates(use_demo: bool) -> list[dict]:
    return list(demo.templates()) if use_demo else storage.templates()


@app.get("/api/demo/samples")
def demo_samples():
    return {"samples": demo.samples()}


@app.get("/api/demo/audio/{sample_id}")
def demo_audio(sample_id: str):
    path = demo.sample_path(sample_id)
    if path is None:
        raise HTTPException(404, "Unknown sample")
    return FileResponse(path, media_type="audio/wav")


class TranscriptIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


@app.post("/api/transcript")
def transcript(body: TranscriptIn):
    """Zero-key fallback for new sentences: tidy up what live captions heard."""
    return cleanup.clean(body.text)


def _response(tier, candidates=(), *, confidence=0.0, matched=None, notice=None):
    """candidates: dicts of phrase_id, hindi, hinglish; the first is primary."""
    candidates = list(candidates)
    primary = candidates[0] if candidates else {"hindi": "", "hinglish": ""}
    return {
        "tier": tier,
        "primary_hindi": primary["hindi"],
        "hinglish": primary["hinglish"],
        "alternatives": [c["hindi"] for c in candidates[1:]],
        "candidates": candidates,
        "confidence": confidence,
        "matched_phrase_id": matched,
        "notice": notice,
    }


@app.post("/api/interpret")
def interpret(
    audio: UploadFile = File(...),
    context: str = Form("hospital"),
    force_ai: str = Form("false"),
    use_demo: str = Form("false", alias="demo"),
):
    if context not in config.CONTEXTS:
        raise HTTPException(400, "Unknown context")
    y = _read_audio(audio)
    sample_voice = _flag(use_demo)
    result = matcher.match_phrases(dsp.extract_features(y), _templates(sample_voice), context)
    local = [
        {"phrase_id": c.phrase_id, "hindi": c.hindi, "hinglish": c.hinglish}
        for c in result.candidates[:3]
    ]
    forced = _flag(force_ai)

    if result.accepted and not forced:
        # Top match plus the runner-up.
        return _response(
            "local", local[:2], confidence=result.confidence, matched=local[0]["phrase_id"]
        )

    guess_note = " These are the closest saved phrases and may be wrong." if local else ""
    if not config.gemini_api_key():
        return _response(
            "no_key", local, confidence=result.confidence, notice=NO_KEY_NOTICE + guess_note
        )

    try:
        references = demo.reference_clips() if sample_voice else storage.reference_clips(context)
        decoded = gemini_fallback.decode(dsp.to_wav_bytes(y), context, references)
    except Exception as exc:  # never let an SDK or network error become a 500
        log.warning("Gemini request failed: %s: %s", type(exc).__name__, exc)
        return _response(
            "ai_error",
            local,
            confidence=result.confidence,
            notice="The AI service could not be reached." + guess_note,
        )

    if not decoded.primary_hindi:
        return _response(
            "ai_error",
            local,
            confidence=result.confidence,
            notice="The AI could not understand that. Please try again." + guess_note,
        )
    candidates = [{"phrase_id": None, "hindi": decoded.primary_hindi, "hinglish": decoded.hinglish}]
    candidates += [{"phrase_id": None, "hindi": a, "hinglish": ""} for a in decoded.alternatives]
    return _response("ai", candidates, confidence=decoded.confidence)


@app.post("/api/confirm")
def confirm(audio: UploadFile = File(...), use_demo: str = Form("false", alias="demo")):
    y = _read_audio(audio, config.MIN_CONFIRM_SPEECH_SECONDS)
    return matcher.verify_confirm(dsp.extract_features(y), _templates(_flag(use_demo)))
