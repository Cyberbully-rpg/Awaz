# Awaz

<p align="center">
  <img src="docs/awaz-logo.svg" alt="Awaz logo" width="360">
</p>

**Scaler × Wispr · India Runs on Voice · Track 05: Everyday Access.** A voice-first Hindi communication aid for people with slurred or altered speech (after a stroke, or with Parkinson's or cerebral palsy).

Tap the mic, speak your way, check the sentence, and say your own **"Haan"**. Awaz speaks it aloud in clear Hindi and shows it in large text, in English letters with the Hindi script below, for a doctor or shopkeeper.

Awaz gets better the more you use it: every sentence you confirm is kept as another recording of your voice.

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
4. Pick **Hospital**, **Shop** or **Home** before you speak. Phrases for that place are preferred when two sound alike.

## Learns as you use it

Setup needs only "Haan" and three phrases. After that, Awaz grows from what you confirm:

- **A saved phrase you confirm** gets your new recording as an extra example, so it keeps matching as your voice changes during the day. Each phrase keeps its two setup recordings plus up to two learned ones, replacing the oldest.
- **A new sentence you confirm** (from live captions or AI) is saved as a phrase with your recording, so next time it matches offline in milliseconds, with no internet or key.
- **You stay in control.** Each learned recording shows **Undo**. In **My voice** you can reset a phrase, remove phrases you added or Awaz learned, or switch off **Learn from sentences I confirm**.
- **Sample voice clips are never learned.**

New sentences stop being learned at 50 phrases, to keep matching fast and accurate.

### Hospital, Shop and Home

The place you pick gives its phrases a small head start (`CONTEXT_BONUS`, 0.03) when two phrases sound alike. A phrase from another place still wins when it is clearly closer, and no phrase is accepted beyond its own distance limit. If two phrases are still too close to call, Awaz shows them as choices instead of guessing.

## API key (optional)

```bash
cp .env.example .env      # then set GEMINI_API_KEY=...
docker compose up --build
```

| Variable | Needed | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | No | Turns on AI decoding of new sentences |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.5-flash-lite` |

Matching settings can also go in `.env`, for example `CONTEXT_BONUS=0.03`, `MAX_TAKES=4` (recordings kept per phrase) and `MAX_PHRASES=50`. See `backend/app/config.py` for all of them.

### How AI decoding works

1. You say something Awaz has not learned, so no saved phrase matches.
2. The backend sends your clip to Gemini with up to three of your saved recordings and the words in each. These teach the model how you pronounce sounds; it is told not to copy them.
3. It also sends the place you picked, and asks for clean Hindi: fillers like "umm" removed, stutters collapsed, and self-corrections applied ("paani... nahin, chai" becomes "chai").
4. Gemini returns a sentence, the same sentence in English letters, two alternatives and a confidence. Awaz shows them as **AI, open speech**.
5. Nothing is spoken until you confirm. When you do, the sentence and your recording are saved, so next time it matches offline without AI.

If the key is missing, Gemini fails or it takes longer than 15 seconds, Awaz falls back to the closest saved phrases and the live captions. It never shows an error page.

## How a sentence is processed

| Step | Where | What happens |
| --- | --- | --- |
| Capture | Browser | 16 kHz mono WAV, encoded in the browser with the Web Audio API. |
| Live captions | Browser | Web Speech API (`hi-IN`) shows words as you speak. Optional. |
| Clean up | Backend | High-pass filter, silence trim, long breath pauses shortened, volume normalised. |
| Match, offline | Backend | MFCCs compared with your saved recordings using subsequence DTW. Phrases for the chosen place are preferred in near ties. |
| New sentence, with key | Gemini | Decodes the audio with three saved clips as voice references. |
| New sentence, no key | Backend | `POST /api/transcript` removes fillers and stutters from the captions. |
| Confirm | Backend | Your "हाँ" is matched against your "हाँ" takes. Tapping Confirm also works. |
| Speak | Browser | `speechSynthesis` in `hi-IN`, plus large text. |
| Learn | Backend | `POST /api/learn` keeps the confirmed recording, for a saved phrase or as a new one. |

`POST /api/interpret` returns a `tier`: `local` (saved phrase), `ai` (Gemini), `no_key` or `ai_error` (closest saved phrases, labelled as guesses). It never returns 500 for a missing or failing key.

Other routes: `DELETE /api/phrases/{id}/takes/{take}` undoes one learned recording, and `DELETE /api/phrases/{id}` removes a phrase you added or Awaz learned.

## Folder structure

```
docker-compose.yml     two services; only port 3000 is published
Dockerfile             backend image (the web app's is frontend/Dockerfile)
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
```

Test the backend: `docker compose exec backend python -m tests.smoke_test`

Delete all recordings: `docker compose down -v`

## Privacy and limits

- **Saved-phrase matching stays on your machine.** Learned recordings are saved in the same place, in the Docker volume, and nowhere else.
- **Live captions send audio to the browser's online speech service** (Google in Chrome, Microsoft in Edge). Untick **Live captions** to keep everything local.
- With a Gemini key, a new sentence and up to three saved recordings, with their words, are sent to Google.
- Browser speech recognition often mishears altered speech. That is why saved phrases are matched by sound, and nothing is spoken until you confirm.
- Hindi speech output depends on the voices on the device. The large text works either way.
- The microphone works on `http://localhost`. Other devices need HTTPS.
- Matching thresholds were tuned with synthetic and text-to-speech audio, not with people who have dysarthria.
- If you confirm a wrong sentence, its recording is learned too. Use **Undo**, or reset the phrase in **My voice**.
- Hindi from captions or AI is shown in English letters by simple rules, so a few spellings may differ from how you would type them.
- Sample clips were generated with [eSpeak NG](https://github.com/espeak-ng/espeak-ng).

## Credits

Built for Scaler × Wispr · India Runs on Voice (Track 05: Everyday Access). See [PRD_Project_Awaz.md](PRD_Project_Awaz.md) and [TRD_Project_Awaz.md](TRD_Project_Awaz.md).
