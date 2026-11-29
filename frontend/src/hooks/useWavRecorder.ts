"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const TARGET_RATE = 16000;
export const MIN_HOLD_MS = 300;
const MAX_HOLD_MS = 15000;

export type RecorderError = "permission" | "no_device" | "unsupported" | "too_short" | "too_long" | "failed";

export const RECORDER_MESSAGES: Record<RecorderError, string> = {
  permission: "Microphone permission was denied. Allow it in the browser's address bar and try again.",
  no_device: "No microphone was found. Connect one and try again.",
  unsupported: "This browser cannot record audio here. Use Chrome or Edge on http://localhost:3000.",
  too_short: "Too short. Hold the button while you speak.",
  too_long: "Too long. Keep each recording under 15 seconds.",
  failed: "Recording failed. Please try again.",
};

/** Average-and-decimate to 16 kHz. Averaging acts as a simple low-pass filter. */
function downsample(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === TARGET_RATE) return input;
  const ratio = inputRate / TARGET_RATE;
  const output = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < output.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    output[i] = sum / Math.max(1, end - start);
  }
  return output;
}

/** 16-bit PCM mono WAV with a standard 44-byte RIFF header. */
function encodeWav(samples: Float32Array, rate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function classify(error: unknown): RecorderError {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "permission";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_device";
  return "failed";
}

interface Session {
  context: AudioContext;
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  chunks: Float32Array[];
  startedAt: number;
}

/**
 * Push-to-talk recorder that produces 16 kHz mono 16-bit WAV blobs.
 * start() opens the microphone; stop() closes it and resolves with the clip,
 * or null when the hold was too short or recording failed.
 */
export function useWavRecorder() {
  const session = useRef<Session | null>(null);
  const starting = useRef<Promise<void> | null>(null);
  const cancelled = useRef(false);
  const timer = useRef<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setErrorState] = useState<RecorderError | null>(null);
  const errorRef = useRef<RecorderError | null>(null);
  const setError = useCallback((value: RecorderError | null) => {
    errorRef.current = value;
    setErrorState(value);
  }, []);

  const teardown = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    const s = session.current;
    session.current = null;
    if (s) {
      s.processor.onaudioprocess = null;
      s.processor.disconnect();
      s.source.disconnect();
      s.stream.getTracks().forEach((t) => t.stop());
      void s.context.close();
    }
    setRecording(false);
    setLevel(0);
  }, []);

  useEffect(() => teardown, [teardown]);

  const start = useCallback(async () => {
    if (session.current || starting.current) return;
    setError(null);
    cancelled.current = false;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
      setError("unsupported");
      return;
    }
    const opening = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (cancelled.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const context = new AudioContext();
        await context.resume();
        const source = context.createMediaStreamSource(stream);
        const processor = context.createScriptProcessor(4096, 1, 1);
        const chunks: Float32Array[] = [];
        processor.onaudioprocess = (event) => {
          const data = event.inputBuffer.getChannelData(0);
          chunks.push(new Float32Array(data));
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 8));
        };
        source.connect(processor);
        // Some browsers only run the processor when it reaches the destination.
        // Its output is silent because the output buffer is never written.
        processor.connect(context.destination);
        session.current = { context, stream, source, processor, chunks, startedAt: performance.now() };
        setRecording(true);
        setElapsedMs(0);
        timer.current = window.setInterval(() => {
          const s = session.current;
          if (s) setElapsedMs(performance.now() - s.startedAt);
        }, 100);
      } catch (err) {
        setError(classify(err));
        teardown();
      }
    })();
    starting.current = opening;
    await opening;
    starting.current = null;
  }, [teardown, setError]);

  const stop = useCallback(async (): Promise<Blob | null> => {
    cancelled.current = true;
    if (starting.current) await starting.current;
    const s = session.current;
    if (!s) {
      // Released before the microphone opened, unless opening failed.
      if (!errorRef.current) setError("too_short");
      return null;
    }
    const heldMs = performance.now() - s.startedAt;
    const rate = s.context.sampleRate;
    const chunks = s.chunks;
    teardown();
    if (heldMs < MIN_HOLD_MS) {
      setError("too_short");
      return null;
    }
    if (heldMs > MAX_HOLD_MS) {
      setError("too_long");
      return null;
    }
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const merged = new Float32Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    return encodeWav(downsample(merged, rate), TARGET_RATE);
  }, [teardown, setError]);

  const clearError = useCallback(() => setError(null), [setError]);
  return { start, stop, recording, elapsedMs, level, error, clearError };
}
