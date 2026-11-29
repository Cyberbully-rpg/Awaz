export type Context = "hospital" | "shop" | "home";
export type Tier = "local" | "ai" | "no_key" | "ai_error";

export interface Health {
  status: string;
  api_key_configured: boolean;
  enrolled_phrases: number;
  confirm_enrolled: boolean;
  ready: boolean;
}

export interface Phrase {
  id: string;
  hindi: string;
  hinglish: string;
  context: Context;
  takes_count: number;
  is_confirm: boolean;
}

export interface Candidate {
  phrase_id: string | null;
  hindi: string;
  hinglish: string;
  /** Set in the browser for a sentence built from a transcript. */
  from_transcript?: boolean;
}

export interface Sample {
  id: string;
  label: string;
  script: string;
}

export interface InterpretResult {
  tier: Tier;
  primary_hindi: string;
  hinglish: string;
  alternatives: string[];
  candidates: Candidate[];
  confidence: number;
  matched_phrase_id: string | null;
  notice: string | null;
}

export interface ConfirmResult {
  confirmed: boolean;
  confidence: number;
  distance: number;
  reason: "length" | "distance" | "closer_to_phrase" | "not_enrolled" | null;
}

export interface LearnResult {
  phrase_id: string;
  take: number;
  /** A new phrase was added, rather than a recording to a saved one. */
  created: boolean;
  takes_count: number;
}

/** What happened to the recording of the sentence the user just confirmed. */
export type Learning =
  | { state: "saving" }
  | { state: "saved"; result: LearnResult; label: string }
  | { state: "undone" }
  | { state: "error"; message: string };

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { cache: "no-store", ...init });
  } catch {
    throw new ApiError("Cannot reach the Awaz server. Is it running?", 0);
  }
  if (!response.ok) {
    let message = `Server error (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      // Not JSON: keep the generic message.
    }
    throw new ApiError(message, response.status);
  }
  return response.json() as Promise<T>;
}

function audioForm(audio: Blob, fields: Record<string, string> = {}): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append("audio", audio, "clip.wav");
  return form;
}

export const api = {
  health: () => request<Health>("/health"),
  phrases: () => request<{ phrases: Phrase[] }>("/phrases").then((r) => r.phrases),
  savePhrase: (phrase: { id?: string; hindi: string; hinglish: string; context: Context }) =>
    request<Phrase>("/phrases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(phrase),
    }),
  enroll: (phraseId: string, takeIndex: 1 | 2, audio: Blob) =>
    request<{ ok: boolean; takes_count: number; duration_ms: number }>("/enroll", {
      method: "POST",
      body: audioForm(audio, { phrase_id: phraseId, take_index: String(takeIndex) }),
    }),
  resetTakes: (phraseId: string) =>
    request<{ ok: boolean }>(`/phrases/${encodeURIComponent(phraseId)}/takes`, { method: "DELETE" }),
  interpret: (audio: Blob, context: Context, { forceAi = false, demo = false } = {}) =>
    request<InterpretResult>("/interpret", {
      method: "POST",
      body: audioForm(audio, { context, force_ai: String(forceAi), demo: String(demo) }),
    }),
  confirm: (audio: Blob, demo = false) =>
    request<ConfirmResult>("/confirm", { method: "POST", body: audioForm(audio, { demo: String(demo) }) }),
  learn: (audio: Blob, context: Context, target: { phraseId: string } | { hindi: string; hinglish: string }) =>
    request<LearnResult>("/learn", {
      method: "POST",
      body: audioForm(
        audio,
        "phraseId" in target ? { context, phrase_id: target.phraseId } : { context, hindi: target.hindi, hinglish: target.hinglish },
      ),
    }),
  deleteTake: (phraseId: string, take: number) =>
    request<{ ok: boolean; takes_count: number }>(`/phrases/${encodeURIComponent(phraseId)}/takes/${take}`, { method: "DELETE" }),
  deletePhrase: (phraseId: string) =>
    request<{ ok: boolean }>(`/phrases/${encodeURIComponent(phraseId)}`, { method: "DELETE" }),
  cleanTranscript: (text: string) =>
    request<{ text: string; removed: number }>("/transcript", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 500) }),
    }),
  samples: () => request<{ samples: Sample[] }>("/demo/samples").then((r) => r.samples),
  sampleAudio: async (id: string): Promise<Blob> => {
    const response = await fetch(`/api/demo/audio/${encodeURIComponent(id)}`);
    if (!response.ok) throw new ApiError("Could not load the sample voice.", response.status);
    return response.blob();
  },
};
