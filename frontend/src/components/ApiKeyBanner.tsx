import type { Health } from "@/lib/api";

function Dot({ className }: { className: string }) {
  return <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${className}`} />;
}

/** Compact status chips. Details stay in a tooltip-style title and one short line. */
export function ApiKeyBanner({
  health,
  offline,
  hasHindiVoice,
}: {
  health: Health | null;
  offline: boolean;
  hasHindiVoice: boolean;
}) {
  if (offline) {
    return (
      <div role="alert" className="flex items-center gap-3 rounded-2xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-100">
        <Dot className="bg-red-400" />
        Can’t reach the Awaz server. Check that <code className="text-red-200">docker compose up</code> is running.
      </div>
    );
  }
  if (!health) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {health.api_key_configured ? (
        <span className="chip">
          <Dot className="bg-violet-400" />
          AI for new sentences on
        </span>
      ) : (
        <p
          role="status"
          title="Add GEMINI_API_KEY to .env and restart to turn on open-speech AI."
          className="flex w-full items-center gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-100 sm:w-auto"
        >
          <Dot className="bg-amber-400" />
          <strong className="font-semibold">API key not set — running in fallback mode</strong>
        </p>
      )}
      <span className="chip">
        <Dot className="bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400" />
        Saved phrases work offline
      </span>
      {!hasHindiVoice && (
        <span className="chip" title="Install a Hindi voice in system settings, or use Chrome or Edge. The sentence is always shown in large text.">
          <Dot className="bg-slate-400" />
          No Hindi voice in this browser · text only
        </span>
      )}
    </div>
  );
}
