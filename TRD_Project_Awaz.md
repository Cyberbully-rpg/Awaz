# Technical Requirements Document (TRD): Project Awaz

**System:** Project Awaz — Two-Tier Hybrid Voice-First Hindi Assistive Prototype  
**Architecture:** Two-Container Dockerized Web App (`Next.js` Frontend + `FastAPI` DSP/AI Backend)  
**Primary Port:** `3000:3000` (External) | `8000` (Internal Backend)

\---

## 1\. System Architecture Overview

```text
+-----------------------------------------------------------------------------+
|                        DOCKER COMPOSE NETWORK                               |
|                                                                             |
|  +-----------------------------------+   +-------------------------------+  |
|  |  FRONTEND (Next.js App Router)    |   |  BACKEND (FastAPI / Py 3.12)  |  |
|  |  Port: 3000:3000 (Public)         |   |  Port: 8000 (Internal Only)   |  |
|  |                                   |   |                               |  |
|  |  - Voice-First UI (Tailwind)      |   |  1. Preprocessing Pipeline    |  |
|  |  - Browser 16 kHz Mono WAV        |   |     (soundfile, VAD trim,     |  |
|  |    Encoder (Web Audio API)        |   |      pause compress, RMS norm)|  |
|  |  - Push-to-Talk + Spacebar        |   |                               |  |
|  |  - Press-to-Confirm ("हाँ") UI    |   |  2. Tier 1 Local Matcher      |  |
|  |  - Zero-Key hi-IN TTS             |   |     (librosa MFCC + deltas +  |  |
|  |    (window.speechSynthesis)       |   |      Subsequence DTW)         |  |
|  |  - Next.js Rewrite Proxy:         |-->|                               |  |
|  |    /api/\\\\\\\* -> http://backend:8000  |   |  3. Tier 2 AI Fallback        |  |
|  +-----------------------------------+   |     (Gemini 3.5 Flash Lite    |  |
|                                          |      w/ Acoustic Few-Shot)    |  |
|                                          |                               |  |
|                                          |  4. Local Disk Store          |  |
|                                          |     /app/data/profile/        |  |
|                                          |     (WAVs + MFCC .npy + JSON) |  |
|                                          +---------------+---------------+  |
+----------------------------------------------------------|------------------+
                                                           | (Only if key set)
                                                           v
                                            +-----------------------------+
                                            |   Google Gemini API         |
                                            |   (gemini-3.5-flash-lite)   |
                                            +-----------------------------+
```

### Architectural Rationale

* **Internal Proxy (`/api/\\\\\\\*` → `http://backend:8000`):** Eliminates browser CORS issues and keeps only port `3000` exposed to the host/judge.
* **Browser-Side 16 kHz Mono WAV Encoding:** Capturing raw PCM via Web Audio API and writing a 44-byte RIFF WAV header in the browser avoids `audio/webm` (which Gemini inline audio rejects) and eliminates the need to install `ffmpeg` inside the Python Docker image.
* **Server-Side Disk Storage (`/app/data/profile`):** Avoids hitting browser `localStorage` size limits and avoids uploading 16 reference clips from the browser on every inference call.
* **Python 3.12 Slim (`python:3.12-slim`):** Required for `librosa 1.0.0` compatibility and prebuilt Debian `manylinux` wheels for `numpy`/`scipy`/`numba`, keeping Docker builds under 60 seconds (never use `alpine` for Python scientific stacks).

\---

## 2\. Tech Stack \& Pinned Dependencies

### Frontend (`frontend/`)

* **Runtime:** Node 20 Alpine (`node:20-alpine`)
* **Framework:** Next.js 15 (App Router, TypeScript)
* **Styling:** Tailwind CSS
* **Audio Capture:** Native `AudioContext` + `ScriptProcessorNode` / `AudioWorklet` downsampled to 16 kHz mono 16-bit PCM WAV Blob.
* **TTS:** Browser `window.speechSynthesis` configured to `lang = "hi-IN"`, `rate = 0.92`.

### Backend (`backend/`)

* **Runtime:** `python:3.12-slim` + system package `libsndfile1`
* **Web Server:** `fastapi`, `uvicorn\\\\\\\[standard]`, `python-multipart`
* **Audio \& DSP:** `soundfile`, `numpy`, `scipy`, `librosa>=1.0.0`
* **AI Client (Optional):** `google-genai` (official Google GenAI Python SDK)
* **Default Gemini Model:** `gemini-3.5-flash-lite` (configurable via `GEMINI\\\\\\\_MODEL` env var; avoids deprecated `gemini-2.5-flash`).

\---

## 3\. Audio Processing \& Dual-Tier Inference Pipeline

### Stage 1: Deterministic Preprocessing (`backend/app/dsp.py`)

Every uploaded WAV file (enrollment, live interpret, and confirmation) passes through this exact pipeline:

1. **Load \& Resample:** Read WAV via `soundfile.read()` → mix to mono → resample to `16000 Hz` `float32` if needed.
2. **Minimum Duration Gate:** If raw duration $< 0.30\\text{ s}$, reject with HTTP `400` (`"Recording too short"`).
3. **Leading/Trailing Silence Trim:** Frame-level RMS energy trim (`librosa.effects.trim`, `top\\\\\\\_db=25`). Re-check trimmed duration $\\ge 0.20\\text{ s}$.
4. **Internal Breath-Pause Compression:**

   * Split non-silent speech segments using `librosa.effects.split(y, top\\\\\\\_db=25, frame\\\\\\\_length=512, hop\\\\\\\_length=160)`.
   * Concatenate speech segments while capping any internal silence gap $> 200\\text{ ms}$ down to a fixed $120\\text{ ms}$ silence buffer ($1920$ samples at $16\\text{ kHz}$).
5. **RMS Amplitude Normalization:** Normalize clip to a target RMS of $0.1$ with peak clipping protection at $\\pm 0.98$, neutralizing soft/loud volume drift across takes.

### Stage 2: Feature Extraction \& Tier 1 Local Matching (`backend/app/matcher.py`)

1. **Feature Matrix:** Extract `13` MFCCs + first-order deltas ($\\Delta$) using `n\\\\\\\_fft=512`, `hop\\\\\\\_length=160` ($10\\text{ ms}$ step), `win\\\\\\\_length=400` ($25\\text{ ms}$ window), yielding a $(26, T)$ feature matrix. Apply per-utterance Cepstral Mean and Variance Normalization (CMVN) across time frames to reduce microphone/channel bias.
2. **Subsequence DTW Matching:**

   * For each enrolled phrase take $X\_i$ and live utterance $Y$, compute `librosa.sequence.dtw(X=X\\\\\\\_i, Y=Y, metric="cosine", subseq=True)` (when $T\_Y \\ge T\_{X\_i}$, else standard DTW).
   * Normalize total path cost by path length $L$ to get a comparable scalar distance $d\_i$.
   * Score each phrase by the minimum (best) distance across its takes.
3. **Decision Gates (Tunable Constants):**

   * Let $d\_{(1)}$ be the best phrase distance and $d\_{(2)}$ be the runner-up distance.
   * **Distance Gate:** $d\_{(1)} \\le \\tau\_{\\text{dist}}$ (initial default: `0.42`, exposed as env/config constant for easy tuning).
   * **Margin Gate:** $(d\_{(2)} - d\_{(1)}) \\ge \\tau\_{\\text{margin}}$ (initial default: `0.04`) — skipped if only 1 phrase is enrolled.
   * **Pass:** Return `tier: "local"` with confidence mapped smoothly to $\[0, 1]$ and include `runner\\\\\\\_up`.
   * **Fail:** Escalate to Tier 2.

### Stage 3: Tier 2 Multimodal AI Fallback (`backend/app/gemini\\\\\\\_fallback.py`)

Triggered automatically when Tier 1 misses its gates, or explicitly when the client sends `force\\\\\\\_ai=true`.

1. **Zero-Key Guard:** Check `os.getenv("GEMINI\\\\\\\_API\\\\\\\_KEY")`. Never initialize the Gemini client at module import time. If unset or empty, immediately return HTTP `200` with `tier: "no\\\\\\\_key"` and the closest Tier 1 guesses.
2. **Acoustic Few-Shot Payload:**

   * Select up to **3 shortest enrolled WAV clips** from `/app/data/profile` as speaker reference anchors (\~9 seconds total $\\approx 288$ audio tokens).
   * Attach the preprocessed live WAV clip + selected context domain (`hospital`, `shop`, `home`) + domain vocabulary hints.
3. **Wispr-Style Intent Cleanup Prompt:**

   * Instruct `gemini-3.5-flash-lite` to listen directly to the speaker's vocal baseline in the reference clips, then decode the final clip into **clean, polite Devanagari Hindi**.
   * Explicitly instruct it to:

     * Strip vocalized fillers (*"umm", "uhh", "आ...", "हम्म"*).
     * Collapse syllable stutters/repetitions (*"पा-पा-पानी"* → *"पानी"*).
     * Resolve mid-sentence self-corrections (*"पानी... नहीं, चाय चाहिए"* → *"मुझे चाय चाहिए"*).
   * Enforce strict structured JSON output: `{ primary\\\\\\\_hindi, hinglish, alternatives: \\\\\\\[str, str], confidence: float }`.

### Stage 4: Press-to-Confirm ("हाँ") Endpoint

* Receives a short WAV clip on `POST /api/confirm`.
* Runs Stage 1 preprocessing → computes MFCCs → compares **strictly** against the enrolled `"हाँ"` takes using Subsequence DTW.
* Returns `{ confirmed: bool, distance: float, confidence: float }`. Works 100% offline with zero API keys.

### Startup Warmup (`lifespan`)

* On FastAPI startup, run a synthetic 0.5-second sine/noise array through `preprocess` → `extract\\\\\\\_mfcc` → `dtw` so `numba` JIT compiles before the first judge request arrives (eliminates 3–5s cold-start lag).

\---

## 4\. API Contract (Proxied via `/api/\\\\\\\*`)

|Method \& Path|Input|Success Response (HTTP 200)|
|-|-|-|
|`GET /api/health`|None|`{ "status": "ok", "api\\\\\\\_key\\\\\\\_configured": bool, "enrolled\\\\\\\_phrases": int, "confirm\\\\\\\_enrolled": bool, "ready": bool }`|
|`GET /api/phrases`|None|`{ "phrases": \\\\\\\[{ "id", "hindi", "hinglish", "context", "takes\\\\\\\_count", "is\\\\\\\_confirm" }] }`|
|`POST /api/phrases`|JSON `{ "hindi", "hinglish", "context" }`|Creates/updates a custom phrase slot; returns created phrase object.|
|`POST /api/enroll`|`multipart/form-data`: `phrase\\\\\\\_id`, `take\\\\\\\_index` (1 or 2), `audio` (WAV)|`{ "ok": true, "phrase\\\\\\\_id": str, "takes\\\\\\\_count": int, "duration\\\\\\\_ms": int }`|
|`DELETE /api/phrases/{id}/takes`|Path `id`|Resets recorded takes for a phrase.|
|`POST /api/interpret`|`multipart/form-data`: `audio` (WAV), `context` (`hospital`/`shop`/`home`), `force\\\\\\\_ai` (`"true"`/`"false"`)|`{ "tier": "local" \| "ai" \| "no\\\\\\\_key", "primary\\\\\\\_hindi": str, "hinglish": str, "alternatives": \\\\\\\[str], "confidence": float, "matched\\\\\\\_phrase\\\\\\\_id": str \| null, "notice": str \| null }`|
|`POST /api/confirm`|`multipart/form-data`: `audio` (WAV)|`{ "confirmed": bool, "confidence": float, "distance": float }`|

\---

## 5\. Data Storage Schema (Disk-Based)

Stored inside `/app/data/profile/` (mounted via Docker named volume so enrollments survive container restarts):

```text
/app/data/profile/
├── manifest.json           # Phrase list (8 defaults + 1 confirm slot) \\\\\\\& metadata
├── wavs/
│   ├── confirm\\\\\\\_1.wav       # Preprocessed 16 kHz mono WAVs
│   ├── confirm\\\\\\\_2.wav
│   ├── p1\\\\\\\_1.wav
│   └── ...
└── features/
    ├── confirm\\\\\\\_1.npy       # Precomputed (26, T) CMVN MFCC+delta arrays
    ├── p1\\\\\\\_1.npy
    └── ...
```

### Default 8 Pre-Filled Hindi Templates + Confirm Slot

* `confirm`: **"हाँ"** (*Haan — Confirm*)
* `p1` (hospital): **"मुझे डॉक्टर से मिलना है"** (*Mujhe doctor se milna hai*)
* `p2` (hospital): **"मुझे बहुत दर्द हो रहा है"** (*Mujhe bahut dard ho raha hai*)
* `p3` (hospital): **"कृपया थोड़ा पानी दीजिए"** (*Kripya thoda paani dijiye*)
* `p4` (hospital): **"यह दवाई कब लेनी है?"** (*Yeh dawai kab leni hai?*)
* `p5` (shop): **"यह कितने का है?"** (*Yeh kitne ka hai?*)
* `p6` (shop): **"क्या मैं यूपीआई से पैसे दे सकता हूँ?"** (*Kya main UPI se paise de sakta hoon?*)
* `p7` (home): **"कृपया मेरे परिवार को फोन कीजिए"** (*Kripya mere parivar ko phone kijiye*)
* `p8` (home): **"मुझे मदद चाहिए"** (*Mujhe madad chahiye*)

\---

## 6\. Docker \& Reproducibility Requirements

* **`docker-compose.yml`:**

  * Defines `backend` (internal `8000`, healthcheck on `/health`) and `frontend` (`ports: \\\\\\\["3000:3000"]`, `depends\\\\\\\_on: backend`).
  * Uses `env\\\\\\\_file: \\\\\\\[{ path: .env, required: false }]` so `docker compose up` **never fails** if `.env` does not exist.
  * Passes `GEMINI\\\\\\\_API\\\\\\\_KEY=${GEMINI\\\\\\\_API\\\\\\\_KEY:-}` cleanly to `backend`.
* **`.env.example`:** Documents `GEMINI\\\\\\\_API\\\\\\\_KEY=` (blank by default) and `GEMINI\\\\\\\_MODEL=gemini-3.5-flash-lite`.
* **Build Verification Test:** Must pass a clean test where `.env` is absent, `docker compose up --build` succeeds, `http://localhost:3000` renders immediately, and Tier 1 enrollment + matching + `"हाँ"` confirmation + Hindi TTS all succeed without errors.

\---

## 7\. Technical Risks \& Mitigations

|Risk|Mitigation|
|-|-|
|`librosa` cold-start freeze (3–5s) on first request|Run dummy DSP warmup inside FastAPI `lifespan` on container boot.|
|Browser blocks mic on non-HTTPS|Judges run on `http://localhost:3000`, which browsers treat as a secure context for `getUserMedia`.|
|Missing `hi-IN` OS TTS voice on Linux|Always set `utterance.lang = "hi-IN"` and render 36px+ high-contrast Devanagari text so output is clear even if TTS is muted/fallback.|
|Accidental short Spacebar taps|Enforce both frontend hold duration (>300 ms) and backend audio length gate.|
|Gemini API error or rate limit during demo|Catch all SDK exceptions in `gemini\\\\\\\_fallback.py` and gracefully return closest Tier 1 candidates with a clean notice—never crash with 500.|



