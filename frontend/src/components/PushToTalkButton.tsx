"use client";

import { useEffect, useRef, useState } from "react";
import { Bars } from "./Bars";
import { Icon, type IconName } from "./Icon";

export type PttMode = "idle" | "confirm" | "speaking";
type PttState = PttMode | "recording";

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

// The brand's four mic states. Each differs in icon and label as well as colour.
const STATES: Record<PttState, { face: string; ring: string; bars: string; icon: IconName }> = {
  idle: { face: "bg-neel", ring: "shadow-[0_0_0_14px_rgb(7_57_60/0.12)]", bars: "bg-kesar", icon: "speak" },
  recording: { face: "bg-record", ring: "shadow-[0_0_0_14px_rgb(196_34_47/0.25)]", bars: "bg-record", icon: "speak" },
  confirm: { face: "bg-confirm", ring: "shadow-[0_0_0_14px_rgb(33_122_55/0.2)]", bars: "bg-confirm", icon: "confirm" },
  speaking: { face: "bg-mor", ring: "shadow-[0_0_0_14px_rgb(11_127_117/0.18)]", bars: "bg-mor", icon: "listen" },
};

/** A press shorter than this is a tap: recording stays on until the next tap. */
const TAP_MS = 350;
/** A tapped recording ends by itself before the recorder's own limit. */
const AUTO_STOP_MS = 14000;

/**
 * Tap to start and tap to finish, or hold and release: pointer (mouse, touch, pen),
 * Enter, or the Spacebar. Spacebar is ignored while typing or when `spacebar` is false.
 */
export function PushToTalkButton({
  onStart,
  onStop,
  recording,
  elapsedMs,
  level,
  disabled,
  busy,
  mode = "idle",
  label,
  size = "lg",
  spacebar = true,
  failed = false,
}: {
  failed?: boolean;
  onStart: () => void;
  onStop: () => void;
  recording: boolean;
  elapsedMs: number;
  level: number;
  disabled?: boolean;
  busy?: boolean;
  mode?: PttMode;
  /** What the button will do, shown under it. */
  label: string;
  size?: "lg" | "sm";
  spacebar?: boolean;
}) {
  const held = useRef(false);
  const handlers = useRef({ onStart, onStop });
  handlers.current = { onStart, onStop };
  const blocked = disabled || busy;

  const pressedAt = useRef(0);
  const [latched, setLatched] = useState(false);
  const latchedRef = useRef(false);
  const setLatch = (value: boolean) => {
    latchedRef.current = value;
    setLatched(value);
  };

  const finish = () => {
    if (!held.current) return;
    held.current = false;
    setLatch(false);
    handlers.current.onStop();
  };
  const press = () => {
    if (held.current) {
      if (latchedRef.current) finish(); // second tap
      return;
    }
    if (blocked) return;
    held.current = true;
    pressedAt.current = performance.now();
    handlers.current.onStart();
  };
  const release = () => {
    if (!held.current || latchedRef.current) return;
    if (performance.now() - pressedAt.current < TAP_MS) setLatch(true);
    else finish();
  };

  // The microphone failed to open: forget the press.
  useEffect(() => {
    if (!failed) return;
    held.current = false;
    setLatch(false);
  }, [failed]);

  useEffect(() => {
    if (latched && elapsedMs > AUTO_STOP_MS) finish();
  });

  useEffect(() => {
    if (!spacebar) return;
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTypingTarget(e.target)) return;
      e.preventDefault();
      if (!e.repeat) press();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTypingTarget(e.target)) return;
      e.preventDefault();
      release();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", finish);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", finish);
    };
  });

  const name: PttState = recording ? "recording" : mode;
  const state = STATES[name];
  const large = size === "lg";
  const showBars = large && name !== "idle";
  const barHeight = 72;

  return (
    <div className="flex flex-col items-center">
      <div className="flex items-center justify-center gap-6 py-4 sm:gap-8">
        {showBars && <Bars height={barHeight} level={recording ? level : undefined} className={state.bars} />}
        <div className="relative grid place-items-center">
          {recording && <span aria-hidden className="awaz-pulse absolute inset-0 rounded-full bg-record" />}
          <button
            type="button"
            aria-label={label}
            aria-pressed={recording}
            disabled={blocked}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              press();
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.repeat) press();
            }}
            onKeyUp={(e) => {
              if (e.key === "Enter") release();
            }}
            className={`relative grid touch-none select-none place-items-center rounded-full text-paper active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 ${state.face} ${state.ring} ${
              large ? "h-40 w-40 lg:h-44 lg:w-44" : "h-28 w-28"
            }`}
          >
            {busy ? (
              <span className="h-12 w-12 animate-spin rounded-full border-4 border-paper/30 border-t-paper motion-reduce:animate-none" />
            ) : (
              <Icon name={state.icon} className={large ? "h-16 w-16" : "h-11 w-11"} />
            )}
          </button>
        </div>
        {showBars && <Bars height={barHeight} mirror level={recording ? level : undefined} className={state.bars} />}
      </div>

      <p className={`headline mt-1 text-center tabular-nums text-neel ${large ? "text-3xl" : "text-xl"}`}>
        {recording ? `Listening ${(elapsedMs / 1000).toFixed(1)}s` : busy ? "Working…" : label}
      </p>
      {name === "confirm" && <p className="text-center text-sm font-semibold text-muted">Tap the mic, say it, then tap again</p>}
      {spacebar && (
        <p className="mt-1 hidden items-center gap-1.5 text-sm text-muted sm:flex">
          {recording ? (
            latched ? "Tap again to finish" : "Release when you finish"
          ) : (
            <>
              Tap or hold, or press <span className="kbd">Space</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}
