"use client";

import { useEffect, useRef } from "react";

export type LegalPage = "privacy" | "terms";

const PAGES: Record<LegalPage, { title: string; sections: [string, string][] }> = {
  privacy: {
    title: "Privacy policy",
    sections: [
      [
        "What is saved",
        "Recordings you make in My voice, and their phrases, are saved on the computer that runs Awaz. They stay until you reset them or delete the app's data.",
      ],
      [
        "What is not saved",
        "Sentences you speak are matched and then discarded, unless you choose to save one to your phrasebook. Awaz has no accounts, analytics or cookies. Your browser remembers only whether live captions are on.",
      ],
      [
        "Live captions",
        "Live captions are on at first. They send your voice to your browser's online speech service (Google in Chrome, Microsoft in Edge). Untick Live captions to stop this.",
      ],
      [
        "Spoken Hindi",
        "Your browser reads the sentence aloud. Some browser voices work online and send the text to their provider.",
      ],
      [
        "AI for new sentences",
        "This is off unless the person running Awaz adds a Gemini API key. When on, a new sentence and up to three saved recordings, with their text, are sent to Google.",
      ],
      ["Shared computers", "There is no sign-in. Anyone using this app on this computer can see, change and delete the saved phrases."],
    ],
  },
  terms: {
    title: "Terms of use",
    sections: [
      ["A prototype", "Awaz is a hackathon prototype. It is provided as it is, without any warranty, and it may stop working or lose data."],
      [
        "Not a medical device",
        "Do not rely on Awaz for medical decisions or emergencies. In an emergency in India, call 112 or ask someone nearby for help.",
      ],
      ["Check before you confirm", "Awaz can understand you wrongly. Read the sentence before you let it speak."],
      ["Whose voice", "Record your own voice, or another person's only with their permission."],
    ],
  },
};

/** Privacy policy and terms, kept on the same screen. */
export function LegalDialog({ page, onClose }: { page: LegalPage; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const { title, sections } = PAGES[page];

  useEffect(() => {
    close.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neel/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-title"
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-[32px] bg-paper shadow-card"
      >
        <div className="flex items-center justify-between gap-4 bg-neel px-6 py-3 text-malai">
          <h2 id="legal-title" className="headline text-3xl">
            {title}
          </h2>
          <button ref={close} type="button" onClick={onClose} className="inline-flex min-h-14 items-center rounded-full bg-malai px-6 font-semibold text-neel">
            Close
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">
          {sections.map(([heading, text]) => (
            <section key={heading} className="mb-4">
              <h3 className="font-bold text-neel">{heading}</h3>
              <p className="mt-1 max-w-prose leading-relaxed">{text}</p>
            </section>
          ))}
          <p className="text-sm text-muted">Last updated 30 November 2026.</p>
        </div>
      </div>
    </div>
  );
}
