"use client";

import type { InterpretResult, Learning } from "@/lib/api";
import { hasDevanagari, inEnglish, romanize } from "@/lib/romanize";
import { Icon, type IconName } from "./Icon";

const BADGES: Record<InterpretResult["tier"], { text: string; icon: IconName; className: string }> = {
  local: { text: "Local Instant", icon: "on-device", className: "bg-home" },
  ai: { text: "AI, open speech", icon: "phrases", className: "bg-hospital" },
  no_key: { text: "Best guess", icon: "phrases", className: "bg-shop" },
  ai_error: { text: "Best guess", icon: "phrases", className: "bg-shop" },
};

export type OutputStatus = "choosing" | "checking" | "spoken";

export function OutputCard({
  result,
  selected,
  onSelect,
  status,
  speaking,
  elapsedMs,
  onConfirm,
  onCancel,
  onSpeakAgain,
  onPresent,
  onDecodeWithAi,
  learning,
  onUndoLearn,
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
  onConfirm: () => void;
  onCancel: () => void;
  onSpeakAgain: () => void;
  onPresent: () => void;
  onDecodeWithAi: () => void;
  learning: Learning | null;
  onUndoLearn: () => void;
  aiAvailable: boolean;
  decoding: boolean;
}) {
  const candidate = result.candidates[selected];
  const badge = BADGES[result.tier];
  const guessing = result.tier === "no_key" || result.tier === "ai_error";
  const spoken = status === "spoken";
  const fromTranscript = Boolean(candidate?.from_transcript);
  const next = result.candidates.length > 1 ? (selected + 1) % result.candidates.length : null;
  const heardLine = heard && (
    <p className="mt-2 text-sm text-muted">
      <span className="mr-2 font-semibold">{heard.label}:</span>
      <span lang="hi-Latn">{romanize(heard.text)}</span>
    </p>
  );

  return (
    <div className="flex flex-col gap-4">
      <section aria-live="polite" className="card p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`tag ${badge.className}`}>
            <Icon name={badge.icon} className="h-4 w-4" />
            {fromTranscript ? "From the transcript" : badge.text}
          </span>
          {elapsedMs !== null && <span className="tag bg-malai tabular-nums">{Math.round(elapsedMs)} ms</span>}
          {sample && <span className="tag bg-malai">Sample voice</span>}
          {!fromTranscript && result.tier !== "ai_error" && result.confidence > 0 && (
            <span className="ml-auto text-sm font-semibold tabular-nums text-muted">{Math.round(result.confidence * 100)}% match</span>
          )}
        </div>

        {candidate ? (
          <>
            {guessing && !spoken && (
              <p className="mt-3 text-base font-bold text-kesar-ink">Did you mean this?</p>
            )}
            <p lang="hi-Latn" className="headline mt-3 text-[2.5rem] leading-[1.2] text-ink sm:text-[3.25rem] sm:leading-[1.2]">
              {inEnglish(candidate)}
            </p>
            {hasDevanagari(candidate.hindi) && (
              <p lang="hi" className="mt-1 text-xl leading-relaxed text-muted">
                {candidate.hindi}
              </p>
            )}
            {heardLine}
            {result.notice && !fromTranscript && <p className="mt-3 rounded-xl bg-malai px-4 py-2 text-sm">{result.notice}</p>}
            {spoken && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <p className="tag bg-home">
                  <Icon name="listen" className="h-4 w-4" />
                  {speaking ? "Speaking in Hindi…" : "Spoken aloud"}
                </p>
                {learning?.state === "saving" && <p className="tag bg-malai">Saving to My voice…</p>}
                {learning?.state === "saved" && (
                  <p className="tag bg-hospital">
                    <Icon name="save" className="h-4 w-4" />
                    {learning.result.created
                      ? "Learned: added to My voice"
                      : learning.result.takes_count > 2
                        ? `Learned: extra recording for “${learning.label}”`
                        : `Learned: recording ${learning.result.takes_count} of 2 for “${learning.label}”`}
                    <button type="button" onClick={onUndoLearn} className="ml-1 min-h-8 font-bold text-mor underline underline-offset-4">
                      Undo
                    </button>
                  </p>
                )}
                {learning?.state === "undone" && <p className="tag bg-malai">Not learned</p>}
                {learning?.state === "error" && <p className="tag bg-shop text-kesar-ink">{learning.message}</p>}
              </div>
            )}
            {!spoken && !voiceConfirm && !sample && (
              <p className="mt-3 text-sm font-semibold text-kesar-ink">Record your “Haan” in My voice to confirm by speaking.</p>
            )}
          </>
        ) : (
          <>
            {heardLine}
            <p className="mt-4 text-lg font-semibold">No saved phrase to compare with yet. Teach Awaz your voice in My voice.</p>
          </>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {candidate && spoken && (
          <>
            <button type="button" onClick={onSpeakAgain} className="btn-primary !px-4 !text-sm">
              <Icon name="listen" />
              Speak again
            </button>
            <button type="button" onClick={onPresent} className="btn-outline !px-4 !text-sm">
              <Icon name="phrases" />
              Show full screen
            </button>
          </>
        )}
        {candidate && !spoken && (
          <>
            {sample && (
              <button type="button" onClick={onSampleConfirm} disabled={status === "checking"} className="btn-confirm !px-4 !text-sm">
                <Icon name="confirm" />
                Play sample “Haan”
              </button>
            )}
            <button type="button" onClick={onConfirm} disabled={status === "checking"} className="btn-outline !px-4 !text-sm">
              <Icon name="confirm" />
              Tap to confirm
            </button>
            {next !== null && (
              <button
                type="button"
                onClick={() => onSelect(next)}
                title={`Next: ${inEnglish(result.candidates[next])}`}
                className="btn-outline !px-4 !text-sm"
              >
                <Icon name="switch" />
                Another
              </button>
            )}
          </>
        )}
        <button type="button" onClick={onCancel} className="btn-outline !px-4 !text-sm">
          <Icon name="cancel" />
          {spoken ? "New sentence" : candidate ? "Cancel" : "Try again"}
        </button>
        {candidate && aiAvailable && result.tier !== "ai" && (
          <button type="button" onClick={onDecodeWithAi} disabled={decoding} className="btn-outline !px-4 !text-sm">
            {decoding ? "Decoding…" : "Not this? Use AI"}
          </button>
        )}
      </div>
    </div>
  );
}
