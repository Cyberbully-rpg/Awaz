"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Context, type Phrase } from "@/lib/api";
import { inEnglish } from "@/lib/romanize";
import { RECORDER_MESSAGES, useWavRecorder } from "@/hooks/useWavRecorder";
import { Bars } from "./Bars";
import { Icon } from "./Icon";
import { PushToTalkButton } from "./PushToTalkButton";

const MIN_PHRASES = 3;
const CONTEXT_LABELS: Record<Context, string> = { hospital: "Hospital", shop: "Shop", home: "Home" };
const DEVANAGARI = /[ऀ-ॿ]/;

// Phrases are shown in English letters. `hindi` is what gets spoken aloud.
const labelOf = (p: Phrase) => (p.is_confirm ? "Haan" : inEnglish(p));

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
  learnOn,
  onLearnChange,
}: {
  open: boolean;
  canClose: boolean;
  onClose: () => void;
  onChanged: () => void;
  /** Whether confirmed sentences are saved as recordings. */
  learnOn: boolean;
  onLearnChange: (on: boolean) => void;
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
      const created = await api.savePhrase({ hindi: "नया वाक्य", hinglish: "New phrase", context: "home" });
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

  // Phrases the user added or Awaz learned can be removed; built-in ones only reset.
  const remove = async (phrase: Phrase) => {
    if (!window.confirm(`Remove “${labelOf(phrase)}” and its recordings?`)) return;
    try {
      await api.deletePhrase(phrase.id);
      await load();
      onChanged();
    } catch (e) {
      setMessage({ text: (e as Error).message, tone: "error" });
    }
  };

  const takeLabel = active
    ? active.takes_count >= 2
      ? "Record again"
      : `Say it · take ${active.takes_count + 1} of 2`
    : "";
  const steps = MIN_PHRASES + 1;

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-neel/70 sm:items-center sm:p-6">
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="enroll-title"
        className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden bg-malai shadow-card outline-none sm:rounded-[32px]"
      >
        <header className="flex flex-wrap items-center justify-between gap-4 bg-neel px-6 py-4 text-malai">
          <div>
            <h2 id="enroll-title" className="headline text-3xl leading-tight">
              My voice <span className="text-xl text-jal">Teach Awaz your voice</span>
            </h2>
            <p className="mt-1 text-sm">Say “Haan” and at least three phrases in Hindi, twice each.</p>
          </div>
          <div className="flex items-center gap-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Bars height={28} lit={Math.min(3, progress)} />
              {progress} of {steps} done
            </p>
            <button
              type="button"
              onClick={onClose}
              disabled={!canClose && !ready}
              className="inline-flex min-h-14 items-center gap-2 rounded-full bg-malai px-6 font-semibold text-neel disabled:opacity-50"
            >
              <Icon name={ready ? "speak" : "cancel"} />
              {ready ? "Start speaking" : "Close"}
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[1fr_340px] md:overflow-hidden">
          <ul className="space-y-2 p-4 md:overflow-y-auto">
            {phrases.map((p) => {
              const selected = p.id === activeId;
              const done = p.takes_count >= 2;
              return (
                <li key={p.id}>
                  <div
                    onClick={() => setActiveId(p.id)}
                    className={`flex cursor-pointer items-center gap-3 rounded-[20px] border-2 bg-paper px-4 py-2 ${
                      selected ? "border-neel" : "border-transparent"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      {p.is_confirm ? (
                        <p className="flex min-h-10 items-baseline gap-2">
                          <span className="text-xl font-bold">Haan</span>
                          <span className="text-sm text-muted">Your confirm word, required</span>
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
                          className="w-full truncate rounded-xl bg-transparent text-lg"
                        />
                      )}
                      {!p.is_confirm && <p className="text-sm text-muted">{CONTEXT_LABELS[p.context]}</p>}
                    </div>
                    <span className={`tag shrink-0 tabular-nums ${done ? "bg-home text-confirm" : "bg-malai text-muted"}`}>
                      {done && <Icon name="confirm" className="h-4 w-4" />}
                      {done ? (p.takes_count > 2 ? `Recorded · ${p.takes_count} clips` : "Recorded") : `${p.takes_count} of 2`}
                    </span>
                    {p.takes_count > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          reset(p);
                        }}
                        className="min-h-14 shrink-0 px-2 text-sm font-semibold text-mor underline underline-offset-4"
                      >
                        Reset
                      </button>
                    )}
                    {p.id.startsWith("c") && !p.is_confirm && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(p);
                        }}
                        className="min-h-14 shrink-0 px-2 text-sm font-semibold text-kesar-ink underline underline-offset-4"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
            <li>
              <button type="button" onClick={addPhrase} className="btn-outline w-full">
                <Icon name="save" />
                Add your own phrase
              </button>
            </li>
            <li>
              <label className="flex min-h-14 items-start gap-3 rounded-[20px] bg-paper px-4 py-3">
                <input
                  id="learn"
                  type="checkbox"
                  checked={learnOn}
                  onChange={(e) => onLearnChange(e.target.checked)}
                  className="mt-1 h-5 w-5 shrink-0 accent-neel"
                />
                <span>
                  <span className="block font-semibold">Learn from sentences I confirm</span>
                  <span className="block text-sm text-muted">
                    Keeps the recording on this machine, so the sentence matches offline next time. You can undo each one.
                  </span>
                </span>
              </label>
            </li>
          </ul>

          <aside className="sticky bottom-0 flex flex-col items-center justify-center gap-2 border-t-2 border-malai-deep bg-paper px-6 py-5 md:static md:overflow-y-auto md:border-l-2 md:border-t-0">
            {active ? (
              <>
                <div className="text-center">
                  <p className="text-sm font-semibold text-muted">Now recording</p>
                  <p lang={active.hinglish ? "hi-Latn" : "hi"} className="mt-1 text-2xl font-bold leading-snug text-neel">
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
              <p className="text-muted">Select a phrase to record.</p>
            )}
            <p
              role="status"
              className={`min-h-5 text-center text-sm font-semibold ${
                recorder.error || message?.tone === "error" ? "text-kesar-ink" : "text-confirm"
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
