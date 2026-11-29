"use client";

import type { InterpretResult } from "@/lib/api";

const BADGES: Record<InterpretResult["tier"], { text: string; dot: string; className: string }> = {
  local: { text: "Matched on this device", dot: "bg-emerald-400", className: "border-emerald-400/25 text-emerald-200" },
  ai: { text: "AI · open speech", dot: "bg-violet-400", className: "border-violet-400/30 text-violet-200" },
  no_key: { text: "Best guess", dot: "bg-amber-400", className: "border-amber-400/30 text-amber-200" },
  ai_error: { text: "Best guess", dot: "bg-amber-400", className: "border-amber-400/30 text-amber-200" },
};

export type OutputStatus = "choosing" | "checking" | "spoken";

function ConfidenceRing({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color = pct >= 70 ? "#34d399" : pct >= 45 ? "#fbbf24" : "#f87171";
  return (
    <div className="flex items-center gap-2" title={`Confidence ${pct}%`}>
      <svg aria-hidden viewBox="0 0 36 36" className="h-8 w-8 -rotate-90" fill="none" strokeWidth="4">
        <circle cx="18" cy="18" r="15" stroke="rgb(255 255 255 / 0.1)" />
        <circle cx="18" cy="18" r="15" stroke={color} strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.max(4, pct)} 100`} />
      </svg>
      <span className="text-sm tabular-nums text-soft">
        {pct}% <span className="hidden text-mute sm:inline">match</span>
      </span>
    </div>
  );
}

export function OutputCard({
  result,
  selected,
  onSelect,
  status,
  speaking,
  elapsedMs,
  confirmMessage,
  onConfirm,
  onCancel,
  onSpeakAgain,
  onPresent,
  onDecodeWithAi,
  onSave,
  saveState,
  aiAvailable,
  decoding,
  heard,
  sample,
  voiceConfirm,
  onSampleConfirm,
}: {
  /** What was said: live captions, or the script of a sample clip. */
  heard: { text: string; label: string } | null;
  /** The result came from the sample voice. */
  sample: boolean;
  /** A "Haan" has been recorded, so the user can confirm by voice. */
  voiceConfirm: boolean;
  onSampleConfirm: () => void;
  result: InterpretResult;
  selected: number;
  onSelect: (index: number) => void;
  status: OutputStatus;
  speaking: boolean;
  elapsedMs: number | null;
  confirmMessage: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onSpeakAgain: () => void;
  onPresent: () => void;
  onDecodeWithAi: () => void;
  onSave: () => void;
  saveState: "idle" | "saving" | "saved" | "error";
  aiAvailable: boolean;
  decoding: boolean;
}) {
  const candidate = result.candidates[selected];
  const badge = BADGES[result.tier];
  const guessing = result.tier === "no_key" || result.tier === "ai_error";
  const spoken = status === "spoken";
  const fromTranscript = Boolean(candidate?.from_transcript);
  const heardLine = heard && (
    <p className="mt-3 rounded-xl bg-white/[0.04] px-3 py-2 text-sm text-soft">
      <span className="eyebrow mr-2">{heard.label}</span>
      <span lang="hi">{heard.text}</span>
    </p>
  );

  return (
    <section aria-live="polite" className={`surface awaz-rise relative overflow-hidden p-5 transition-colors duration-500 sm:px-7 sm:py-5 ${spoken ? "border-emerald-400/35" : ""}`}>
      {/* Accent wash in the corner, coloured by state */}
      <div
        aria-hidden
        className={`pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl ${
          spoken ? "bg-emerald-500/20" : guessing ? "bg-amber-500/10" : "bg-indigo-500/25"
        }`}
      />

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`chip ${badge.className}`}>
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
            {fromTranscript ? "From the transcript" : badge.text}
          </span>
          {elapsedMs !== null && <span className="chip tabular-nums">{Math.round(elapsedMs)} ms</span>}
          {sample && <span className="chip">Sample voice</span>}
        </div>
        {!fromTranscript && result.tier !== "ai_error" && result.confidence > 0 && <ConfidenceRing value={result.confidence} />}
      </div>

      {result.notice && !fromTranscript && (
        <p className="relative mt-4 rounded-2xl border border-amber-400/15 bg-amber-500/[0.07] px-4 py-3 text-sm leading-relaxed text-amber-100/90">
          {result.notice}
        </p>
      )}

      {candidate ? (
        <div className="relative">
          <p lang="hi" className="mt-3 text-[2.5rem] font-extrabold leading-[1.28] tracking-tight text-white sm:text-5xl sm:leading-[1.25]">
            {candidate.hindi}
          </p>
          {candidate.hinglish && <p className="mt-1 text-xl font-medium text-indigo-200">{candidate.hinglish}</p>}
          {heardLine}

          {!spoken ? (
            <div className="mt-4 flex items-center gap-4 rounded-2xl border border-emerald-400/25 bg-gradient-to-r from-emerald-500/15 to-emerald-500/[0.03] p-3">
              <div className="grid h-12 min-w-16 shrink-0 place-items-center rounded-xl bg-emerald-500 px-3 text-lg font-extrabold text-emerald-950">
                {status === "checking" ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-950/25 border-t-emerald-950" />
                ) : (
                  "Haan"
                )}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-emerald-50">
                  {status === "checking"
                    ? "Listening for “Haan”…"
                    : sample || voiceConfirm
                      ? "Say “Haan” to speak it aloud"
                      : "Confirm to speak it aloud"}
                </p>
                <p className={`text-sm ${confirmMessage ? "text-amber-200" : "text-emerald-200/70"}`}>
                  {confirmMessage ??
                    (sample
                      ? "Play the sample “Haan” below."
                      : voiceConfirm
                        ? "Tap the green microphone, say it, then tap again."
                        : "Record your “Haan” in My voice to confirm by speaking.")}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-5 flex items-center gap-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.07] p-4">
              <div aria-hidden className={`flex h-10 w-16 shrink-0 items-center justify-center gap-1 ${speaking ? "awaz-wave" : ""}`}>
                {[0.45, 0.75, 1, 0.65, 0.85, 0.4].map((h, i) => (
                  <span key={i} className="w-1.5 rounded-full bg-emerald-400" style={{ height: `${h * 40}px`, animationDelay: `${i * 0.1}s` }} />
                ))}
              </div>
              <p className="font-semibold text-emerald-50">{speaking ? "Speaking in Hindi…" : "Spoken aloud"}</p>
            </div>
          )}

          {result.candidates.length > 1 && !spoken && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <p className="eyebrow mr-1">{guessing ? "Other close phrases" : "Or did you mean"}</p>
              {result.candidates
                .map((c, i) => ({ c, i }))
                .filter(({ i }) => i !== selected)
                .slice(0, 2)
                .map(({ c, i }) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onSelect(i)}
                    lang={c.hinglish ? "hi-Latn" : "hi"}
                    className="rounded-full border border-line bg-white/[0.03] px-4 py-2 text-sm font-medium text-soft transition hover:border-indigo-400/50 hover:bg-indigo-500/10 hover:text-white"
                  >
                    {c.hinglish || c.hindi}
                    {c.from_transcript && " (transcript)"}
                  </button>
                ))}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {spoken ? (
              <>
                <button type="button" onClick={onSpeakAgain} className="btn-confirm">
                  <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                    <path d="M3 10v4h4l5 4V6L7 10H3Zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4Z" />
                  </svg>
                  Speak again
                </button>
                <button type="button" onClick={onPresent} className="btn-primary">
                  <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                  </svg>
                  Show full screen
                </button>
              </>
            ) : (
              <>
                {sample && (
                  <button type="button" onClick={onSampleConfirm} disabled={status === "checking"} className="btn-confirm">
                    ▶ Play sample “Haan”
                  </button>
                )}
                <button type="button" onClick={onConfirm} disabled={status === "checking"} className="btn-secondary">
                  Tap to confirm
                </button>
              </>
            )}
            <button type="button" onClick={onCancel} className="btn-ghost">
              {spoken ? "New sentence" : "Cancel"}
            </button>
            <div className="flex-1" />
            {aiAvailable && result.tier !== "ai" && (
              <button type="button" onClick={onDecodeWithAi} disabled={decoding} className="btn-ai">
                {decoding ? "Decoding…" : "Not this? Use AI"}
              </button>
            )}
            {result.tier === "ai" && !sample && (
              <button type="button" onClick={onSave} disabled={saveState === "saving" || saveState === "saved"} className="btn-secondary">
                {saveState === "saved"
                  ? "✓ Saved to phrasebook"
                  : saveState === "saving"
                    ? "Saving…"
                    : saveState === "error"
                      ? "Save failed · retry"
                      : "+ Save to phrasebook"}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          {heardLine}
          <p className="my-5 text-lg font-semibold">No saved phrase to compare with yet. Teach Awaz your voice in My voice.</p>
          <button type="button" onClick={onCancel} className="btn-secondary">
            Try again
          </button>
        </div>
      )}
    </section>
  );
}
