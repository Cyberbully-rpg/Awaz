# Awaz

**Build for Bharat · Theme: Access to all.** A voice-first Hindi communication aid for people with slurred or altered speech (after a stroke, or with Parkinson's or cerebral palsy).

Tap the mic, speak your way, check the sentence, and say your own **"हाँ"**. Awaz speaks it aloud in clear Hindi and shows it in large Devanagari text for a doctor or shopkeeper.

## Start it

You need Docker Desktop, or Docker Engine with Compose v2.24 or later. Port 3000 must be free.

```bash
docker compose up
```

The first run builds the images. After changing code, use `docker compose up --build`.

Open **http://localhost:3000** in Chrome or Edge. No `.env` file or API key is needed: the app shows **"API key not set — running in fallback mode"** and keeps working.

## Try it in one minute, without a microphone

The **Sample voice** buttons send computer-generated Hindi clips through the real backend. They need no setup and never change your recordings.

1. Press **Doctor, with “umm”**. The clip plays, and Awaz matches it to the saved sample phrase.
2. Press **Play sample “Haan”**. Awaz confirms it by voice and speaks the sentence.
3. Press **Unsaved sentence**. Nothing saved matches, so Awaz removes the filler and stutter from the clip's script and offers that sentence.

## Use your own voice

1. Open **My voice**. Record "Haan" and at least three phrases, twice each.
2. Tap the mic, say one of them, and tap again. Holding the button or Spacebar also works.
3. Tap the green mic, say "Haan", and tap again.

## API key (optional)

```bash
cp .env.example .env      # then set GEMINI_API_KEY=...
docker compose up --build
```

| Variable | Needed | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | No | Turns on AI decoding of new sentences |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.5-flash-lite` |

## How a sentence is processed

| Step | Where | What happens |
| --- | --- | --- |
| Capture | Browser | 16 kHz mono WAV, encoded in the browser with the Web Audio API. |
| Live captions | Browser | Web Speech API (`hi-IN`) shows words as you speak. Optional. |
| Clean up | Backend | High-pass filter, silence trim, long breath pauses shortened, volume normalised. |
| Match, offline | Backend | MFCCs compared with your saved takes using subsequence DTW. |
| New sentence, with key | Gemini | Decodes the audio with three saved clips as voice references. |
| New sentence, no key | Backend | `POST /api/transcript` removes fillers and stutters from the captions. |
| Confirm | Backend | Your "हाँ" is matched against your "हाँ" takes. Tapping Confirm also works. |
| Speak | Browser | `speechSynthesis` in `hi-IN`, plus large text. |

`POST /api/interpret` returns a `tier`: `local` (saved phrase), `ai` (Gemini), `no_key` or `ai_error` (closest saved phrases, labelled as guesses). It never returns 500 for a missing or failing key.

## Folder structure

```
docker-compose.yml     two services; only port 3000 is published
.env.example           optional keys
backend/               FastAPI on Python 3.12
  app/main.py          API routes
  app/dsp.py           audio clean-up and features
  app/matcher.py       offline matcher and "हाँ" check
  app/cleanup.py       transcript clean-up (no key)
  app/gemini_fallback.py  optional AI
  app/demo.py          sample voice (clips in app/demo_audio/)
  app/storage.py       your recordings, in a Docker volume
  tests/smoke_test.py  end-to-end API test
  tools/               regenerates the sample clips
frontend/              Next.js 15 and Tailwind 4; /api/* is proxied to the backend
brand/                 logo files and brand tokens
```

Test the backend: `docker compose exec backend python -m tests.smoke_test`

Delete all recordings: `docker compose down -v`

## Privacy and limits

- **Saved-phrase matching stays on your machine.**
- **Live captions send audio to the browser's online speech service** (Google in Chrome, Microsoft in Edge). Untick **Live captions** to keep everything local.
- With a Gemini key, a new sentence and three saved clips are sent to Google.
- Browser speech recognition often mishears altered speech. That is why saved phrases are matched by sound, and nothing is spoken until you confirm.
- Hindi speech output depends on the voices on the device. The large text works either way.
- The microphone works on `http://localhost`. Other devices need HTTPS.
- Matching thresholds were tuned with synthetic and text-to-speech audio, not with people who have dysarthria.
- Sample clips were generated with [eSpeak NG](https://github.com/espeak-ng/espeak-ng).

## Credits

Built for the Build for Bharat hackathon. See [PRD_Project_Awaz.md](PRD_Project_Awaz.md) and [TRD_Project_Awaz.md](TRD_Project_Awaz.md).
