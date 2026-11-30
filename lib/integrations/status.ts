import "server-only";

/**
 * Integration mode detection. Runs on the server only — it reads env vars but
 * never returns their values, only whether each integration is configured.
 */
export type IntegrationId =
  | "gemini"
  | "elevenlabs"
  | "google"
  | "supabase"
  | "recall"
  | "calls"
  | "market";

export type IntegrationMode = "live" | "demo";

const has = (...keys: string[]) => keys.every((k) => Boolean(process.env[k]?.trim()));

export function integrationModes(): Record<IntegrationId, IntegrationMode> {
  const m = (ok: boolean): IntegrationMode => (ok ? "live" : "demo");
  return {
    gemini: m(has("GEMINI_API_KEY")),
    elevenlabs: m(has("ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID")),
    google: m(has("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "AUTH_SECRET")),
    supabase: m(has("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY")),
    recall: m(has("RECALL_API_KEY")),
    calls: m(
      process.env.CALLS_PROVIDER?.trim().toLowerCase() === "elevenlabs" ? has("ELEVENLABS_API_KEY", "ELEVENLABS_AGENT_ID") : has("VAPI_API_KEY"),
    ),
    market: m(has("MARKET_API_KEY")),
  };
}

/** True when no integration at all is live — the whole app is in DEMO MODE. */
export function isFullDemo(): boolean {
  return Object.values(integrationModes()).every((v) => v === "demo");
}

/** Env var names per integration (for the Settings page). Values are never sent. */
export const ENV_KEYS: Record<IntegrationId, string[]> = {
  gemini: ["GEMINI_API_KEY", "GEMINI_MODEL"],
  elevenlabs: ["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID", "ELEVENLABS_MODEL_ID"],
  google: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "AUTH_SECRET", "ALLOWED_EMAIL"],
  supabase: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"],
  recall: ["RECALL_API_KEY", "RECALL_REGION", "RECALL_WEBHOOK_SECRET"],
  calls: ["CALLS_PROVIDER", "VAPI_API_KEY", "VAPI_ASSISTANT_ID", "VAPI_PHONE_NUMBER_ID", "CALLS_WEBHOOK_SECRET"],
  market: ["MARKET_PROVIDER", "MARKET_API_KEY"],
};

/** Which env vars are set — booleans only. */
export function envPresence(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const keys of Object.values(ENV_KEYS)) for (const k of keys) out[k] = Boolean(process.env[k]?.trim());
  return out;
}

/** Mask any identifier for display: keeps first 3 chars only. */
export function mask(v: string | undefined): string | null {
  if (!v) return null;
  return v.length <= 4 ? "••••" : `${v.slice(0, 3)}${"•".repeat(Math.min(10, v.length - 3))}`;
}
