"""End-to-end API smoke test with synthetic audio. No microphone or API key needed.

Run from backend/:  python -m tests.smoke_test
Inside Docker:      docker compose exec backend python -m tests.smoke_test

Each fake "phrase" is a sequence of harmonic tones with its own pitch pattern,
which is enough to exercise enrollment, matching, routing and confirmation.
"""

import io
import os
import tempfile
import time

os.environ["AWAZ_DATA_DIR"] = tempfile.mkdtemp(prefix="awaz-test-")
os.environ["GEMINI_API_KEY"] = ""

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

SR = 16000
PATTERNS = {
    "confirm": [300, 380],
    "p1": [220, 330, 260, 400],
    "p2": [440, 300, 520, 280],
    "p3": [180, 240, 180, 360],
    "p8": [600, 450, 350],
}


def tone(freq: float, seconds: float, rng) -> np.ndarray:
    t = np.arange(int(seconds * SR)) / SR
    wave = sum(np.sin(2 * np.pi * freq * k * t) / k for k in (1, 2, 3))
    envelope = np.minimum(1, np.minimum(t, t[::-1]) / 0.02)
    return wave * envelope * (0.8 + 0.4 * rng.random())


def utterance(freqs, seed, *, rate=1.0, lead_pause=0.0, filler=False, volume=0.3) -> bytes:
    rng = np.random.default_rng(seed)
    parts = [np.zeros(int(0.25 * SR))]
    if filler:
        parts += [0.4 * tone(150, 0.35, rng), np.zeros(int(0.1 * SR))]
    parts.append(np.zeros(int(lead_pause * SR)))
    for f in freqs:
        jitter = 1 + 0.02 * rng.standard_normal()
        parts += [tone(f * jitter, 0.16 / rate, rng), np.zeros(int(0.04 * SR))]
    parts.append(np.zeros(int(0.25 * SR)))
    y = np.concatenate(parts) * volume + 0.002 * rng.standard_normal(sum(map(len, parts)))
    buffer = io.BytesIO()
    sf.write(buffer, y.astype(np.float32), SR, format="WAV", subtype="PCM_16")
    return buffer.getvalue()


def files(wav: bytes):
    return {"audio": ("clip.wav", wav, "audio/wav")}


def check(condition, message):
    print(("PASS " if condition else "FAIL ") + message)
    if not condition:
        raise SystemExit(1)


def main():
    with TestClient(app) as client:
        health = client.get("/api/health").json()
        check(health["status"] == "ok" and health["api_key_configured"] is False, "health, no key")
        check(health["ready"] is False, "not ready before enrollment")

        for pid, freqs in PATTERNS.items():
            for take in (1, 2):
                r = client.post(
                    "/api/enroll",
                    data={"phrase_id": pid, "take_index": str(take)},
                    files=files(utterance(freqs, seed=take, rate=1.0 + 0.08 * (take - 1))),
                )
                check(r.status_code == 200, f"enroll {pid} take {take}")
        check(client.get("/api/health").json()["ready"] is True, "ready after 3 phrases + हाँ")

        timings = []
        for pid in ("p1", "p2", "p3", "p8"):
            wav = utterance(PATTERNS[pid], seed=9, rate=0.92, filler=True, volume=0.12)
            start = time.perf_counter()
            r = client.post("/api/interpret", data={"context": "hospital"}, files=files(wav))
            timings.append((time.perf_counter() - start) * 1000)
            body = r.json()
            check(
                r.status_code == 200 and body["tier"] == "local" and body["matched_phrase_id"] == pid,
                f"Tier 1 match {pid} with leading filler and low volume ({timings[-1]:.0f} ms)",
            )
            check(len(body["alternatives"]) == 1, f"{pid} includes runner-up")

        unknown = utterance([800, 120, 900, 140, 700, 160, 850, 130], seed=4)
        body = client.post("/api/interpret", data={"context": "shop"}, files=files(unknown)).json()
        check(body["tier"] == "no_key" and body["notice"], "unknown sentence -> no_key with notice")

        long_wav = utterance(PATTERNS["p8"] + [800, 120, 900, 140, 700, 160], seed=5)
        body = client.post("/api/interpret", files=files(long_wav)).json()
        check(body["tier"] != "local", "long sentence containing a phrase is not matched locally")

        forced = client.post(
            "/api/interpret", data={"force_ai": "true"}, files=files(utterance(PATTERNS["p1"], 7))
        ).json()
        check(forced["tier"] == "no_key", "force_ai without key -> no_key")

        yes = client.post("/api/confirm", files=files(utterance(PATTERNS["confirm"], 11))).json()
        check(yes["confirmed"] is True, f"हाँ confirmed (distance {yes['distance']})")
        for label, freqs in (("phrase p2", PATTERNS["p2"]), ("other word", [700, 200])):
            no = client.post("/api/confirm", files=files(utterance(freqs, 12))).json()
            check(no["confirmed"] is False, f"{label} rejected as हाँ ({no['reason']})")

        silence = io.BytesIO()
        sf.write(silence, np.zeros(SR, dtype=np.float32), SR, format="WAV")
        r = client.post("/api/interpret", files=files(silence.getvalue()))
        check(r.status_code == 400, "silence -> 400")
        r = client.post("/api/confirm", files=files(utterance(PATTERNS["confirm"], 1)[:4000]))
        check(r.status_code == 400, "too short -> 400")
        r = client.post("/api/interpret", files=files(b"not a wav file"))
        check(r.status_code == 400, "garbage upload -> 400")

        new = client.post("/api/phrases", json={"hindi": "मुझे चाय चाहिए", "context": "home"}).json()
        check(new["takes_count"] == 0 and new["id"].startswith("c"), "create custom phrase")
        check(client.delete("/api/phrases/p1/takes").status_code == 200, "reset takes")
        check(client.get("/api/health").json()["enrolled_phrases"] == 3, "health counts updated")

        check_sample_voice(client)
        check_context_ranking()
        check_learning(client)

        print(f"All checks passed. Slowest Tier 1 request: {max(timings):.0f} ms")


def check_context_ranking():
    """The current place breaks near-ties, but a clearly closer phrase still wins."""
    from app import config, matcher

    def cands(*rows):
        return [
            matcher.Candidate(pid, pid, pid, distance=d, length_ok=True, threshold=0.42, context=ctx)
            for pid, d, ctx in rows
        ]

    tie = (("shop1", 0.200, "shop"), ("hosp1", 0.215, "hospital"))
    picked = matcher.decide(cands(*tie), "hospital")
    check(picked.candidates[0].phrase_id == "hosp1" and not picked.accepted, "near tie: current place shown first, still not auto-matched")
    lead = (("hosp1", 0.200, "hospital"), ("shop1", 0.215, "shop"))
    check(not matcher.decide(cands(*lead)).accepted, "small lead with no place: too close to accept")
    picked = matcher.decide(cands(*lead), "hospital")
    check(picked.accepted and picked.candidates[0].phrase_id == "hosp1", "same small lead inside the current place: accepted")
    clear = (("shop1", 0.10, "shop"), ("hosp1", 0.25, "hospital"))
    picked = matcher.decide(cands(*clear), "hospital")
    check(picked.accepted and picked.candidates[0].phrase_id == "shop1", "clearly closer phrase from another place wins")
    picked = matcher.decide(cands(("hosp1", 0.50, "hospital")), "hospital")
    check(not picked.accepted, "place bonus never lifts a phrase over its threshold")
    check(config.CONTEXT_BONUS < config.MARGIN_THRESHOLD, "place bonus is smaller than the margin")


def check_learning(client):
    """Confirmed sentences are kept, so the phrasebook grows with use."""
    from app import config

    new_wav = utterance([820, 140, 760, 300, 650], seed=21)
    body = client.post("/api/interpret", data={"context": "shop"}, files=files(new_wav)).json()
    check(body["tier"] == "no_key", "unsaved sentence is not matched before learning")

    learned = client.post(
        "/api/learn", data={"context": "shop", "hindi": "मुझे गरम चाय चाहिए।", "hinglish": "Mujhe garam chai chahiye"},
        files=files(new_wav),
    ).json()
    check(learned.get("created") is True and learned["take"] == 1, "new confirmed sentence saved as a phrase")
    new_id = learned["phrase_id"]
    body = client.post("/api/interpret", data={"context": "shop"}, files=files(utterance([820, 140, 760, 300, 650], seed=22))).json()
    check(body["tier"] == "local" and body["matched_phrase_id"] == new_id, "learned sentence now matches offline")

    again = client.post(
        "/api/learn", data={"context": "shop", "hindi": "मुझे गरम चाय चाहिए"}, files=files(new_wav)
    ).json()
    check(again["phrase_id"] == new_id and not again["created"] and again["take"] == 2, "same words reuse the phrase")

    clip = utterance(PATTERNS["p2"], seed=30)
    takes = [client.post("/api/learn", data={"phrase_id": "p2"}, files=files(clip)).json() for _ in range(3)]
    check([t["take"] for t in takes] == [3, 4, 5], "confirmed saved phrase gains recordings")
    check(takes[-1]["takes_count"] == config.MAX_TAKES and takes[-1]["replaced"] == 3, "oldest learned recording replaced at the limit")
    check(client.delete("/api/phrases/p2/takes/5").json()["takes_count"] == config.MAX_TAKES - 1, "undo removes a learned recording")
    check(client.post("/api/learn", data={"phrase_id": "confirm"}, files=files(clip)).status_code == 404, "the Haan slot is never learned into")
    check(client.post("/api/learn", files=files(clip)).status_code == 400, "learn needs a phrase or text")

    check(client.delete(f"/api/phrases/{new_id}").status_code == 200, "learned phrase can be removed")
    check(all(p["id"] != new_id for p in client.get("/api/phrases").json()["phrases"]), "removed phrase is gone")
    check(client.delete("/api/phrases/p2").status_code == 400, "built-in phrase cannot be removed")
    client.delete("/api/phrases/p2/takes")
    check(next(p for p in client.get("/api/phrases").json()["phrases"] if p["id"] == "p2")["takes_count"] == 0, "reset clears learned recordings too")

    original = config.MAX_PHRASES
    config.MAX_PHRASES = len(client.get("/api/phrases").json()["phrases"]) - 1
    try:
        full = client.post("/api/learn", data={"hindi": "बिलकुल नया वाक्य"}, files=files(new_wav))
        check(full.status_code == 409, "a full phrasebook stops learning new sentences")
    finally:
        config.MAX_PHRASES = original


def check_sample_voice(client):
    """The demo buttons: real audio files through the real endpoints."""
    before = client.get("/api/phrases").json()
    ids = {s["id"] for s in client.get("/api/demo/samples").json()["samples"]}
    check(ids == {"doctor", "water", "new", "haan"}, "sample list")

    def clip(sample_id):
        r = client.get(f"/api/demo/audio/{sample_id}")
        check(r.status_code == 200 and r.headers["content-type"] == "audio/wav", f"sample audio {sample_id}")
        return r.content

    for sample_id, expected in (("doctor", "p1"), ("water", "p3")):
        body = client.post("/api/interpret", data={"demo": "true"}, files=files(clip(sample_id))).json()
        check(
            body["tier"] == "local" and body["matched_phrase_id"] == expected,
            f"sample {sample_id} -> {expected} ({body['tier']}, {body['matched_phrase_id']})",
        )
        no = client.post("/api/confirm", data={"demo": "true"}, files=files(clip(sample_id))).json()
        check(no["confirmed"] is False, f"sample {sample_id} rejected as हाँ")
    body = client.post("/api/interpret", data={"demo": "true"}, files=files(clip("new"))).json()
    check(body["tier"] == "no_key", f"new sample sentence -> no_key ({body['tier']}, {body['matched_phrase_id']})")
    yes = client.post("/api/confirm", data={"demo": "true"}, files=files(clip("haan"))).json()
    check(yes["confirmed"] is True, f"sample हाँ confirmed ({yes['reason']}, {yes['distance']})")
    check(client.get("/api/demo/audio/nope").status_code == 404, "unknown sample -> 404")
    check(client.get("/api/phrases").json() == before, "sample voice leaves the profile untouched")

    for raw, expected in (
        ("हम्म मुझे मुझे गरम चाय चाहिए", "मुझे गरम चाय चाहिए"),
        ("umm मुझे धीरे धीरे बोलिए", "मुझे धीरे धीरे बोलिए"),
        ("आ जाओ", "आ जाओ"),
    ):
        got = client.post("/api/transcript", json={"text": raw}).json()["text"]
        check(got == expected, f"transcript clean-up {raw!r}")


if __name__ == "__main__":
    main()
