# Product Requirements Document (PRD): Project Awaz

**Project Name:** Project Awaz  
**Event:** Build for Bharat Hackathon (theme: Access to all)  
**Submission Deadline:** 30 November 2026, 12:00 Midnight IST  
**Document Version:** 1.0 (Finalized Prototype Spec)  
**Target Platform:** Web Application (Desktop & Mobile Browser via Docker)

---

## 1. Executive Summary

**Project Awaz** is a voice-first Hindi assistive communication tool for Indians living with slurred, altered, or dysarthric speech (caused by stroke recovery, Parkinson’s disease, cerebral palsy, or oral/motor impairments).

Existing global solutions either require hundreds of recordings and days of cloud training (Voiceitt, Google Project Relate) or are locked to proprietary hardware for device shortcuts (Apple Vocal Shortcuts). Project Awaz introduces a **Two-Tier Hybrid Voice Architecture**:
1. **Tier 1 (Instant Offline Phrasebook):** Users record 3–8 essential Hindi phrases twice each (plus their own version of **"हाँ"** to confirm). It works immediately in under 100 ms with zero API keys and zero internet.
2. **Tier 2 (Open-Speech AI Fallback):** If the user speaks a brand-new sentence outside their saved phrases, Awaz sends the audio along with 2–3 saved clips as acoustic reference to a multimodal AI model, which decodes the speaker's clean Hindi intent—stripping fillers, stutters, and mid-sentence self-corrections.

---

## 2. Problem Statement

Millions of Indians with speech impairments have intact cognition and language fluency, yet commercial speech-to-text (STT) systems fail them because those models assume textbook pronunciation. In high-stress, noisy environments—such as hospital OPDs, pharmacies, and local shops—being misunderstood strips away personal independence and forces reliance on caregivers.

### Core User Persona
* **Name:** Ramesh (58, post-stroke survivor, Agra/Tier-2 Indian city)
* **Speech Profile:** Slurred consonants, low/uneven vocal volume, frequent mid-sentence breath pauses, occasional stutters or vocalized fillers (*"umm"*, *"आ..."*).
* **Daily Pain Points:** Explaining symptoms to a doctor, asking for water or medicine, paying or asking prices at a local shop without family translating for him.
* **Key Need:** A tool that adapts to *his* voice in under a minute, works reliably on urgent phrases even on patchy hospital internet, and never blurts out a wrong sentence without his confirmation.

---

## 3. Competitive Positioning

| Product | Setup Effort | Ready Time | Primary Output | Hindi / Indian Context | Hardware / Connectivity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Voiceitt** | 50–200+ recordings | Progressive learning | Speech / Text | English-first | Cloud-dependent |
| **Google Project Relate** | 300–500 phrases | Up to several days | Speech / Text | English-first (Closed to new users) | Cloud-dependent |
| **Apple Vocal Shortcuts** | 3 recordings / sound | Immediate | Device actions | Language-agnostic (no Hindi sentence builder) | Locked to iPhone / Mac |
| **Project Awaz (Ours)** | **2 takes × 3–8 phrases** | **Immediate (< 30s)** | **Clear spoken Hindi + Large Devanagari** | **Hindi-first (Hospital / Shop / Home)** | **Any browser; Tier 1 works 100% offline** |

**One-Line Pitch:** *Voiceitt and Google learn your speech from hundreds of recordings; Apple memorizes a few sounds for device shortcuts; Awaz memorizes your urgent Hindi phrases in 25 seconds for instant offline speech and uses multimodal AI to handle brand-new sentences.*

---

## 4. Hackathon Judging Criteria Alignment

1. **Voice-First Interaction (Mandatory):** Primary input is Push-to-Talk speech (button or Spacebar), and confirmation is voice-driven via the user's enrolled **"हाँ"** sound. Tapping buttons is strictly a secondary/accessibility fallback.
2. **End-to-End Working Core Flow (Mandatory):** Complete demonstrable loop: Quick Enroll → Speak (Memorized or Brand-New Hindi) → Voice Confirm (**"हाँ"**) → Clear Spoken Hindi (`hi-IN` TTS) + Large Devanagari Display.
3. **Reproducibility (Mandatory):** Public GitHub repository; `docker compose up` starts cleanly and exposes the full UI on port `3000:3000`. With **zero API keys**, Tier 1 enrollment, matching, **"हाँ"** confirmation, and Hindi TTS all work live end-to-end, while Tier 2 displays a clean, non-crashing "API key not set" state.

---

## 5. User Flows

### Flow A: 25-Second Quick Enrollment
1. User opens Awaz (lands on the main screen with an obvious prompt to enroll if no profile exists, or jump straight into speaking if enrolled).
2. Awaz provides **8 pre-filled, editable Hindi phrase templates** across Hospital, Shop, and Home contexts, plus **1 dedicated "हाँ" (Confirm) slot**.
3. **Low-Friction Unlock:** The user only needs to record **3 phrases + "हाँ"** (2 takes each = 8 short clips, ~25 seconds) to unlock the main Speak screen. Slots 4–8 remain available to add anytime.
4. No training wait—the profile is ready immediately upon finishing take #2.

### Flow B: Live Voice Interaction (Dual-Tier Core Loop)
1. **Context Selection (Optional):** User can pick a domain pill (`अस्पताल / Hospital`, `दुकान / Shop`, `घर / Home` — defaults to `अस्पताल`).
2. **Speak:** User presses and holds the giant Push-to-Talk (PTT) mic button (or Spacebar), speaks naturally, and releases.
3. **Routing:**
   * **Tier 1 Match (Local, < 100 ms):** If the utterance matches an enrolled phrase with high confidence, Awaz immediately presents the matched Hindi sentence + the runner-up option.
   * **Tier 2 Fallback (AI, ~1.5–2.5 s):** If the utterance is a brand-new sentence (low Tier 1 confidence) or user taps *"Decode New Sentence"*, Awaz invokes the multimodal AI with acoustic reference clips to produce clean, filler-free Hindi + 2 alternatives + a **"+ Save to Phrasebook"** button.
   * **Zero-Key State (Tier 2 without key):** If `GEMINI_API_KEY` is not configured, Awaz displays the closest local guesses alongside a clear non-blocking message explaining that open-speech AI requires an API key, plus a button to save the phrase locally.

### Flow C: Press-to-Confirm ("हाँ") & Speak Aloud
1. Candidate Hindi sentence appears in **high-contrast large Devanagari font** (36px+) with a subtle Hinglish subtitle and source badge (`Local Instant` or `AI Open Speech`).
2. Screen prompts: **Hold Mic / Spacebar and say "हाँ" to speak aloud** (with 1-tap fallback buttons: Confirm, Switch to Alternative, Cancel).
3. User presses PTT and says their personal **"हाँ"** → Awaz verifies it against their enrolled `"हाँ"` takes (zero echo risk, offline).
4. On confirmation, Awaz speaks the clean Hindi sentence loudly via browser `hi-IN` TTS for the listener (doctor/shopkeeper) to hear.

---

## 6. Functional Requirements & Scope

### Must-Have (MVP — Demoed End-to-End)
* **FR-1:** Browser-based Push-to-Talk audio capture (mouse/touch pointer events + Spacebar shortcut) with visual recording timer and minimum duration guard (~300 ms).
* **FR-2:** Quick Enrollment interface supporting 3–8 editable Hindi phrases + 1 `"हाँ"` slot, 2 takes each, stored persistently on backend disk.
* **FR-3:** Audio preprocessing pipeline: 16 kHz mono WAV normalization, silence trimming, internal breath-pause compression, and RMS volume normalization.
* **FR-4:** Tier 1 offline local matcher returning Top Match, Runner-Up, and confidence score in < 100 ms.
* **FR-5:** Press-to-Confirm `"हाँ"` verification endpoint using the user's enrolled `"हाँ"` sound.
* **FR-6:** Tier 2 multimodal AI open-speech fallback with acoustic few-shot referencing and Wispr-style cleanup (removes fillers *"umm/आ"*, stutters, and mid-sentence self-corrections).
* **FR-7:** Large-font Devanagari confirmation card + zero-key `hi-IN` Web Speech TTS playback + 2 alternatives switcher.
* **FR-8:** Graceful zero-API-key health banner and fallback behavior (never returns 500 or crashes on missing `.env`).

### Nice-to-Have (Only After MVP Is Verified in Docker)
* **FR-9:** "+ Save to Phrasebook" one-tap action from Tier 2 results to promote a newly decoded sentence into Tier 1.
* **FR-10:** "Improve Match" feedback: tapping a runner-up optionally appends that audio clip as a 3rd take to improve future matching.
* **FR-11:** Simple live audio level meter / pulsing waveform ring while holding PTT.

### Explicitly Out of Scope (Cut for Hackathon)
* User authentication, login, cloud accounts, or external SQL/NoSQL databases.
* Custom deep learning training, LoRA fine-tuning, or heavy local neural ASR/embeddings (`WavLM`/`Whisper`).
* Always-on wake-word listening or streaming WebSockets.
* Multi-language UI beyond Hindi + English labels.

---

## 7. UX & Accessibility Requirements

* **High-Contrast, Glanceable Output:** Output Devanagari text must be at least `32px–40px` bold so a doctor or shopkeeper across a desk can read it instantly even in a noisy room.
* **Large Hit Targets:** PTT button minimum `112px × 112px` with clear state colors (Idle = Indigo/Blue, Recording = Pulsing Red, Confirming `"हाँ"` = Emerald Green).
* **Zero Echo Conflict:** Because confirmation uses **Press-to-Confirm**, TTS never plays while the microphone is open.
* **Error Clarity:** Explicit, friendly UI feedback if microphone permissions are denied or if a clip is too short.

---

## 8. 2-Minute Demo Script (Target Flow for Judges)

1. **0:00–0:20 (Problem & Contrast):** Show the 1-line comparison (Voiceitt 50+, Relate 500, Apple iOS-only vs. Awaz 25s Hindi Hybrid).
2. **0:20–0:50 (Live Zero-Key Enrollment):** Enroll 3 Hospital phrases + `"हाँ"` in simulated slurred speech (~25s). Ready immediately.
3. **0:50–1:15 (Tier 1 Offline Instant Match + `"हाँ"` Confirm):** Speak a slurred enrolled phrase with a leading *"umm..."* hesitation → instant `<100ms` local match → press PTT, say slurred `"हाँ"` → loud, clear Hindi TTS speaks it out.
4. **1:15–1:45 (Tier 2 Open-Speech + Wispr-Style Cleanup):** Speak a brand-new Hindi sentence *not* in the phrasebook with a deliberate stutter and self-correction (*"मुझे आ... पा-पानी... नहीं नहीं, दवाई चाहिए"*) → Tier 2 decodes clean *"मुझे दवाई चाहिए"* → confirm and speak aloud.
5. **1:45–2:00 (Reproducibility Proof):** Show `docker compose up` running cleanly with zero keys required for Tier 1.

---

## 9. Known Limitations & Post-Hackathon Roadmap

* **Loud Background Noise:** Energy-based silence trimming degrades in loud hospital OPDs. *V2 Roadmap:* Add lightweight `<2 MB` ONNX neural VAD/denoiser (`Silero VAD` / `RNNoise`).
* **Daily Voice Fatigue:** Dysarthric speech shifts across the day. *V2 Roadmap:* Continuous multi-take adaptation + quantized on-device `WavLM` embeddings.
* **Regional Expansion:** Expand beyond Hindi to Odia, Bengali, Marathi, and Tamil with localized medical/shop templates.