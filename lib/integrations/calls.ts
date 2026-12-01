import "server-only";
import { classifyCall } from "@/lib/ai/call-intent";
import { repo } from "@/lib/server/repo";
import type { CallRecord } from "@/lib/types";
import { IntegrationError, notConnected } from "./errors";

/**
 * Calls adapter: AI receptionist via Vapi (default) or ElevenLabs Agents,
 * phone numbers via Twilio (imported into the provider). Webhooks feed the
 * call log; outbound calls require owner approval upstream.
 */
export type Provider = "vapi" | "elevenlabs";
export const provider = (): Provider => (process.env.CALLS_PROVIDER?.trim().toLowerCase() === "elevenlabs" ? "elevenlabs" : "vapi");
export const callsConfigured = () =>
  provider() === "vapi" ? Boolean(process.env.VAPI_API_KEY?.trim()) : Boolean(process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_AGENT_ID?.trim());

const VAPI = () => process.env.VAPI_BASE_URL?.trim().replace(/\/$/, "") || "https://api.vapi.ai"; // override = tests only
const ELEVEN = () => process.env.ELEVENLABS_BASE_URL?.trim().replace(/\/$/, "") || "https://api.elevenlabs.io/v1";

async function http<T>(service: string, url: string, init: RequestInit, auth: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...auth, ...init.headers } });
  } catch {
    throw new IntegrationError(service, 0, "network", `${service}: network error.`);
  }
  const j = (await res.json().catch(() => ({}))) as T & { message?: string | string[]; detail?: unknown };
  if (res.status === 401 || res.status === 403) throw new IntegrationError(service, res.status, "auth", `${service}: invalid API key.`);
  if (res.status === 429) throw new IntegrationError(service, 429, "rate", `${service}: rate limited.`);
  if (!res.ok) {
    const msg = Array.isArray(j.message) ? j.message.join("; ") : (j.message ?? JSON.stringify(j.detail ?? "")).slice(0, 200);
    throw new IntegrationError(service, res.status, "upstream", `${service}: ${msg || `error ${res.status}`}`);
  }
  return j;
}
const vapi = <T,>(path: string, init: RequestInit = {}) => http<T>("Vapi", `${VAPI()}${path}`, init, { Authorization: `Bearer ${process.env.VAPI_API_KEY!.trim()}` });
const eleven = <T,>(path: string, init: RequestInit = {}) => http<T>("ElevenLabs Agents", `${ELEVEN()}${path}`, init, { "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim() });

/* ───────────── Receptionist configuration ───────────── */
export interface ReceptionistCfg {
  greeting: string;
  from: string;
  to: string;
  days: string[];
  collect: string[];
  forward: boolean;
  forwardTo: string;
  forwardRule: "brand" | "all" | "personal";
}
export const DEFAULT_RECEPTIONIST: ReceptionistCfg = {
  greeting: "Hi! You've reached VOXLUME, an AI assistant answering on the creator's behalf. How can I help you today?",
  from: "10:00",
  to: "19:00",
  days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  collect: ["Name", "Company", "Purpose of call", "Callback number"],
  forward: false,
  forwardTo: "",
  forwardRule: "brand",
};
const AI_DISCLOSURE = /\b(AI|artificial intelligence)\b/i;
/** The receptionist must always say it's an AI — enforced server-side too. */
export const withDisclosure = (g: string) => (AI_DISCLOSURE.test(g) ? g.trim() : `Hi, this is an AI assistant. ${g.trim()}`);

export function receptionistPrompt(c: ReceptionistCfg) {
  const rule = { brand: "brand-deal / sponsorship calls", all: "all genuine (non-spam) calls", personal: "personal calls from friends and family" }[c.forwardRule];
  return [
    "You are VOXLUME, the AI phone receptionist for a YouTube creator. Always be clear that you are an AI assistant — never claim to be human.",
    `Business hours: ${c.days.join(", ")} ${c.from}–${c.to} IST.`,
    `Politely collect: ${c.collect.join(", ")}. Confirm the callback number.`,
    c.forward && c.forwardTo
      ? `During business hours, offer to transfer ${rule} to ${c.forwardTo}. Outside hours, take a message.`
      : "Do not transfer calls; take a message and say the creator will get back.",
    "Decline sales pitches and scams briefly. Never share personal information about the creator.",
  ].join("\n");
}

/* ───────────── Live call state (polled by the UI) ───────────── */
export interface LiveCall {
  callId: string;
  status: "ringing" | "in-progress" | "ended";
  number?: string;
  startedAt: string;
  lines: { role: "ai" | "caller"; text: string }[];
}

async function saveCall(externalId: string, number: string, startedAt: string, durationSec: number, transcript: string, providerSummary?: string, raw?: unknown) {
  const c = await classifyCall(transcript, providerSummary);
  return repo().calls.upsert({
    externalId,
    caller: c.caller || (number ? "Unknown caller" : "Unknown"),
    number: number || "—",
    startedAt,
    durationSec,
    summary: c.summary,
    intent: c.intent,
    missed: durationSec < 5,
    raw,
  });
}

/* ───────────── Public adapter ───────────── */
const NOT_CONNECTED = "The AI receptionist isn't connected — add your Vapi (or ElevenLabs Agents) keys in Settings → Calls.";
export const calls = {
  async log(limit = 20): Promise<{ demo: boolean; calls: CallRecord[] }> {
    if (!callsConfigured()) throw notConnected("Calls", NOT_CONNECTED);
    let rows = await repo().calls.list(limit);
    if (!rows.length && provider() === "vapi") {
      // First run / missed webhooks: backfill recent calls from Vapi.
      const list = await vapi<VapiCall[]>(`/call?limit=${Math.min(50, limit)}`);
      for (const c of list.filter((x) => x.status === "ended")) await this.ingestVapiCall(c);
      rows = await repo().calls.list(limit);
    }
    return { demo: false, calls: rows };
  },

  /** Outbound call (only after the owner approved start_call). */
  async startCall(to: string) {
    const num = to.replace(/[\s()-]/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(num)) throw new IntegrationError("Calls", 400, "upstream", "Phone number must be in E.164 format, e.g. +919812345678.");
    if (!callsConfigured()) throw notConnected("Calls", NOT_CONNECTED);
    if (provider() === "vapi") {
      if (!process.env.VAPI_ASSISTANT_ID || !process.env.VAPI_PHONE_NUMBER_ID)
        throw new IntegrationError("Vapi", 400, "upstream", "Set VAPI_ASSISTANT_ID and VAPI_PHONE_NUMBER_ID (a Twilio number imported into Vapi).");
      const r = await vapi<{ id: string; status?: string }>("/call/phone", {
        method: "POST",
        body: JSON.stringify({
          assistantId: process.env.VAPI_ASSISTANT_ID,
          phoneNumberId: process.env.VAPI_PHONE_NUMBER_ID,
          customer: { number: num },
          assistantOverrides: { firstMessage: "Hi, this is VOXLUME, an AI assistant calling back on behalf of the creator. Is now a good time?" },
        }),
      });
      return { demo: false, started: true, callId: r.id, to: num };
    }
    if (!process.env.ELEVENLABS_AGENT_PHONE_NUMBER_ID) throw new IntegrationError("ElevenLabs Agents", 400, "upstream", "Set ELEVENLABS_AGENT_PHONE_NUMBER_ID (your Twilio number in ElevenLabs).");
    const r = await eleven<{ conversation_id?: string; callSid?: string }>("/convai/twilio/outbound-call", {
      method: "POST",
      body: JSON.stringify({ agent_id: process.env.ELEVENLABS_AGENT_ID, agent_phone_number_id: process.env.ELEVENLABS_AGENT_PHONE_NUMBER_ID, to_number: num }),
    });
    return { demo: false, started: true, callId: r.conversation_id ?? r.callSid, to: num };
  },

  async getReceptionist(): Promise<ReceptionistCfg> {
    return { ...DEFAULT_RECEPTIONIST, ...((await repo().state.get<Partial<ReceptionistCfg>>("receptionist")) ?? {}) };
  },

  /** Save config and push greeting + instructions to the voice provider. */
  async saveReceptionist(cfg: ReceptionistCfg) {
    const clean = { ...cfg, greeting: withDisclosure(cfg.greeting) };
    await repo().state.set("receptionist", clean);
    if (!callsConfigured()) return { demo: false, synced: false, cfg: clean };
    const prompt = receptionistPrompt(clean);
    if (provider() === "vapi") {
      if (!process.env.VAPI_ASSISTANT_ID) throw new IntegrationError("Vapi", 400, "upstream", "Set VAPI_ASSISTANT_ID to sync the receptionist.");
      const a = await vapi<{ model?: { messages?: { role: string; content: string }[] } & Record<string, unknown> }>(`/assistant/${encodeURIComponent(process.env.VAPI_ASSISTANT_ID)}`);
      const others = (a.model?.messages ?? []).filter((m) => m.role !== "system");
      await vapi(`/assistant/${encodeURIComponent(process.env.VAPI_ASSISTANT_ID)}`, {
        method: "PATCH",
        body: JSON.stringify({ firstMessage: clean.greeting, ...(a.model ? { model: { ...a.model, messages: [{ role: "system", content: prompt }, ...others] } } : {}) }),
      });
    } else {
      await eleven(`/convai/agents/${encodeURIComponent(process.env.ELEVENLABS_AGENT_ID!)}`, {
        method: "PATCH",
        body: JSON.stringify({ conversation_config: { agent: { first_message: clean.greeting, prompt: { prompt } } } }),
      });
    }
    return { demo: false, synced: true, cfg: clean };
  },

  live: () => repo().state.get<LiveCall>("live_call"),

  /** Health check: read the receptionist assistant/agent (validates key + id). */
  async ping() {
    if (provider() === "vapi") {
      if (process.env.VAPI_ASSISTANT_ID) {
        const a = await vapi<{ name?: string }>(`/assistant/${encodeURIComponent(process.env.VAPI_ASSISTANT_ID)}`);
        return { provider: "vapi", assistant: a.name ?? process.env.VAPI_ASSISTANT_ID };
      }
      await vapi<unknown>("/phone-number?limit=1");
      return { provider: "vapi", assistant: null };
    }
    const a = await eleven<{ name?: string }>(`/convai/agents/${encodeURIComponent(process.env.ELEVENLABS_AGENT_ID!)}`);
    return { provider: "elevenlabs", assistant: a.name ?? process.env.ELEVENLABS_AGENT_ID };
  },

  /* ── Webhook handlers ── */
  async ingestVapiCall(c: VapiCall, report?: { summary?: string; transcript?: string }) {
    const start = c.startedAt ?? c.createdAt ?? new Date().toISOString();
    const dur = c.endedAt && c.startedAt ? (Date.parse(c.endedAt) - Date.parse(c.startedAt)) / 1000 : 0;
    return saveCall(c.id, c.customer?.number ?? "", start, dur, report?.transcript ?? c.artifact?.transcript ?? c.transcript ?? "", report?.summary ?? c.analysis?.summary, { provider: "vapi", endedReason: c.endedReason });
  },

  async handleVapi(msg: VapiMessage) {
    const call = msg.call;
    if (!call?.id) return { ignored: true };
    if (msg.type === "status-update") {
      const prev = await this.live();
      if (msg.status === "ended") return repo().state.set("live_call", prev?.callId === call.id ? { ...prev, status: "ended" } : prev);
      return repo().state.set("live_call", {
        callId: call.id,
        status: msg.status === "ringing" || msg.status === "queued" ? "ringing" : "in-progress",
        number: call.customer?.number,
        startedAt: prev?.callId === call.id ? prev.startedAt : new Date().toISOString(),
        lines: prev?.callId === call.id ? prev.lines : [],
      } satisfies LiveCall);
    }
    if (msg.type === "transcript" && msg.transcriptType === "final" && msg.transcript) {
      const prev = await this.live();
      if (prev?.callId !== call.id) return;
      return repo().state.set("live_call", { ...prev, lines: [...prev.lines, { role: msg.role === "assistant" ? "ai" : "caller", text: msg.transcript }].slice(-30) });
    }
    if (msg.type === "end-of-call-report") {
      const saved = await this.ingestVapiCall(call, { summary: msg.analysis?.summary ?? msg.summary, transcript: msg.artifact?.transcript ?? msg.transcript });
      const prev = await this.live();
      if (prev?.callId === call.id) await repo().state.set("live_call", { ...prev, status: "ended" });
      return saved;
    }
    return { ignored: true };
  },

  async handleEleven(evt: ElevenEvent) {
    if (evt.type !== "post_call_transcription" || !evt.data?.conversation_id) return { ignored: true };
    const d = evt.data;
    const transcript = (d.transcript ?? []).map((t) => `${t.role === "agent" ? "AI" : "Caller"}: ${t.message ?? ""}`).join("\n");
    const start = d.metadata?.start_time_unix_secs ? new Date(d.metadata.start_time_unix_secs * 1000).toISOString() : new Date().toISOString();
    return saveCall(
      d.conversation_id!,
      d.metadata?.phone_call?.external_number ?? "",
      start,
      d.metadata?.call_duration_secs ?? 0,
      transcript,
      d.analysis?.transcript_summary,
      { provider: "elevenlabs" },
    );
  },
};

/* Minimal provider payload types (only fields we use). */
export interface VapiCall {
  id: string;
  status?: string;
  createdAt?: string;
  startedAt?: string;
  endedAt?: string;
  endedReason?: string;
  customer?: { number?: string };
  analysis?: { summary?: string };
  artifact?: { transcript?: string };
  transcript?: string;
}
export interface VapiMessage {
  type?: string;
  status?: string;
  role?: string;
  transcriptType?: string;
  transcript?: string;
  summary?: string;
  analysis?: { summary?: string };
  artifact?: { transcript?: string };
  call?: VapiCall;
}
export interface ElevenEvent {
  type?: string;
  data?: {
    conversation_id?: string;
    transcript?: { role?: string; message?: string }[];
    metadata?: { start_time_unix_secs?: number; call_duration_secs?: number; phone_call?: { external_number?: string } };
    analysis?: { transcript_summary?: string };
  };
}
