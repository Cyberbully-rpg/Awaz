# Awaz demo video script (2:00)

Build for Bharat · Theme: Access to all

## Before you record

1. Run `docker compose up`, then open http://localhost:3000 in Chrome, full screen (F11).
2. Allow the microphone once. Turn off notifications and close other tabs.
3. Keep Wi-Fi on. Chrome's Hindi voice and live captions both need internet.
4. Use a recorder that captures **system audio and microphone** (OBS does), so the Hindi speech is heard.
5. Rehearse every shot once. To start again with an empty profile: `docker compose down -v`, then `docker compose up`.
6. Record the screen first and add narration afterwards. Never narrate while the app's mic is listening.

## Script

| Time | On screen | Narration (voice-over) |
| --- | --- | --- |
| 0:00–0:15 | Title card from the Awaz brand kit, then the app | "After a stroke, or with Parkinson's or cerebral palsy, speech can become hard to understand. At a hospital or a shop, that means not being heard. This is Awaz." |
| 0:15–0:40 | **My voice**. Record "Haan", then "Mujhe doctor se milna hai", "Kripya thoda paani dijiye" and "Yeh dawai kab leni hai?", twice each. Speed up this clip. Click **Start speaking**. | "Awaz learns your voice from a few short recordings: your 'Haan', and three phrases you need most. Two takes each. No account and no model training." |
| 0:40–0:55 | Untick **Live captions**. Tap the mic, say "umm… Mujhe doctor se milna hai", tap again. Hold on the result: Hindi text, **Local Instant**, time in ms. | "I speak my way, hesitation included. Awaz matches the sound against my own recordings, on this computer, with no API key." |
| 0:55–1:05 | Tap the green mic, say "nahi", tap again. Show the message that it did not confirm. | "Nothing is spoken by accident. A different word does not confirm." |
| 1:05–1:20 | Tap the green mic, say "Haan", tap again. Let the Hindi speech play in full. Click **Show full screen**. | "My own 'Haan' does. Awaz says it aloud in clear Hindi, and shows it large for the doctor." (Speak before or after the Hindi audio, not over it.) |
| 1:20–1:40 | Close full screen, click **New sentence**. Tick **Live captions**. Tap the mic, say "umm… mujhe mujhe garam chai chahiye", tap again. Show the cleaned sentence, then confirm with "Haan". | "For something new, live captions from the browser capture the words. Awaz removes fillers and repeats, and I check it before it speaks." |
| 1:40–1:52 | Terminal running `docker compose up`, then the banner **API key not set — running in fallback mode**. | "It starts with one command and no keys. Saved phrases and voice confirmation keep working in fallback mode." |
| 1:52–2:00 | End card from the Awaz brand kit, then the repository link `github.com/Cyberbully-rpg/Awaz` | "Next, we test with people who have dysarthria. Awaz: your voice, understood." |

## If a shot fails

| Problem | Do this |
| --- | --- |
| Your phrase is not matched | Reset that phrase in **My voice** and record both takes the way you will say it. |
| "Haan" is not accepted | Re-record "Haan" in the same room, at the same distance from the mic. |
| Live captions show nothing | Use the **Unsaved sentence** sample button and say "Here is a sample clip". |
| Microphone trouble | Use **Doctor, with "umm"**, then **Play sample Haan**. Say on camera that it is a computer-generated voice. |
| No Hindi audio | Check internet and system audio, and use Chrome or Edge. |

## Say only what is true

- If you imitate slurred speech, label it "simulated" on screen.
- Do not say Awaz has been tested with people who have dysarthria. It has not.
- Do not quote a speed unless it is visible on screen.
- Show the Gemini feature only if you have tested it with your own key. With a key, replace the 1:20 shot with a sentence that corrects itself: "mujhe… pa-paani… nahi nahi, dawai chahiye".
