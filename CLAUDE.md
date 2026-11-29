# CLAUDE.md — Project Awaz (Scalar × Wispr Voice Agent Hackathon)

This file is the single source of truth for **Claude Code** when building, testing, and debugging **Project Awaz**. Read this entire file before writing any code.

---

## 1. Mission & Hackathon Non-Negotiables

We are building **Project Awaz**, a voice-first Hindi communication prototype for people with slurred/altered (dysarthric) speech in India (hospitals, shops, daily life).  
**Deadline:** 30 November 2026, 12:00 Midnight IST. Prioritize working, reliable, demo-ready code over over-engineering.

### Three Mandatory Judging Criteria (Must Satisfy 100%)
1. **Voice-First Interaction:** Primary input is speaking via Push-to-Talk (mouse/touch hold or Spacebar), and confirmation is voice-driven via the user's enrolled **"हाँ"** sound. Tapping buttons is secondary/fallback only.
2. **End-to-End Working Core Flow:** Quick Enroll (3–8 Hindi phrases + `"हाँ"`, 2 takes each) → Speak → Dual-Tier Match (Offline Tier 1 OR Open-Speech Tier 2 AI) → Press-to-Confirm `"हाँ"` → Loud Clear Hindi TTS (`hi-IN`) + Large Devanagari text.
3. **Reproducibility:**
   - `docker compose up` (or `docker compose up --build`) must start cleanly with **zero `.env` file** and **zero API keys**.
   - Main UI must be served on `http://localhost:3000` (`ports: "3000:3000"`).
   - With zero API keys, **Tier 1 (enroll, local matching, `"हाँ"` confirmation, Hindi TTS)** must work 100% live, and **Tier 2** must show a graceful `"API key not set"` state (HTTP 200, never crash, never throw 500).

---

## 2. How the System Works (Mental Model)

Project Awaz uses a **Two-Tier Hybrid Voice Architecture**:
* **Why Hybrid?** Competitors like Voiceitt/Project Relate require 50–500 recordings and cloud training; Apple Vocal Shortcuts is iOS/Mac-only for device actions. Awaz memorizes 3–8 urgent Hindi phrases in 25 seconds for instant offline matching (< 100 ms), and falls back to multimodal AI for brand-new sentences.
* **Audio Capture (Browser):** The frontend records raw mic PCM via Web Audio API and encodes a **16 kHz mono 16-bit PCM WAV** directly in the browser. (Do NOT send `audio/webm`—Gemini inline audio does not support `webm`, and WAV removes the need for `ffmpeg` in Docker.)
* **Stage 1 — Preprocessing (`backend/app/dsp.py`):**
  1. Load WAV via `soundfile`, ensure 16 kHz mono float32.
  2. Reject clips $< 300\text{ ms}$.
  3. Trim leading/trailing silence (`librosa.effects.trim`, `top_db=25`).
  4. **Internal Silence Compression:** Split speech segments (`librosa.effects.split`) and cap any mid-sentence breath pause $> 200\text{ ms}$ down to $120\text{ ms}$.
  5. RMS amplitude normalize to target RMS `0.1` (clamped at `±0.98`).
* **Stage 2 — Tier 1 Local Matcher (`backend/app/matcher.py`, Zero-Key, < 100 ms):**
  1. Extract `13` MFCCs + `13` delta features (`(26, T)`) with per-utterance CMVN.
  2. Compare against all enrolled takes on disk (`/app/data/profile/`) using **Subsequence DTW** (`librosa.sequence.dtw(..., metric="cosine", subseq=True)` when live clip $\ge$ template length) so leading *"umm..."* or breath hesitations are ignored.
  3. If `best_dist <= DIST_THRESHOLD` (default `0.42`) and `(second_dist - best_dist) >= MARGIN_THRESHOLD` (default `0.04`), return `tier: "local"` immediately.
* **Stage 3 — Tier 2 Open-Speech AI Fallback (`backend/app/gemini_fallback.py`, Optional Key):**
  1. Triggered when Tier 1 misses its thresholds or `force_ai=true`.
  2. If `GEMINI_API_KEY` is missing/blank → return HTTP `200` with `tier: "no_key"` + closest local guesses + clear setup notice.
  3. If key is set → call **`gemini-3.5-flash-lite`** via `google-genai` SDK with up to 3 short enrolled WAV clips (acoustic few-shot reference) + the live preprocessed WAV + context (`hospital`/`shop`/`home`).
  4. System prompt enforces **Wispr Flow-style intent cleanup**: strip *"umm/आ/हम्म"*, collapse stutters, and resolve mid-sentence self-corrections into clean Devanagari Hindi + 2 alternatives.
* **Stage 4 — Press-to-Confirm (`"हाँ"`) & Output:**
  1. UI displays the candidate Hindi sentence in huge bold Devanagari (`text-3xl`/`text-4xl`) and enters **Confirm Mode**.
  2. User holds PTT (or Spacebar) and says their enrolled **"हाँ"** → `POST /api/confirm` runs Tier 1 DTW strictly against enrolled `"हाँ"` takes (zero echo risk, zero API key).
  3. On confirmation (or 1-tap Confirm button fallback), browser speaks the sentence via `window.speechSynthesis` (`hi-IN`).

---

## 3. Target Repository Structure

```text
project-awaz/
├── CLAUDE.md
├── PRD_Project_Awaz.md
├── TRD_Project_Awaz.md
├── README.md
├── docker-compose.yml
├── .env.example
├── .gitignore
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── __init__.py
│       ├── main.py              # FastAPI routes + lifespan numba warmup
│       ├── config.py            # Env vars, thresholds, default 8 Hindi phrases
│       ├── storage.py           # /app/data/profile manifest + WAV/NPY persistence
│       ├── dsp.py               # Preprocessing + MFCC/delta extraction
│       ├── matcher.py           # Subsequence DTW Tier 1 + "हाँ" confirm matcher
│       └── gemini_fallback.py   # Optional Gemini 3.5 Flash Lite acoustic few-shot
└── frontend/
    ├── Dockerfile
    ├── next.config.ts           # Rewrites /api/* -> http://backend:8000/api/*
    ├── package.json
    ├── tsconfig.json
    └── src/
        ├── app/
        │   ├── layout.tsx
        │   ├── globals.css
        │   └── page.tsx         # Main Voice-First Screen (Context, PTT, Confirm)
        ├── components/
        │   ├── ApiKeyBanner.tsx
        │   ├── PushToTalkButton.tsx
        │   ├── OutputCard.tsx
        │   └── EnrollmentModal.tsx
        ├── hooks/
        │   ├── useWavRecorder.ts # Browser 16 kHz mono WAV recorder (Web Audio API)
        │   └── useHindiTTS.ts    # Zero-key window.speechSynthesis (hi-IN)
        └── lib/
            └── api.ts           # Typed fetch wrappers for /api/*
```

---

## 4. Strict Engineering Guardrails (DOs and DON'Ts)

* **DO** use `python:3.12-slim` + `apt-get install -y libsndfile1` for `backend/Dockerfile`. **NEVER** use `python:alpine` (breaks `scipy`/`librosa`/`numba` wheels).
* **DO** run a dummy DSP + DTW warmup inside FastAPI `lifespan` on startup so `numba` JIT does not freeze the first live request.
* **DO** proxy `/api/*` through `frontend/next.config.ts` (`destination: `${process.env.BACKEND_URL || "http://backend:8000"}/api/:path*``) so the browser only talks to `http://localhost:3000` (zero CORS issues).
* **DO** use `env_file: [{ path: .env, required: false }]` in `docker-compose.yml` so `docker compose up` succeeds when `.env` is absent.
* **DO** instantiate the Gemini client *inside* the request handler only after checking `if not os.getenv("GEMINI_API_KEY")`. **NEVER** instantiate it at import time or crash on startup.
* **DO NOT** use deprecated `gemini-2.5-flash`. Default to `gemini-3.5-flash-lite` (overrideable via `GEMINI_MODEL`).
* **DO NOT** use `MediaRecorder` `audio/webm` output. Always encode 16 kHz mono PCM WAV in `useWavRecorder.ts`.
* **DO NOT** add databases, user authentication, or heavy ML libraries (`torch`, `transformers`, `whisper`). Keep Docker build fast and lightweight.
* **DO NOT** block the user behind a 16-recording wall. Unlock the main Speak screen as soon as **3 phrases + `"हाँ"`** are enrolled (2 takes each = 8 clips).

---

## 5. Step-by-Step Build Instructions for Claude Code

Execute these milestones strictly in order. **Verify each milestone before moving to the next.**

### Milestone 1: Docker & Proxy Skeleton
1. Create `.env.example`, `.gitignore`, and `docker-compose.yml` (two services: `backend` on internal 8000, `frontend` on `3000:3000`, named volume `awaz_data:/app/data`).
2. Create `backend/Dockerfile`, `backend/requirements.txt`, and minimal `backend/app/main.py` with `GET /api/health`.
3. Create `frontend/` Next.js App Router (TS + Tailwind) project, `frontend/Dockerfile`, `next.config.ts` with `/api/*` rewrite, and minimal `page.tsx` that fetches `/api/health` and displays backend status.
4. **Verification Gate:** Run `docker compose up --build -d` **without a `.env` file**. Confirm `curl http://localhost:3000/api/health` returns HTTP 200 with `"status": "ok"` and `"api_key_configured": false`, and `http://localhost:3000` renders cleanly.

### Milestone 2: FastAPI DSP, Storage & Tier 1 Matcher
1. Implement `backend/app/config.py` (8 default Hindi phrases + `confirm` `"हाँ"` slot, DTW thresholds) and `backend/app/storage.py` (JSON manifest + WAV/NPY disk I/O).
2. Implement `backend/app/dsp.py` (16 kHz mono load, min duration check, trim, internal pause compression >200 ms → 120 ms, RMS normalization, 13 MFCC + 13 delta + CMVN).
3. Implement `backend/app/matcher.py` (Subsequence DTW matcher for phrases + dedicated `"हाँ"` confirmation matcher).
4. Wire `GET /api/phrases`, `POST /api/phrases`, `POST /api/enroll`, `DELETE /api/phrases/{id}/takes`, `POST /api/interpret` (Tier 1), `POST /api/confirm`, and `lifespan` warmup in `main.py`.
5. **Verification Gate:** Write a quick Python smoke test inside the backend container (using synthetic WAVs) confirming enrollment, Tier 1 match, and `"हाँ"` confirm return HTTP 200 in `< 150 ms` after warmup.

### Milestone 3: Voice-First Next.js UI & WAV Recorder
1. Build `useWavRecorder.ts` (Web Audio API → 16 kHz mono 16-bit PCM WAV Blob, clean mic permission error handling, hold duration check).
2. Build `useHindiTTS.ts` (`window.speechSynthesis`, `hi-IN`, rate `0.92`, speaking state).
3. Build `EnrollmentModal.tsx` (shows `"हाँ"` slot + 8 editable Hindi phrases, 2-take PTT recorder per phrase, unlocks main screen after 3 phrases + `"हाँ"`).
4. Build `PushToTalkButton.tsx` (pointer down/up + Spacebar shortcut, disabled Spacebar when typing in an input, visual pulsing ring + timer).
5. Build `OutputCard.tsx` (huge bold Devanagari text, Hinglish subtitle, tier badge, Press-to-Confirm `"हाँ"` prompt, 1-tap Confirm/Alternative/Cancel fallbacks, Speak Aloud button).
6. Assemble `page.tsx` with `ApiKeyBanner.tsx` and `Hospital / Shop / Home` context pills.
7. **Verification Gate:** Rebuild with `docker compose up --build`. Test full zero-key flow in browser at `http://localhost:3000`: enroll 3 phrases + `"हाँ"`, speak a phrase, confirm with `"हाँ"`, hear Hindi TTS.

### Milestone 4: Tier 2 Gemini Fallback, Polish & Clean Clone Test
1. Implement `backend/app/gemini_fallback.py` using `google-genai` SDK (`gemini-3.5-flash-lite`) with up to 3 enrolled WAVs as acoustic few-shot context + Wispr-style filler/stutter/self-correction cleanup prompt + strict JSON schema + graceful `no_key` and error fallbacks.
2. Wire Tier 2 escalation + `"+ Save to Phrasebook"` button into `POST /api/interpret` and `OutputCard.tsx`.
3. Write concise, judge-ready `README.md` with architecture summary, prerequisites, and one-command `docker compose up` instructions.
4. **Final Verification Gate:**
   - Test with **NO `.env`**: `docker compose down -v && docker compose up --build` → Tier 1 works live, Tier 2 returns graceful `no_key` UI without crashing.
   - Test **WITH `GEMINI_API_KEY`** in `.env`: speak a brand-new Hindi sentence with *"umm..."* and a self-correction → Tier 2 returns clean Hindi.