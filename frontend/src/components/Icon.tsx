// Paths copied from the Awaz brand kit icons (24px grid, 1.9 stroke, round caps).
const PATHS = {
  cancel: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  confirm: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/>',
  home: '<path d="M3 11l9-7 9 7M5.5 9.5V20h13V9.5M10 20v-5h4v5"/>',
  hospital: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M12 10.5v6M9 13.5h6"/>',
  listen: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  "my-voice": '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M16 7.5a4 4 0 0 1 0 5M19 5a8 8 0 0 1 0 10"/>',
  "on-device": '<rect x="6" y="3" width="12" height="18" rx="3"/><path d="M9 12.5l2 2 4-4.5"/>',
  phrases: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2zM8 8.5h8M8 12h5"/>',
  save: '<path d="M6 4h12v16l-6-4-6 4zM12 7.5v5M9.5 10h5"/>',
  shop: '<path d="M5 8h14l-1 11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM9 10V7a3 3 0 0 1 6 0v3"/>',
  speak: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7"/>',
  switch: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-6 w-6" }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  );
}
