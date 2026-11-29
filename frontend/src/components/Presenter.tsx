"use client";

import { useEffect, useRef } from "react";

/** Full-screen card to turn toward a doctor or shopkeeper. */
export function Presenter({
  hindi,
  hinglish,
  onSpeak,
  onClose,
}: {
  hindi: string;
  hinglish: string;
  onSpeak: () => void;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    close.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Sentence in large text" className="awaz-rise fixed inset-0 z-50 flex flex-col items-center justify-center gap-10 overflow-y-auto bg-paper px-6 py-10 text-center text-ink-950">
      <p lang="hi" className="max-w-6xl text-balance text-[clamp(3rem,7.5vw,6.5rem)] font-extrabold leading-[1.3]">
        {hindi}
      </p>
      {hinglish && <p className="text-2xl font-medium text-ink-700">{hinglish}</p>}
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={onSpeak} className="btn-primary px-8">
          Speak again
        </button>
        <button ref={close} type="button" onClick={onClose} className="min-h-12 rounded-2xl border border-ink-950/20 px-8 font-semibold hover:bg-ink-950/5">
          Close
        </button>
      </div>
    </div>
  );
}
