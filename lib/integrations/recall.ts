import "server-only";
import { analyzeTranscript } from "@/lib/ai/meeting-notes";
import { repo } from "@/lib/server/repo";
import type { MeetingRecord } from "@/lib/types";
import { IntegrationError } from "./errors";

/** The bot must always identify itself as an AI note-taker. */
export const BOT_NAME = "VOXLUME (AI Note-taker)";

export const recallConfigured = () => Boolean(process.env.RECALL_API_KEY?.trim());
const base = () =>
  process.env.RECALL_BASE_URL?.trim().replace(/\/$/, "") || // test-only override
  `https://${(process.env.RECALL_REGION?.trim() || "us-west-2").replace(/[^a-z0-9-]/gi, "")}.recall.ai/api/v1`;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, {
      ...init,
      headers: { Authorization: `Token ${process.env.RECALL_API_KEY!.trim()}`, "Content-Type": "application/json", Accept: "application/json", ...init.headers },
    });
  } catch {
    throw new IntegrationError("Recall.ai", 0, "network", "Recall.ai: network error — check RECALL_REGION.");
  }
  const body = (await res.json().catch(() => ({}))) as T & { detail?: string; meeting_url?: string[] };
  if (res.status === 401 || res.status === 403) throw new IntegrationError("Recall.ai", res.status, "auth", "Recall.ai: invalid API key or wrong region (RECALL_REGION).");
  if (res.status === 429) throw new IntegrationError("Recall.ai", 429, "rate", "Recall.ai: rate limited — try again shortly.");
  if (!res.ok)
    throw new IntegrationError("Recall.ai", res.status, "upstream", `Recall.ai: ${body.detail ?? body.meeting_url?.[0] ?? `error ${res.status}`}`);
  return body;
}

interface RecallBot {
  id: string;
  meeting_url?: { meeting_id?: string } | string;
  metadata?: Record<string, string>;
  status_changes?: { code: string; created_at?: string }[];
  recordings?: { media_shortcuts?: { transcript?: { data?: { download_url?: string } } } }[];
}

/** Recall status codes → VOXLUME's four states. */
export function mapStatus(code?: string): MeetingRecord["status"] {
  const c = (code ?? "").replace(/^bot\./, "");
  if (["done", "call_ended", "recording_done", "analysis_done"].includes(c)) return "done";
  if (["fatal", "recording_permission_denied"].includes(c)) return "failed";
  if (["in_call_recording", "in_call_not_recording", "recording_permission_allowed"].includes(c)) return "in_call";
  return "joining"; // ready, joining_call, in_waiting_room, …
}

/** Recall transcript JSON → "Speaker: words" lines. */
function transcriptToText(t: unknown): string {
  if (!Array.isArray(t)) return "";
  return t
    .map((seg: { participant?: { name?: string }; speaker?: string; words?: { text: string }[] }) => {
      const who = seg.participant?.name ?? seg.speaker ?? "Speaker";
      return `${who}: ${(seg.words ?? []).map((w) => w.text).join(" ")}`.trim();
    })
    .filter((l) => l.length > 2)
    .join("\n");
}

const processing = new Set<string>();

export const recall = {
  /** Send the AI note-taker to a Google Meet (called only after owner approval). */
  async sendBot(meetUrl: string, eventId?: string) {
    if (!recallConfigured()) return { demo: true, botId: `demo-bot-${Date.now()}`, botName: BOT_NAME, meetUrl, status: "joining" as const };
    const bot = await call<RecallBot>("/bot/", {
      method: "POST",
      body: JSON.stringify({
        meeting_url: meetUrl,
        bot_name: BOT_NAME,
        recording_config: { transcript: { provider: { recallai_streaming: {} } } },
        metadata: eventId ? { event_id: eventId } : {},
      }),
    });
    await repo().meetings.upsert({ botId: bot.id, eventId, meetUrl, status: "joining", decisions: [], actionItems: [] });
    return { demo: false, botId: bot.id, botName: BOT_NAME, meetUrl, status: "joining" as const };
  },

  async getBot(botId: string) {
    return call<RecallBot>(`/bot/${encodeURIComponent(botId)}/`);
  },

  /** Update a stored meeting from a status code (webhook or poll). */
  async applyStatus(botId: string, code: string, eventId?: string) {
    const prev = await repo().meetings.byBot(botId);
    const status = mapStatus(code);
    if (prev?.status === "done" && prev.summary) return prev; // never regress a finished meeting
    return repo().meetings.upsert({
      botId,
      eventId: prev?.eventId ?? eventId,
      meetUrl: prev?.meetUrl,
      status,
      transcript: prev?.transcript,
      summary: prev?.summary,
      decisions: prev?.decisions ?? [],
      actionItems: prev?.actionItems ?? [],
    });
  },

  /** After the call: download transcript → Gemini notes → store. Idempotent. */
  async finalize(botId: string, meetingTitle?: string) {
    const prev = await repo().meetings.byBot(botId);
    if ((prev?.summary && prev.status === "done") || processing.has(botId)) return prev;
    processing.add(botId);
    try {
      const bot = await this.getBot(botId);
      const url = bot.recordings?.[0]?.media_shortcuts?.transcript?.data?.download_url;
      if (!url) {
        // Transcript not ready yet (Recall processes it after the call). Keep "done"
        // without a summary; transcript.done webhook or the next poll retries.
        return await repo().meetings.upsert({
          botId,
          eventId: prev?.eventId ?? bot.metadata?.event_id,
          meetUrl: prev?.meetUrl,
          status: "done",
          decisions: prev?.decisions ?? [],
          actionItems: prev?.actionItems ?? [],
        });
      }
      let text = "";
      const r = await fetch(url); // pre-signed download URL (no API key)
      if (r.ok) text = transcriptToText(await r.json());
      const notes = await analyzeTranscript(text, meetingTitle);
      return await repo().meetings.upsert({
        botId,
        eventId: prev?.eventId ?? bot.metadata?.event_id,
        meetUrl: prev?.meetUrl,
        status: "done",
        transcript: text.slice(0, 200_000),
        summary: notes.summary,
        decisions: notes.decisions,
        actionItems: notes.actionItems,
      });
    } finally {
      processing.delete(botId);
    }
  },

  /** Health check: list one bot (validates key + region). */
  async ping() {
    await call<unknown>("/bot/?limit=1");
    return { region: process.env.RECALL_REGION?.trim() || "us-west-2" };
  },

  /** Polling fallback when webhooks aren't set up (or were missed). */
  async refresh(m: MeetingRecord) {
    if (!recallConfigured() || m.botId.startsWith("demo-")) return m;
    if (m.status === "done" && m.summary) return m;
    const stale = Date.now() - new Date(m.updatedAt).getTime() > 15_000;
    if (!stale && m.status !== "done") return m;
    const bot = await this.getBot(m.botId);
    const code = bot.status_changes?.at(-1)?.code ?? "";
    const updated = await this.applyStatus(m.botId, code);
    return updated.status === "done" ? ((await this.finalize(m.botId)) ?? updated) : updated;
  },
};
