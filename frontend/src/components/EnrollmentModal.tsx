"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Context, type Phrase } from "@/lib/api";
import { RECORDER_MESSAGES, useWavRecorder } from "@/hooks/useWavRecorder";
import { PushToTalkButton } from "./PushToTalkButton";

const MIN_PHRASES = 3;
const CONTEXT_LABELS: Record<Context, string> = { hospital: "Hospital", shop: "Shop", home: "Home" };
const DEVANAGARI = /[ऀ-ॿ]/;

// Phrases are shown in English letters. `hindi` is what gets spoken aloud.
const labelOf = (p: Phrase) => (p.is_confirm ? "Haan" : p.hinglish || p.hindi);

function nextIncomplete(phrases: Phrase[], afterId?: string): Phrase | undefined {
  const incomplete = phrases.filter((p) => p.takes_count < 2);
  if (!afterId) return incomplete[0];
  const index = phrases.findIndex((p) => p.id === afterId);
  return incomplete.find((p) => phrases.indexOf(p) > index) ?? incomplete[0];
}

export function EnrollmentModal({
  open,
  canClose,
  onClose,
  onChanged,
}: {
  open: boolean;
  canClose: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [phrases, setPhrases] = useState<Phrase[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const recorder = useWavRecorder();
  const dialog = useRef<HTMLDivElement>(null);

  const load = async (keepActive?: string) => {
    const list = await api.phrases();
    setPhrases(list);
    setActiveId((current) => {
      const wanted = keepActive ?? current;
      if (wanted && list.some((p) => p.id === wanted)) return wanted;
      return (nextIncomplete(list) ?? list[0])?.id ?? null;
    });
    return list;
  };

  useEffect(() => {
    if (!open) return;
    load().catch((e) => setMessage({ text: e.message, tone: "error" }));
    dialog.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const active = phrases.find((p) => p.id === activeId);
  const enrolled = phrases.filter((p) => !p.is_confirm && p.takes_count >= 2).length;
  const confirmDone = phrases.some((p) => p.is_confirm && p.takes_count >= 2);
  const ready = confirmDone && enrolled >= MIN_PHRASES;
  const progress = useMemo(
    () => (confirmDone ? 1 : 0) + Math.min(enrolled, MIN_PHRASES),
    [confirmDone, enrolled],
  );

  if (!open) return null;

  const record = async () => {
    if (!active) return;
    const blob = await recorder.stop();
    if (!blob) return;
    const take = (active.takes_count >= 2 ? 1 : active.takes_count + 1) as 1 | 2;
    setBusy(true);
    try {
      if (active.takes_count >= 2) await api.resetTakes(active.id);
      const result = await api.enroll(active.id, take, blob);
      const list = await load(active.id);
      onChanged();
      if (result.takes_count >= 2) {
        const next = nextIncomplete(list, active.id);
        setMessage({ text: `Saved “${labelOf(active)}”.`, tone: "ok" });
        if (next) setActiveId(next.id);
      } else {
        setMessage({ text: "Take 1 saved. Say it once more.", tone: "ok" });
      }
    } catch (e) {
      setMessage({ text: (e as Error).message, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const saveText = async (phrase: Phrase, value: string) => {
    const text = value.trim();
    setDrafts((d) => {
      const { [phrase.id]: _, ...rest } = d;
      return rest;
    });
    if (!text || text === labelOf(phrase)) return;
    if (phrase.takes_count > 0 && !window.confirm("Changing the words deletes this phrase's recordings. Continue?")) {
      return;
    }
    try {
      const hinglish = DEVANAGARI.test(text) ? "" : text;
      await api.savePhrase({ id: phrase.id, hindi: text, hinglish, context: phrase.context });
      await load(phrase.id);
      onChanged();
    } catch (e) {
      setMessage({ text: (e as Error).message, tone: "error" });
    }
  };

  const addPhrase = async () => {
    try {
      const created = await api.savePhrase({ hindi: "नया वाक्य", hinglish: "Naya vakya", context: "home" });
      await load(created.id);
    } catch (e) {
      setMessage({ text: (e as Error).message, tone: "error" });
    }
  };

  const reset = async (phrase: Phrase) => {
    await api.resetTakes(phrase.id);
    await load(phrase.id);
    onChanged();
  };

  const takeLabel = active
    ? active.takes_count >= 2
      ? "Hold to re-record"
      : `Say it · take ${active.takes_count + 1} of 2`
    : "";
  const steps = MIN_PHRASES + 1;

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-ink-950/80 backdrop-blur-md sm:items-center sm:p-6">
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="enroll-title"
        className="awaz-rise flex max-h-full w-full max-w-5xl flex-col overflow-hidden border-line bg-ink-900 shadow-[0_40px_120px_-30px_rgb(0_0_0/0.9)] outline-none sm:rounded-[28px] sm:border"
      >
        <header className="border-b border-line px-6 pb-5 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow">Voice setup</p>
              <h2 id="enroll-title" className="mt-1 text-2xl font-semibold tracking-tight">
                Teach Awaz your voice
              </h2>
              <p className="mt-1 text-sm text-mute">
                Say <span className="text-soft">“Haan”</span> and at least three phrases in Hindi, twice each. About 25
                seconds.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={!canClose && !ready}
              className={ready ? "btn-primary shrink-0" : "btn-secondary shrink-0"}
            >
              {ready ? "Start speaking →" : canClose ? "Close" : `${progress} of ${steps} done`}
            </button>
          </div>
          <div className="mt-5 grid grid-cols-4 gap-1.5" aria-label={`Setup progress: ${progress} of ${steps}`}>
            {Array.from({ length: steps }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 rounded-full transition-colors duration-500 ${
                  i < progress ? "bg-gradient-to-r from-indigo-400 to-saffron" : "bg-white/10"
                }`}
              />
            ))}
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[1fr_340px] md:overflow-hidden">
          <ul className="space-y-1.5 p-4 md:overflow-y-auto md:p-5">
            {phrases.map((p, index) => {
              const selected = p.id === activeId;
              const done = p.takes_count >= 2;
              return (
                <li key={p.id}>
                  <div
                    onClick={() => setActiveId(p.id)}
                    className={`group flex cursor-pointer items-center gap-4 rounded-2xl border px-4 py-2 transition duration-200 ${
                      selected
                        ? "border-indigo-400/50 bg-indigo-500/[0.08] shadow-[0_0_0_4px_rgb(99_102_241/0.08)]"
                        : "border-transparent hover:border-line hover:bg-white/[0.03]"
                    }`}
                  >
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-semibold transition ${
                        done
                          ? "bg-emerald-500/15 text-emerald-300"
                          : selected
                            ? "bg-indigo-500/20 text-indigo-200"
                            : "bg-white/[0.05] text-mute"
                      }`}
                    >
                      {done ? (
                        <svg aria-label="Recorded" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                          <path d="m5 12 5 5 9-10" />
                        </svg>
                      ) : p.is_confirm ? (
                        "★"
                      ) : (
                        index
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      {p.is_confirm ? (
                        <p className="flex items-baseline gap-2">
                          <span className="text-xl font-semibold">Haan</span>
                          <span className="text-xs text-mute">Your confirm word · required</span>
                        </p>
                      ) : (
                        <input
                          lang={p.hinglish ? "hi-Latn" : "hi"}
                          aria-label="Phrase text"
                          value={drafts[p.id] ?? labelOf(p)}
                          onFocus={() => setActiveId(p.id)}
                          onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                          onBlur={(e) => saveText(p, e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                          className="w-full truncate rounded-md bg-transparent text-lg text-white outline-none focus:bg-white/[0.04]"
                        />
                      )}
                      {!p.is_confirm && (
                        <p className="mt-0.5 text-xs text-mute">
                          {CONTEXT_LABELS[p.context]}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1" aria-label={`${p.takes_count} of 2 takes`}>
                      {[0, 1].map((i) => (
                        <span key={i} className={`h-1.5 w-4 rounded-full ${i < p.takes_count ? "bg-emerald-400" : "bg-white/10"}`} />
                      ))}
                    </div>
                    {p.takes_count > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          reset(p);
                        }}
                        className="shrink-0 rounded-lg px-2 py-1 text-xs text-mute opacity-0 transition hover:bg-white/10 hover:text-white focus:opacity-100 group-hover:opacity-100"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={addPhrase}
                className="mt-1 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong px-3 py-3.5 text-sm text-mute transition hover:border-white/30 hover:text-white"
              >
                <span className="text-base">+</span> Add your own phrase
              </button>
            </li>
          </ul>

          <aside className="sticky bottom-0 flex flex-col items-center justify-center gap-4 border-t border-line bg-ink-850 bg-[radial-gradient(90%_60%_at_50%_70%,rgb(108_77_255/0.2),transparent)] px-6 py-5 md:static md:overflow-y-auto md:border-l md:border-t-0">
            {active ? (
              <>
                <div className="text-center">
                  <p className="eyebrow">Now recording</p>
                  <p
                    lang={active.hinglish ? "hi-Latn" : "hi"}
                    className="mt-3 text-3xl font-bold leading-snug tracking-tight"
                  >
                    {labelOf(active)}
                  </p>
                </div>
                <PushToTalkButton
                  size="sm"
                  label={takeLabel}
                  onStart={recorder.start}
                  onStop={record}
                  recording={recorder.recording}
                  elapsedMs={recorder.elapsedMs}
                  level={recorder.level}
                  busy={busy}
                  failed={Boolean(recorder.error)}
                />
              </>
            ) : (
              <p className="text-mute">Select a phrase to record.</p>
            )}
            <p
              role="status"
              className={`min-h-5 text-center text-sm ${
                recorder.error || message?.tone === "error" ? "text-amber-200" : "text-emerald-300"
              }`}
            >
              {recorder.error ? RECORDER_MESSAGES[recorder.error] : message?.text}
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
