import type { Health } from "@/lib/api";
import { Icon } from "./Icon";

/** How Awaz is running, in two short pills. */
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
      <p role="alert" className="rounded-xl border-2 border-record bg-paper px-4 py-2 font-semibold text-record">
        Can’t reach the Awaz server. Check that <code>docker compose up</code> is running.
      </p>
    );
  }
  if (!health) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {health.api_key_configured ? (
        <p className="tag bg-hospital">AI for new sentences is on</p>
      ) : (
        <p role="status" title="Add GEMINI_API_KEY to .env and restart to turn on open-speech AI." className="tag bg-shop text-kesar-ink">
          API key not set — running in fallback mode
        </p>
      )}
      <p className="tag bg-home">
        <Icon name="on-device" className="h-4 w-4" />
        Saved-phrase matching stays on this machine
      </p>
      {!hasHindiVoice && (
        <p className="tag bg-malai-deep" title="Install a Hindi voice in system settings, or use Chrome or Edge. The sentence is always shown in large text.">
          No Hindi voice in this browser: text only
        </p>
      )}
    </div>
  );
}
