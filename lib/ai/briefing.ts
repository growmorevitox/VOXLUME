import "server-only";
import { z } from "zod";
import { generateJSON, geminiConfigured } from "@/lib/integrations/gemini";

export interface BriefingData {
  notConnected?: string[];
  nowIST: string;
  events: { title: string; start: string; meet: boolean }[];
  youtube7d: { views: number; watchHours: number; netSubscribers: number } | null;
  calls24h: { caller: string; intent: string; missed: boolean }[];
  topMovers: { ticker: string; changePct: number | null }[];
  openTasks: { title: string; dueAt?: string }[];
}

export interface BriefingSection {
  id: "calendar" | "youtube" | "calls" | "stocks" | "tasks";
  title: string;
  lines: string[];
}

const t12 = (d: string) => new Date(d).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const n = (x: number) => x.toLocaleString("en-IN");
const pl = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
const pct = (x: number | null) => (x == null ? "–" : `${x >= 0 ? "+" : ""}${x.toFixed(2)}%`);

export function sections(d: BriefingData): BriefingSection[] {
  const upcoming = d.events.filter((e) => new Date(e.start) > new Date());
  return [
    { id: "calendar", title: "Calendar", lines: d.events.map((e) => `${t12(e.start)} — ${e.title}${e.meet ? " (Meet)" : ""}`) },
    {
      id: "youtube",
      title: "YouTube · last 7 days",
      lines: d.youtube7d
        ? [`${n(d.youtube7d.views)} views · ${n(d.youtube7d.watchHours)} watch hours`, `Net subscribers: ${d.youtube7d.netSubscribers >= 0 ? "+" : ""}${n(d.youtube7d.netSubscribers)}`]
        : ["Not connected — Settings → Google"],
    },
    { id: "calls", title: "Calls · 24h", lines: d.calls24h.map((c) => `${c.missed ? "Missed" : c.intent}: ${c.caller}`) },
    { id: "stocks", title: "Watchlist (research only)", lines: d.topMovers.map((m) => `${m.ticker} ${pct(m.changePct)}`) },
    { id: "tasks", title: "Open tasks", lines: d.openTasks.slice(0, 5).map((t) => t.title) },
  ].map((s) => (s.id === "calendar" && !upcoming.length && s.lines.length ? { ...s, lines: [...s.lines, "No more meetings today"] } : s)) as BriefingSection[];
}

function template(d: BriefingData) {
  const h = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }));
  const next = d.events.find((e) => new Date(e.start) > new Date());
  const missed = d.calls24h.filter((c) => c.missed).length;
  const brand = d.calls24h.filter((c) => c.intent === "Brand Deal").length;
  return [
    `${h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"}.`,
    next ? `Aaj ${pl(d.events.length, "event")} hain — agla ${t12(next.start)} pe, ${next.title}.` : `Aaj ke meetings ho gaye.`,
    d.youtube7d
      ? `Channel ne pichle hafte ${n(d.youtube7d.views)} views kiye, net ${d.youtube7d.netSubscribers >= 0 ? "plus" : "minus"} ${n(Math.abs(d.youtube7d.netSubscribers))} subscribers.`
      : "",
    `${pl(missed, "missed call")} aur ${pl(brand, "brand enquiry", "brand enquiries")}.`,
    d.topMovers[0] ? `Watchlist mein ${d.topMovers[0].ticker} sabse zyada move hua — sirf research ke liye.` : "",
    d.openTasks.length ? `${pl(d.openTasks.length, "open task")}, pehla: ${d.openTasks[0].title}.` : "Koi open task nahi.",
    d.notConnected?.length ? `Abhi connected nahi: ${d.notConnected.join(", ")} — Settings mein keys daal do.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const Out = z.object({ spoken: z.string().min(20).max(1200) });

/** Concise spoken briefing: Gemini when configured, template otherwise. */
export async function writeBriefing(d: BriefingData): Promise<{ spoken: string; brain: "gemini" | "template" }> {
  if (!geminiConfigured()) return { spoken: template(d), brain: "template" };
  const out = await generateJSON({
    system:
      "You are VOXLUME, a creator's voice assistant. Write a spoken daily briefing: 70-120 words, warm, confident, Hinglish-friendly (Roman script), " +
      "no lists, no markdown, times in IST. Cover what matters first: next meeting, channel momentum, missed/brand calls, the top watchlist mover " +
      "(research only — never advice), and the first open task. Use only the facts given. If notConnected lists services, mention once that they need connecting in Settings.",
    prompt: JSON.stringify(d),
    jsonSchema: { type: "object", properties: { spoken: { type: "string" } }, required: ["spoken"] },
    parse: (v) => Out.parse(v),
    temperature: 0.6,
  });
  return { spoken: out.spoken, brain: "gemini" };
}
