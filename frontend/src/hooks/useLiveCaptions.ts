"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// The parts of the Web Speech API used here (not in TypeScript's DOM types).
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** How long to wait for the last words after the button is released. */
const SETTLE_MS = 1500;

/**
 * Live Hindi captions from the browser's speech service (Chrome and Edge, online).
 * They run beside the recorder and are never required: any failure just means no caption.
 */
export function useLiveCaptions() {
  const [supported, setSupported] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const active = useRef<{ recognition: Recognition; done: Promise<string> } | null>(null);

  useEffect(() => {
    setSupported(recognitionClass() !== null);
    return () => active.current?.recognition.abort();
  }, []);

  const start = useCallback(() => {
    const Class = recognitionClass();
    active.current?.recognition.abort();
    active.current = null;
    setText("");
    setProblem(null);
    if (!Class) return;

    const recognition = new Class();
    recognition.lang = "hi-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    let latest = "";
    const done = new Promise<string>((resolve) => {
      recognition.onend = () => resolve(latest);
    });
    recognition.onresult = (event) => {
      latest = Array.from(event.results, (r) => r[0].transcript).join(" ").replace(/\s+/g, " ").trim();
      setText(latest);
    };
    recognition.onerror = (event) => {
      if (event.error === "network") setProblem("Live captions need internet. Saved phrases still work.");
      else if (event.error === "not-allowed" || event.error === "service-not-allowed")
        setProblem("Live captions are blocked in this browser.");
    };
    try {
      recognition.start();
      active.current = { recognition, done };
    } catch {
      setProblem("Live captions could not start.");
    }
  }, []);

  /** Resolves with everything heard, or an empty string. */
  const stop = useCallback((): Promise<string> => {
    const session = active.current;
    active.current = null;
    if (!session) return Promise.resolve("");
    session.recognition.stop();
    const timeout = new Promise<string>((resolve) => window.setTimeout(() => resolve(""), SETTLE_MS));
    return Promise.race([session.done, timeout]);
  }, []);

  return { supported, text, problem, start, stop };
}
