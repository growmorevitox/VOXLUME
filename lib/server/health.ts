import "server-only";
import { google } from "googleapis";
import { allowedEmail, googleAuthConfigured } from "@/auth";
import { apiOpts, googleCtx } from "@/lib/google/client";
import { BASE_SCOPES, UPLOAD_SCOPE } from "@/lib/google/scopes";
import { calls, callsConfigured, provider as callsProvider } from "@/lib/integrations/calls";
import { elevenConfigured } from "@/lib/integrations/elevenlabs";
import { toIntegrationError } from "@/lib/integrations/errors";
import { gemini, geminiConfigured, geminiModel, DEFAULT_GEMINI_MODEL } from "@/lib/integrations/gemini";
import { market, marketConfigured, marketProvider } from "@/lib/integrations/market";
import { recall, recallConfigured } from "@/lib/integrations/recall";
import type { IntegrationId } from "@/lib/integrations/status";
import { repo, supabaseConfigured } from "./repo";

export type { HealthResult } from "./health-types";
import type { HealthResult } from "./health-types";

const NAMES: Record<IntegrationId, string> = {
  gemini: "Gemini",
  elevenlabs: "ElevenLabs",
  google: "Google",
  supabase: "Supabase",
  recall: "Recall.ai",
  calls: "Calls",
  market: "Market data",
};

type Check = () => Promise<{ configured: boolean; message: string; warnings?: string[] }>;

const CHECKS: Record<IntegrationId, Check> = {
  async gemini() {
    if (!geminiConfigured()) return { configured: false, message: "No GEMINI_API_KEY — using the built-in demo brain." };
    const m = await gemini().models.get({ model: geminiModel() });
    return {
      configured: true,
      message: `Model ${m.displayName ?? geminiModel()} is reachable.`,
      warnings: process.env.GEMINI_MODEL?.trim() ? [] : [`GEMINI_MODEL not set — using ${DEFAULT_GEMINI_MODEL}.`],
    };
  },
  async elevenlabs() {
    if (!elevenConfigured()) return { configured: false, message: "No ELEVENLABS_API_KEY / VOICE_ID — using the browser voice." };
    const base = process.env.ELEVENLABS_BASE_URL?.trim().replace(/\/$/, "") || "https://api.elevenlabs.io/v1";
    const res = await fetch(`${base}/voices/${encodeURIComponent(process.env.ELEVENLABS_VOICE_ID!.trim())}`, {
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim() },
    });
    if (res.status === 401) throw Object.assign(new Error("Invalid API key"), { status: 401 });
    if (res.status === 404 || res.status === 400) throw Object.assign(new Error("Voice not found — check ELEVENLABS_VOICE_ID."), { status: 404 });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    const v = (await res.json()) as { name?: string; category?: string };
    return {
      configured: true,
      message: `Voice “${v.name ?? "?"}” is available.`,
      warnings: v.category === "professional" || v.category === "generated" || v.category === "premade" ? [] : ["Voice Library voices need a paid ElevenLabs plan via the API."],
    };
  },
  async google() {
    if (!googleAuthConfigured()) return { configured: false, message: "Google OAuth not configured — sign-in off, demo YouTube & Calendar." };
    const warnings: string[] = [];
    if (!allowedEmail()) warnings.push("ALLOWED_EMAIL is empty — nobody can sign in.");
    const g = await googleCtx();
    if (!g) return { configured: false, message: "Google OAuth not configured." };
    const missing = BASE_SCOPES.filter((s) => s.startsWith("https://") && !g.scopes.includes(s));
    if (missing.length) warnings.push(`Missing permissions: ${missing.map((s) => s.split("/").pop()).join(", ")} — sign out and in again.`);
    if (!g.scopes.includes(UPLOAD_SCOPE)) warnings.push("Upload permission not granted (enable Allow Uploads to request it).");
    const yt = await google.youtube({ version: "v3", auth: g.auth, ...apiOpts() }).channels.list({ part: ["snippet"], mine: true });
    const cal = await google.calendar({ version: "v3", auth: g.auth, ...apiOpts() }).events.list({ calendarId: "primary", maxResults: 1, timeMin: new Date().toISOString() });
    void cal;
    return { configured: true, message: `Signed in as ${g.email} · channel “${yt.data.items?.[0]?.snippet?.title ?? "none found"}” · Calendar OK.`, warnings };
  },
  async supabase() {
    if (!supabaseConfigured()) return { configured: false, message: "No SUPABASE_URL — data is kept in this browser / server process." };
    const r = repo();
    await Promise.all([r.memories.list(), r.tasks.list(), r.approvals.list(), r.calls.list(1), r.meetings.recent(1), r.watchlist.list(), r.state.get("paused")]);
    return { configured: true, message: "Connected · all VOXLUME tables are reachable with the service-role key." };
  },
  async recall() {
    if (!recallConfigured()) return { configured: false, message: "No RECALL_API_KEY — the note-taker is simulated." };
    const r = await recall.ping();
    return {
      configured: true,
      message: `Recall.ai API reachable (region ${r.region}).`,
      warnings: process.env.RECALL_WEBHOOK_SECRET?.trim() ? [] : ["RECALL_WEBHOOK_SECRET not set — status uses polling and webhooks are rejected."],
    };
  },
  async calls() {
    if (!callsConfigured()) return { configured: false, message: "No call provider keys — the receptionist and call log are simulated." };
    const r = await calls.ping();
    const warnings: string[] = [];
    if (!process.env.CALLS_WEBHOOK_SECRET?.trim()) warnings.push("CALLS_WEBHOOK_SECRET not set — call webhooks are rejected.");
    if (callsProvider() === "vapi" && !process.env.VAPI_PHONE_NUMBER_ID) warnings.push("VAPI_PHONE_NUMBER_ID not set — call-backs are disabled.");
    if (callsProvider() === "vapi" && !process.env.VAPI_ASSISTANT_ID) warnings.push("VAPI_ASSISTANT_ID not set — receptionist sync is disabled.");
    return { configured: true, message: `${r.provider === "vapi" ? "Vapi" : "ElevenLabs Agents"} reachable · receptionist “${r.assistant ?? "—"}”.`, warnings };
  },
  async market() {
    if (!marketConfigured()) return { configured: false, message: "No MARKET_API_KEY — synthetic demo prices." };
    const r = await market.ping();
    const warnings =
      r.provider === "alphavantage" && process.env.MARKET_OUTPUTSIZE?.trim() !== "full"
        ? ["Free Alpha Vantage keys: ~100 days of history (no SMA200) and ~25 requests/day."]
        : r.provider === "twelvedata"
          ? ["Twelve Data free plan covers US markets only."]
          : [];
    return { configured: true, message: `${marketProvider() === "twelvedata" ? "Twelve Data" : "Alpha Vantage"}: ${r.detail}`, warnings };
  },
};

export async function checkHealth(service: IntegrationId): Promise<HealthResult> {
  const t0 = performance.now();
  try {
    const r = await CHECKS[service]();
    return {
      service,
      status: r.configured ? "live" : "demo",
      latencyMs: Math.round(performance.now() - t0),
      message: r.message,
      warnings: r.warnings ?? [],
      checkedAt: new Date().toISOString(),
    };
  } catch (e) {
    const err = toIntegrationError(NAMES[service], e);
    return { service, status: "error", latencyMs: Math.round(performance.now() - t0), message: err.message, warnings: [], checkedAt: new Date().toISOString() };
  }
}

export const SERVICES = Object.keys(CHECKS) as IntegrationId[];
