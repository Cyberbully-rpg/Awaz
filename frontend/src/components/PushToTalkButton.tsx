"use client";

import { useEffect, useRef, useState } from "react";

export type PttMode = "idle" | "confirm";

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

const THEMES = {
  idle: {
    face: "from-indigo-400 via-indigo-500 to-indigo-600",
    glow: "shadow-[0_24px_70px_-14px_rgb(108_77_255/0.95)]",
    bars: "#a593ff",
    halo: "bg-indigo-500/30",
  },
  confirm: {
    face: "from-emerald-300 via-emerald-500 to-teal-700",
    glow: "shadow-[0_24px_70px_-14px_rgb(16_185_129/0.95)]",
    bars: "#34d399",
    halo: "bg-emerald-500/25",
  },
  // Saffron is the brand colour for the speaker's own voice.
  recording: {
    face: "from-amber-300 via-saffron to-orange-600",
    glow: "shadow-[0_24px_90px_-10px_rgb(255_166_33/0.95)]",
    bars: "#ffb84a",
    halo: "bg-saffron/30",
  },
} as const;

const BAR_COUNT = 64;

/** A ring of bars around the microphone that moves with the live input level. */
function VoiceRing({ level, elapsedMs, recording, color }: { level: number; elapsedMs: number; recording: boolean; color: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 200" className="absolute inset-0 h-full w-full">
      {Array.from({ length: BAR_COUNT }, (_, i) => {
        const t = elapsedMs / 110;
        const shape = Math.abs(Math.sin(i * 0.55 + t) * 0.6 + Math.sin(i * 1.7 - t * 0.7) * 0.4);
        const length = recording ? 4 + Math.min(1, 0.2 + level * 1.3) * 26 * shape : 3 + 6 * Math.abs(Math.sin(i * 0.4));
        return (
          <line
            key={i}
            x1="100"
            x2="100"
            // Rounded so the server and browser render identical markup.
            y1={(34 - Math.min(length, 30)).toFixed(2)}
            y2="34"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
            transform={`rotate(${(i * 360) / BAR_COUNT} 100 100)`}
            className={recording ? undefined : "awaz-tick"}
            style={recording ? { opacity: 0.9 } : { animationDelay: `${((i % 32) / 32) * -2.8}s` }}
          />
        );
      })}
    </svg>
  );
}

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

  const theme = THEMES[recording ? "recording" : mode];
  const large = size === "lg";

  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`relative grid aspect-square place-items-center ${large ? "w-48 lg:w-[min(300px,38vh)] lg:min-w-60" : "w-52"}`}>
        <span aria-hidden className={`absolute inset-[18%] rounded-full blur-3xl transition-colors duration-300 ${theme.halo}`} />
        <VoiceRing level={level} elapsedMs={elapsedMs} recording={recording} color={theme.bars} />
        {recording && (
          <>
            <span aria-hidden className="awaz-ring absolute inset-[21%] rounded-full border-2 border-saffron/60" />
            <span aria-hidden className="awaz-ring awaz-ring-delay absolute inset-[21%] rounded-full border-2 border-saffron/60" />
          </>
        )}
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
          className={`relative grid h-[58%] w-[58%] touch-none select-none place-items-center rounded-full bg-gradient-to-b text-white ring-1 ring-inset ring-white/30 transition-[transform,box-shadow] duration-200 ease-out hover:scale-[1.03] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 ${theme.face} ${theme.glow}`}
          style={recording ? { transform: `scale(${1 + level * 0.08})` } : undefined}
        >
          {/* Glossy highlight */}
          <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(120%_80%_at_50%_0%,rgb(255_255_255/0.4),transparent_55%)]" />
          {busy ? (
            <span className="h-[34%] w-[34%] animate-spin rounded-full border-[3px] border-white/30 border-t-white" />
          ) : (
            <svg aria-hidden viewBox="0 0 24 24" className="h-[40%] w-[40%] drop-shadow-md" fill="currentColor">
              <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z" />
            </svg>
          )}
        </button>
      </div>

      <p className={`text-center font-semibold tracking-tight ${large ? "text-lg" : "text-sm"}`}>
        {recording ? (
          <span className="text-amber-200">
            Listening <span className="font-mono tabular-nums">{(elapsedMs / 1000).toFixed(1)}s</span>
          </span>
        ) : (
          label
        )}
      </p>
      {spacebar && (
        <p className="hidden items-center gap-1.5 text-xs text-mute sm:flex">
          {recording ? (
            latched ? "Tap again to finish" : "Release when you finish"
          ) : (
            <>Tap or hold · <span className="kbd">Space</span></>
          )}
        </p>
      )}
    </div>
  );
}
