"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiKeyBanner } from "@/components/ApiKeyBanner";
import { Logo } from "@/components/Logo";
import { EnrollmentModal } from "@/components/EnrollmentModal";
import { OutputCard, type OutputStatus } from "@/components/OutputCard";
import { Presenter } from "@/components/Presenter";
import { PushToTalkButton } from "@/components/PushToTalkButton";
import { useHindiTTS } from "@/hooks/useHindiTTS";
import { useLiveCaptions } from "@/hooks/useLiveCaptions";
import { RECORDER_MESSAGES, useWavRecorder } from "@/hooks/useWavRecorder";
import { api, type Context, type Health, type InterpretResult, type Phrase, type Sample } from "@/lib/api";

const CONTEXTS: { id: Context; label: string; icon: string }[] = [
  { id: "hospital", label: "Hospital", icon: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" },
  { id: "shop", label: "Shop", icon: "M5 8h14l-1.2 12H6.2L5 8Zm4 0V6a3 3 0 0 1 6 0v2" },
  { id: "home", label: "Home", icon: "M4 11 12 4l8 7v9h-5v-6H9v6H4v-9Z" },
];

const STEPS = [
  { title: "Speak", detail: "Tap the mic and say it your way" },
  { title: "Say “Haan”", detail: "Check, then confirm by voice" },
  { title: "Be heard", detail: "Loud, clear Hindi" },
];

const CONFIRM_FAILURES: Record<string, string> = {
  length: "That didn't sound like your “Haan”. Say just “Haan” and try again, or tap Confirm.",
  distance: "That didn't sound like your “Haan”. Try again, or tap Confirm.",
  closer_to_phrase: "That sounded like a phrase, not “Haan”. Try again, or tap Confirm.",
  not_enrolled: "Record your “Haan” in My voice first, or tap Confirm.",
};

const CAPTIONS_KEY = "awaz-captions";

/** Plays a clip and resolves when it ends, or at once if the browser refuses. */
function playClip(clip: Blob): Promise<void> {
  const url = URL.createObjectURL(clip);
  const audio = new Audio(url);
  return new Promise<void>((resolve) => {
    audio.onended = () => resolve();
    audio.onerror = () => resolve();
    audio.play().catch(() => resolve());
  }).finally(() => URL.revokeObjectURL(url));
}

/** For a sentence that matched nothing, offer the tidied transcript as the first choice. */
async function withTranscript(result: InterpretResult, transcript: string): Promise<InterpretResult> {
  if (!transcript || (result.tier !== "no_key" && result.tier !== "ai_error")) return result;
  try {
    const { text } = await api.cleanTranscript(transcript);
    if (!text) return result;
    const candidate = { phrase_id: null, hindi: text, hinglish: "", from_transcript: true };
    return { ...result, primary_hindi: text, hinglish: "", candidates: [candidate, ...result.candidates] };
  } catch {
    return result;
  }
}

export default function Home() {
  const [health, setHealth] = useState<Health | null>(null);
  const [phrases, setPhrases] = useState<Phrase[]>([]);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [offline, setOffline] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [context, setContext] = useState<Context>("hospital");
  const [result, setResult] = useState<InterpretResult | null>(null);
  const [sample, setSample] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [heard, setHeard] = useState<{ text: string; label: string } | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [selected, setSelected] = useState(0);
  const [status, setStatus] = useState<OutputStatus>("choosing");
  const [busy, setBusy] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [captionsOn, setCaptionsOn] = useState(true);
  const lastClip = useRef<Blob | null>(null);
  const recorder = useWavRecorder();
  const captions = useLiveCaptions();
  const tts = useHindiTTS();

  const refresh = useCallback(async () => {
    try {
      const [h, list] = await Promise.all([api.health(), api.phrases()]);
      setHealth(h);
      setPhrases(list);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    api.samples().then(setSamples).catch(() => setSamples([]));
    try {
      setCaptionsOn(localStorage.getItem(CAPTIONS_KEY) !== "off");
    } catch {
      // Storage can be blocked; captions simply stay on.
    }
  }, [refresh]);

  // If the microphone failed, stop listening for captions too.
  useEffect(() => {
    if (recorder.error) captions.stop();
  }, [recorder.error, captions.stop]);

  const toggleCaptions = (on: boolean) => {
    setCaptionsOn(on);
    try {
      localStorage.setItem(CAPTIONS_KEY, on ? "on" : "off");
    } catch {
      // Not saved; the choice still applies to this visit.
    }
  };

  const ready = health?.ready ?? false;
  const voiceConfirm = health?.confirm_enrolled ?? false;
  const candidate = result?.candidates[selected];
  const awaitingConfirm = Boolean(candidate) && status !== "spoken";
  // Without a recorded "Haan", the microphone starts a new sentence instead.
  const micConfirms = awaitingConfirm && voiceConfirm;
  const step = !candidate ? 0 : awaitingConfirm ? 1 : 2;
  const learned = phrases.filter((p) => !p.is_confirm && p.takes_count >= 2);
  // Phrases for the chosen place come first.
  const suggestions = [...learned].sort((a, b) => Number(b.context === context) - Number(a.context === context)).slice(0, 4);
  const locked = busy || playing !== null;

  const showResult = (r: InterpretResult, ms: number) => {
    setResult(r);
    setElapsed(ms);
    setSelected(0);
    setStatus("choosing");
    setConfirmMessage(null);
    setSaveState("idle");
  };

  const speak = (text: string) => {
    tts.speak(text);
    setStatus("spoken");
    setConfirmMessage(null);
  };

  const applyVerdict = (verdict: Awaited<ReturnType<typeof api.confirm>>, text: string) => {
    if (verdict.confirmed) speak(text);
    else {
      setStatus("choosing");
      setConfirmMessage(CONFIRM_FAILURES[verdict.reason ?? "distance"]);
    }
  };

  const startRecording = () => {
    tts.stop(); // never record while speech is playing
    setError(null);
    recorder.start();
    if (captionsOn && !micConfirms) captions.start();
  };

  const finishRecording = async () => {
    const transcript = captions.stop();
    const blob = await recorder.stop();
    if (!blob) return;
    setBusy(true);
    try {
      if (micConfirms && candidate) {
        setStatus("checking");
        applyVerdict(await api.confirm(blob), candidate.hindi);
      } else {
        lastClip.current = blob;
        const started = performance.now();
        const r = await api.interpret(blob, context);
        const ms = performance.now() - started;
        const text = await transcript;
        setSample(false);
        setHeard(text ? { text, label: "Live captions heard" } : null);
        showResult(await withTranscript(r, text), ms);
      }
    } catch (e) {
      if (micConfirms) setStatus("choosing");
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runSample = async (item: Sample) => {
    tts.stop();
    setError(null);
    setResult(null);
    setPlaying(item.id);
    try {
      const clip = await api.sampleAudio(item.id);
      await playClip(clip);
      lastClip.current = clip;
      const started = performance.now();
      const r = await api.interpret(clip, context, { demo: true });
      const ms = performance.now() - started;
      setSample(true);
      setHeard({ text: item.script, label: "Sample says" });
      showResult(await withTranscript(r, item.script), ms);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPlaying(null);
    }
  };

  const confirmWithSample = async () => {
    if (!candidate) return;
    setError(null);
    setPlaying("haan");
    try {
      const clip = await api.sampleAudio("haan");
      await playClip(clip);
      setStatus("checking");
      applyVerdict(await api.confirm(clip, true), candidate.hindi);
    } catch (e) {
      setStatus("choosing");
      setError((e as Error).message);
    } finally {
      setPlaying(null);
    }
  };

  const decodeWithAi = async () => {
    if (!lastClip.current) return;
    setDecoding(true);
    try {
      const started = performance.now();
      const r = await api.interpret(lastClip.current, context, { forceAi: true, demo: sample });
      showResult(r, performance.now() - started);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDecoding(false);
    }
  };

  const saveToPhrasebook = async () => {
    if (!candidate || !lastClip.current || sample) return;
    setSaveState("saving");
    try {
      const phrase = await api.savePhrase({ hindi: candidate.hindi, hinglish: candidate.hinglish, context });
      // The clip just spoken becomes the first take, so it matches offline right away.
      await api.enroll(phrase.id, 1, lastClip.current);
      setSaveState("saved");
      refresh();
    } catch {
      setSaveState("error");
    }
  };

  const reset = () => {
    tts.stop();
    setResult(null);
    setStatus("choosing");
    setConfirmMessage(null);
  };

  const closePresenter = useCallback(() => setPresenting(false), []);

  const pttLabel = micConfirms ? "Say “Haan”" : "Tap and speak";

  return (
    <>
      <div aria-hidden className="awaz-backdrop">
        <span />
        <span />
      </div>

      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-5 pb-80 pt-4 lg:max-w-7xl lg:px-10 lg:pb-5">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <Logo />
          <div className="order-last w-full lg:order-none lg:w-auto">
            <ApiKeyBanner health={health} offline={offline} hasHindiVoice={tts.hasHindiVoice} />
          </div>
          <button type="button" onClick={() => setSetupOpen(true)} className="btn-secondary min-h-11 shrink-0 whitespace-nowrap px-4">
            <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" />
            </svg>
            My voice
            {learned.length > 0 && (
              <span className="rounded-full bg-indigo-500/30 px-2 py-0.5 text-xs tabular-nums text-indigo-100">{learned.length}</span>
            )}
          </button>
        </header>

        <div className="grid flex-1 content-center gap-6 py-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
          <div className="flex min-w-0 flex-col gap-4">
            {/* The place only affects the next sentence, so it steps aside while one is reviewed. */}
            <nav hidden={Boolean(result)} aria-label="Where are you?" className="flex w-full gap-1 [&[hidden]]:hidden rounded-full border border-line bg-ink-900/70 p-1 backdrop-blur sm:w-fit">
              {CONTEXTS.map((c) => {
                const active = context === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setContext(c.id)}
                    className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition duration-200 sm:flex-none ${
                      active ? "bg-white text-ink-950 shadow-[0_8px_24px_-10px_rgb(255_255_255/0.6)]" : "text-soft hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d={c.icon} />
                    </svg>
                    {c.label}
                  </button>
                );
              })}
            </nav>

            {recorder.recording && !micConfirms ? (
              <section aria-live="polite" className="surface min-h-56 border-saffron/30 p-7">
                <p className="eyebrow text-saffron">Listening</p>
                <p lang="hi" className="mt-4 text-3xl font-bold leading-snug sm:text-4xl">
                  {captions.text || <span className="text-mute">…</span>}
                </p>
                <p className="mt-5 text-sm text-mute">
                  {!captionsOn
                    ? "Live captions are off. Your saved phrases are matched when you finish."
                    : !captions.supported
                      ? "Live captions need Chrome or Edge. Your saved phrases are still matched."
                      : (captions.problem ?? "Live captions from your browser. Awaz matches your saved voice when you finish.")}
                </p>
              </section>
            ) : result ? (
              <OutputCard
                key={`${result.tier}-${result.primary_hindi}`}
                result={result}
                selected={selected}
                onSelect={(i) => {
                  setSelected(i);
                  setStatus("choosing");
                  setConfirmMessage(null);
                }}
                status={status}
                speaking={tts.speaking}
                // The timing belongs to the whole request, so show it only for the first choice.
                elapsedMs={selected === 0 && !result.candidates[0]?.from_transcript ? elapsed : null}
                confirmMessage={confirmMessage}
                onConfirm={() => candidate && speak(candidate.hindi)}
                onCancel={reset}
                onSpeakAgain={() => candidate && speak(candidate.hindi)}
                onPresent={() => setPresenting(true)}
                onDecodeWithAi={decodeWithAi}
                onSave={saveToPhrasebook}
                saveState={saveState}
                aiAvailable={Boolean(health?.api_key_configured)}
                decoding={decoding}
                heard={heard}
                sample={sample}
                voiceConfirm={voiceConfirm}
                onSampleConfirm={confirmWithSample}
              />
            ) : (
              <section className="awaz-rise">
                <h1 className="text-[2.5rem] font-extrabold leading-[1.08] tracking-[-0.035em] sm:text-5xl xl:text-6xl">
                  Tap the mic.
                  <br />
                  <span className="text-brand">Say it your way.</span>
                </h1>
                {ready ? (
                  suggestions.length > 0 && (
                    <div className="mt-5">
                      <p className="eyebrow">Try saying</p>
                      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {suggestions.map((p) => (
                          <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-line bg-ink-900/60 px-4 py-2.5 backdrop-blur">
                            <span aria-hidden className="h-5 w-1 shrink-0 rounded-full bg-gradient-to-b from-indigo-300 to-saffron" />
                            <span lang={p.hinglish ? "hi-Latn" : "hi"} className="min-w-0 truncate text-[15px] font-medium">
                              {p.hinglish || p.hindi}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                ) : (
                  <button type="button" onClick={() => setSetupOpen(true)} className="btn-primary mt-6 min-h-14 px-8 text-base">
                    Teach Awaz your voice · 25 seconds
                  </button>
                )}
              </section>
            )}

            {samples.length > 0 && (!result || status === "spoken") && (
              <div className="flex flex-wrap items-center gap-2" aria-label="Test with a sample voice">
                <p className="eyebrow mr-1">Sample voice</p>
                {samples
                  .filter((s) => s.id !== "haan")
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={locked || recorder.recording || offline}
                      onClick={() => runSample(s)}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-indigo-400/35 bg-indigo-500/10 px-4 text-sm font-semibold text-indigo-100 transition hover:bg-indigo-500/20 disabled:opacity-40"
                    >
                      <span aria-hidden>{playing === s.id ? "♪" : "▶"}</span>
                      {playing === s.id ? "Playing…" : s.label}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-ink-950 from-60% to-transparent pb-4 pt-10 lg:pointer-events-auto lg:static lg:bg-none lg:p-0">
            <div className="pointer-events-auto mx-auto flex w-fit max-w-full flex-col items-center px-4">
              <PushToTalkButton
                label={pttLabel}
                mode={micConfirms ? "confirm" : "idle"}
                onStart={startRecording}
                onStop={finishRecording}
                recording={recorder.recording}
                elapsedMs={recorder.elapsedMs}
                level={recorder.level}
                disabled={offline || playing !== null}
                busy={busy}
                spacebar={!setupOpen && !presenting}
                failed={Boolean(recorder.error)}
              />
              {(recorder.error || error) && (
                <p role="alert" className="mt-2 max-w-sm rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-2 text-center text-sm text-amber-100">
                  {recorder.error ? RECORDER_MESSAGES[recorder.error] : error}
                </p>
              )}
              {captions.supported && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-mute" title="Captions use your browser's speech service, which sends audio online.">
                  <input
                    id="captions"
                    type="checkbox"
                    checked={captionsOn}
                    onChange={(e) => {
                      toggleCaptions(e.target.checked);
                      e.target.blur(); // keep Space for the microphone
                    }}
                    className="accent-indigo-500"
                  />
                  Live captions (uses your browser’s online service)
                </label>
              )}
            </div>
          </div>
        </div>

        <ol aria-label="How Awaz works" className="grid grid-cols-3 gap-2 sm:gap-4">
          {STEPS.map((s, i) => (
            <li key={s.title} aria-current={i === step ? "step" : undefined} className="min-w-0">
              <div className={`h-1 rounded-full transition-colors duration-500 ${i <= step ? "bg-gradient-to-r from-indigo-400 to-saffron" : "bg-white/10"}`} />
              <p className={`mt-2 text-sm font-semibold transition-colors ${i === step ? "text-white" : "text-mute"}`}>
                <span className="mr-2 tabular-nums text-indigo-300">{i + 1}</span>
                {s.title}
              </p>
              <p className="mt-0.5 hidden text-xs text-mute sm:block [@media(max-height:760px)]:hidden">{s.detail}</p>
            </li>
          ))}
        </ol>
      </main>

      {presenting && candidate && (
        <Presenter hindi={candidate.hindi} hinglish={candidate.hinglish} onSpeak={() => speak(candidate.hindi)} onClose={closePresenter} />
      )}

      <EnrollmentModal
        open={setupOpen}
        canClose
        onClose={() => {
          setSetupOpen(false);
          refresh();
        }}
        onChanged={refresh}
      />
    </>
  );
}
