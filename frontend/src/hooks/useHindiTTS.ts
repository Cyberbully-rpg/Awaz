"use client";

import { useCallback, useEffect, useState } from "react";

function pickHindiVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const hindi = voices.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith("hi"));
  // Prefer voices installed on the device so speech works offline.
  return hindi.find((v) => v.localService) ?? hindi[0] ?? null;
}

/** Speaks Hindi with the browser's built-in speech synthesis. No API key. */
export function useHindiTTS() {
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(true);
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }
    const update = () => setVoice(pickHindiVoice());
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", update);
      window.speechSynthesis.cancel();
    };
  }, []);

  const speak = useCallback((text: string) => {
    if (!("speechSynthesis" in window) || !text) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "hi-IN";
    utterance.rate = 0.92;
    utterance.volume = 1;
    const chosen = pickHindiVoice();
    if (chosen) utterance.voice = chosen;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    synth.speak(utterance);
  }, []);

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }, []);

  return { speak, stop, speaking, supported, hasHindiVoice: voice !== null, voiceIsLocal: voice?.localService ?? false };
}
