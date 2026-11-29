"use client";

import { useEffect, useRef } from "react";
import { Bars } from "./Bars";
import { Icon } from "./Icon";
import { hasDevanagari, inEnglish } from "@/lib/romanize";

/** Full-screen card to turn toward a doctor or shopkeeper, after the brand's confirm screen. */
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
    <div role="dialog" aria-modal="true" aria-label="Sentence in large text" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 overflow-y-auto bg-paper px-6 py-10 text-center">
      <p lang="hi-Latn" className="headline max-w-6xl text-balance text-[clamp(3rem,7vw,6rem)] leading-[1.15] text-neel">
        {inEnglish({ hindi, hinglish })}
      </p>
      {hasDevanagari(hindi) && (
        <p lang="hi" className="max-w-5xl text-balance text-[clamp(1.75rem,3vw,2.5rem)] leading-relaxed text-muted">
          {hindi}
        </p>
      )}
      <div className="flex items-center gap-8">
        <Bars height={64} className="bg-mor" />
        <button type="button" onClick={onSpeak} aria-label="Speak again" className="grid h-32 w-32 place-items-center rounded-full bg-mor text-paper shadow-[0_0_0_14px_rgb(11_127_117/0.18)]">
          <Icon name="listen" className="h-14 w-14" />
        </button>
        <Bars height={64} mirror className="bg-mor" />
      </div>
      <p className="text-xl font-bold">Tap to hear it again</p>
      <button ref={close} type="button" onClick={onClose} className="btn-outline">
        <Icon name="cancel" />
        Close
      </button>
    </div>
  );
}
