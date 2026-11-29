// Shapes match brand/build-brand.mjs. Change them there first.
export function Logo() {
  return (
    <div className="flex items-center gap-3">
      <svg aria-hidden viewBox="0 0 512 512" className="h-11 w-11 shrink-0 drop-shadow-[0_8px_16px_rgb(108_77_255/0.5)]">
        <defs>
          <linearGradient id="awaz-tile" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8167FF" />
            <stop offset=".55" stopColor="#6C4DFF" />
            <stop offset="1" stopColor="#3F24C9" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="128" fill="url(#awaz-tile)" />
        <path d="M112 398 256 108l144 290" fill="none" stroke="#fff" strokeWidth="60" strokeLinecap="round" strokeLinejoin="round" />
        <g strokeWidth="32" strokeLinecap="round">
          <path d="M211 340v34M301 340v34" stroke="#fff" />
          <path d="M256 270v128" stroke="#FFA621" />
        </g>
      </svg>
      <div className="leading-none">
        <svg role="img" aria-label="Awaz" viewBox="0 0 482 100" className="h-5 w-auto text-white">
          <g fill="none" stroke="currentColor" strokeWidth="24" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="50" cy="50" r="38" />
            <path d="M88 12v76M136 12l22 76 26-54 26 54 22-76" />
            <circle cx="316" cy="50" r="38" />
            <path d="M354 12v76M400 12h70l-70 76h70" />
          </g>
        </svg>
        <p className="mt-2 hidden text-xs text-mute sm:block">Your voice, understood in Hindi</p>
      </div>
    </div>
  );
}
