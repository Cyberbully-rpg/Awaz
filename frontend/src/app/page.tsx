"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiKeyBanner } from "@/components/ApiKeyBanner";
import { Bars } from "@/components/Bars";
import { Icon } from "@/components/Icon";
import { LegalDialog, type LegalPage } from "@/components/LegalDialog";
import { Logo } from "@/components/Logo";
import { EnrollmentModal } from "@/components/EnrollmentModal";
import { OutputCard, type OutputStatus } from "@/components/OutputCard";
import { Presenter } from "@/components/Presenter";
import { PushToTalkButton } from "@/components/PushToTalkButton";
import { useHindiTTS } from "@/hooks/useHindiTTS";
import { useLiveCaptions } from "@/hooks/useLiveCaptions";
import { RECORDER_MESSAGES, useWavRecorder } from "@/hooks/useWavRecorder";
import { inEnglish, romanize } from "@/lib/romanize";
import { api, type Candidate, type Context, type Health, type InterpretResult, type Learning, type Phrase, type Sample } from "@/lib/api";

const CONTEXTS: { id: Context; label: string; tint: string }[] = [
  { id: "hospital", label: "Hospital", tint: "bg-hospital" },
  { id: "shop", label: "Shop", tint: "bg-shop" },
  { id: "home", label: "Home", tint: "bg-home" },
];

const STEPS = ["Speak", "Say “Haan”", "Be heard"];

const CONFIRM_FAILURES: Record<string, string> = {
  length: "That didn't sound like your “Haan”. Say just “Haan” and try again, or tap Confirm.",
  distance: "That didn't sound like your “Haan”. Try again, or tap Confirm.",
  closer_to_phrase: "That sounded like a phrase, not “Haan”. Try again, or tap Confirm.",
  not_enrolled: "Record your “Haan” in My voice first, or tap Confirm.",
};

const CAPTIONS_KEY = "awaz-captions";
const LEARN_KEY = "awaz-learn";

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
  const [legal, setLegal] = useState<LegalPage | null>(null);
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
  const [learning, setLearning] = useState<Learning | null>(null);
  const [learnOn, setLearnOn] = useState(true);
  // Ignores a learning reply that arrives after the user has moved on.
  const learnToken = useRef(0);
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
      setLearnOn(localStorage.getItem(LEARN_KEY) !== "off");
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

  const toggleLearn = (on: boolean) => {
    setLearnOn(on);
    try {
      localStorage.setItem(LEARN_KEY, on ? "on" : "off");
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
  const suggestions = [...learned].sort((a, b) => Number(b.context === context) - Number(a.context === context)).slice(0, 3);
  const locked = busy || playing !== null;

  const showResult = (r: InterpretResult, ms: number) => {
    setResult(r);
    setElapsed(ms);
    setSelected(0);
    setStatus("choosing");
    setConfirmMessage(null);
    setLearning(null);
    learnToken.current += 1;
  };

  const speak = (text: string) => {
    tts.speak(text);
    setStatus("spoken");
    setConfirmMessage(null);
  };

  /**
   * Keeps the recording of a sentence the user just confirmed, so it matches
   * offline next time: an extra recording for a saved phrase, or a new phrase.
   */
  const learnFrom = async (chosen: Candidate) => {
    const clip = lastClip.current;
    if (!learnOn || sample || !clip) return;
    const token = learnToken.current;
    setLearning({ state: "saving" });
    try {
      const target = chosen.phrase_id
        ? { phraseId: chosen.phrase_id }
        : { hindi: chosen.hindi, hinglish: chosen.hinglish || romanize(chosen.hindi) };
      const learned = await api.learn(clip, context, target);
      if (token === learnToken.current) setLearning({ state: "saved", result: learned, label: inEnglish(chosen) });
      refresh();
    } catch (e) {
      if (token === learnToken.current) setLearning({ state: "error", message: (e as Error).message });
    }
  };

  const undoLearn = async () => {
    if (learning?.state !== "saved") return;
    const { phrase_id, take, created } = learning.result;
    try {
      await (created ? api.deletePhrase(phrase_id) : api.deleteTake(phrase_id, take));
      setLearning({ state: "undone" });
      refresh();
    } catch (e) {
      setLearning({ state: "error", message: (e as Error).message });
    }
  };

  /** The user confirmed this sentence: say it, then learn from it. */
  const confirmAndSpeak = (chosen: Candidate) => {
    speak(chosen.hindi);
    void learnFrom(chosen);
  };

  const applyVerdict = (verdict: Awaited<ReturnType<typeof api.confirm>>, chosen: Candidate) => {
    if (verdict.confirmed) confirmAndSpeak(chosen);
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
        applyVerdict(await api.confirm(blob), candidate);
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
      applyVerdict(await api.confirm(clip, true), candidate);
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

  const reset = () => {
    tts.stop();
    setResult(null);
    setStatus("choosing");
    setConfirmMessage(null);
  };

  const closePresenter = useCallback(() => setPresenting(false), []);
  const closeLegal = useCallback(() => setLegal(null), []);

  const micMode = status === "spoken" && tts.speaking ? "speaking" : micConfirms ? "confirm" : "idle";
  const pttLabel = { confirm: "Say “Haan”", speaking: "Speaking", idle: "Tap to speak" }[micMode];

  return (
    <>
      <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col px-5 pb-6 pt-4 lg:max-w-6xl lg:px-8">
        <header className="flex items-center justify-between gap-3">
          <Logo />
          <button type="button" onClick={() => setSetupOpen(true)} className="btn-outline shrink-0 whitespace-nowrap">
            <Icon name="my-voice" />
            <span className="sr-only sm:not-sr-only">My voice</span>
            {learned.length > 0 && <span className="rounded-full bg-neel px-2 py-0.5 text-xs tabular-nums text-malai">{learned.length}</span>}
          </button>
        </header>

        <div className="mt-3">
          <ApiKeyBanner health={health} offline={offline} hasHindiVoice={tts.hasHindiVoice} />
        </div>

        <div className="grid flex-1 content-center gap-5 py-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
          <div className={`flex min-w-0 flex-col gap-4 lg:order-1 ${result ? "order-1" : "order-2"}`}>
            {recorder.recording && !micConfirms ? (
              <section aria-live="polite" className="card min-h-60 p-6">
                <p className="tag bg-malai text-record">Listening</p>
                <p className="mt-4 text-[2.25rem] font-bold leading-[1.3]">
                  {captions.text ? romanize(captions.text) : <span className="text-muted">…</span>}
                </p>
                <p className="mt-4 text-sm text-muted">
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
                onConfirm={() => candidate && confirmAndSpeak(candidate)}
                onCancel={reset}
                onSpeakAgain={() => candidate && speak(candidate.hindi)}
                onPresent={() => setPresenting(true)}
                onDecodeWithAi={decodeWithAi}
                learning={learning}
                onUndoLearn={undoLearn}
                aiAvailable={Boolean(health?.api_key_configured)}
                decoding={decoding}
                heard={heard}
                sample={sample}
                voiceConfirm={voiceConfirm}
                onSampleConfirm={confirmWithSample}
              />
            ) : (
              <section>
                <h1 className="headline text-[3.25rem] leading-[1.1] text-neel sm:text-[4.25rem]">
                  Say it <span className="text-kesar">yourself.</span>
                </h1>
                <p className="mt-1 text-lg text-muted">Your way of speaking. Heard clearly.</p>
                {ready ? (
                  suggestions.length > 0 && (
                    <div className="card mt-3 px-5 py-2.5">
                      <h2 className="text-sm font-semibold text-muted">Try saying</h2>
                      <ul className="mt-1 divide-y-2 divide-malai">
                        {suggestions.map((p) => (
                          <li key={p.id} lang="hi-Latn" className="truncate py-1.5 text-lg font-semibold">
                            {inEnglish(p)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                ) : (
                  <button type="button" onClick={() => setSetupOpen(true)} className="btn-primary mt-5">
                    <Icon name="my-voice" />
                    Teach Awaz your voice
                  </button>
                )}
              </section>
            )}

            {/* The place only affects the next sentence, so it steps aside while one is reviewed. */}
            {!result && (
              <nav aria-label="Where are you?" className="grid grid-cols-3 gap-3">
                {CONTEXTS.map((c) => {
                  const active = context === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setContext(c.id)}
                      className={`flex min-h-[4.75rem] flex-col items-center justify-center rounded-[20px] border-[3px] leading-tight text-neel ${c.tint} ${
                        active ? "border-neel" : "border-transparent"
                      }`}
                    >
                      <Icon name={c.id} />
                      <span className={`mt-1 text-base ${active ? "font-bold underline underline-offset-4" : "font-semibold"}`}>{c.label}</span>
                    </button>
                  );
                })}
              </nav>
            )}

            {samples.length > 0 && (!result || status === "spoken") && (
              <div className="flex flex-wrap items-center gap-2" aria-label="Test with a sample voice">
                <p className="mr-1 text-sm font-semibold text-muted">Sample voice</p>
                {samples
                  .filter((s) => s.id !== "haan")
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={locked || recorder.recording || offline}
                      onClick={() => runSample(s)}
                      className="inline-flex min-h-14 items-center gap-2 rounded-full bg-paper px-4 text-sm font-semibold text-neel shadow-card disabled:opacity-50"
                    >
                      <Icon name="listen" className="h-5 w-5 text-mor" />
                      {playing === s.id ? "Playing…" : s.label}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className={`flex flex-col items-center lg:order-2 ${result ? "order-2" : "order-1"}`}>
            {/* One set of bars per layout: they mark progress only while the mic has none. */}
            <p className="flex min-h-8 items-center gap-3 text-sm font-semibold text-muted">
              {micMode === "idle" && !recorder.recording && <Bars height={28} lit={step + 1} />}
              Step {step + 1} of {STEPS.length}: {STEPS[step]}
            </p>
            <PushToTalkButton
              label={pttLabel}
              mode={micMode}
              onStart={startRecording}
              onStop={finishRecording}
              recording={recorder.recording}
              elapsedMs={recorder.elapsedMs}
              level={recorder.level}
              disabled={offline || playing !== null}
              busy={busy}
              spacebar={!setupOpen && !presenting && !legal}
              failed={Boolean(recorder.error)}
            />
            {(recorder.error || error || confirmMessage) && (
              <div role="alert" className="mt-3 max-w-sm rounded-[20px] bg-shop px-4 py-2 text-center text-sm font-semibold text-kesar-ink">
                <p>{recorder.error ? RECORDER_MESSAGES[recorder.error] : (error ?? confirmMessage)}</p>
              </div>
            )}
            {captions.supported && (
              <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-muted" title="Captions use your browser's speech service, which sends audio online.">
                <input
                  id="captions"
                  type="checkbox"
                  checked={captionsOn}
                  onChange={(e) => {
                    toggleCaptions(e.target.checked);
                    e.target.blur(); // keep Space for the microphone
                  }}
                  className="h-5 w-5 accent-neel"
                />
                Live captions (uses your browser’s online service)
              </label>
            )}
            <div className="flex gap-6 text-sm font-semibold text-mor">
              <button type="button" onClick={() => setLegal("privacy")} className="min-h-11 underline underline-offset-4">
                Privacy policy
              </button>
              <button type="button" onClick={() => setLegal("terms")} className="min-h-11 underline underline-offset-4">
                Terms of use
              </button>
            </div>
          </div>
        </div>
      </main>

      {presenting && candidate && (
        <Presenter hindi={candidate.hindi} hinglish={candidate.hinglish} onSpeak={() => speak(candidate.hindi)} onClose={closePresenter} />
      )}

      {legal && <LegalDialog page={legal} onClose={closeLegal} />}

      <EnrollmentModal
        open={setupOpen}
        canClose
        onClose={() => {
          setSetupOpen(false);
          refresh();
        }}
        onChanged={refresh}
        learnOn={learnOn}
        onLearnChange={toggleLearn}
      />
    </>
  );
}
