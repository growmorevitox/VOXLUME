import "server-only";
import { z } from "zod";
import { calendar } from "@/lib/integrations/calendar";
import { calls } from "@/lib/integrations/calls";
import { market } from "@/lib/integrations/market";
import { BOT_NAME, recall } from "@/lib/integrations/recall";
import { youtube } from "@/lib/integrations/youtube";
import { repo } from "@/lib/server/repo";
import { defineTool, type ToolDef } from "./types";

const ticker = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[A-Za-z0-9.&-]+$/, "Ticker may contain letters, digits, '.', '&', '-'")
  .describe("Ticker symbol, e.g. RELIANCE, TCS, AAPL. NSE/BSE tickers without suffix.");
const exchange = z.enum(["NSE", "BSE", "US"]).optional().describe("NSE, BSE or US. Omit to use the watchlist entry (default NSE).");

/** Resolve the exchange: explicit → watchlist → NSE. */
async function resolveExchange(t: string, ex?: "NSE" | "BSE" | "US") {
  if (ex) return ex;
  const wl = await market.watchlist();
  return wl.tickers.find((w) => w.ticker === t.toUpperCase())?.exchange ?? "NSE";
}

/**
 * VOXLUME tool registry. Read-only tools run automatically; tools with
 * needsApproval create an approval request and only run after the owner
 * approves. Stock tools are research-only: there is no trading tool.
 */
export const TOOLS = [
  // ── YouTube ──────────────────────────────────────────────────────────────
  defineTool({
    name: "get_channel_stats",
    description: "Get the owner's YouTube channel overview: name, subscribers, total views, video count.",
    schema: z.object({}),
    needsApproval: false,
    handler: () => youtube.channelStats(),
  }),
  defineTool({
    name: "get_analytics",
    description: "YouTube analytics totals for the last N days: views, watch hours, net subscribers, average view duration, best day.",
    schema: z.object({ range: z.number().int().min(1).max(90).default(28).describe("Number of days, typically 7, 28, 60 or 90") }),
    needsApproval: false,
    handler: ({ range }) => youtube.analytics(range),
  }),
  defineTool({
    name: "list_recent_videos",
    description: "List recent uploads with views, likes, comments, CTR and average % viewed, plus scheduled videos.",
    schema: z.object({ limit: z.number().int().min(1).max(20).default(8) }),
    needsApproval: false,
    handler: ({ limit }) => youtube.recentVideos(limit),
  }),
  defineTool({
    name: "generate_video_ideas",
    description: "Get context for new video ideas based on the channel's top performers and an optional topic. Use the returned context to write 3-5 specific ideas.",
    schema: z.object({ topic: z.string().max(200).optional() }),
    needsApproval: false,
    handler: async ({ topic }) => {
      const { videos } = await youtube.recentVideos(8);
      const top = [...videos].sort((a, b) => b.views - a.views).slice(0, 4).map((v) => ({ title: v.title, views: v.views }));
      return { topic: topic ?? null, topPerformers: top, instruction: "Write 3-5 specific, non-clickbait ideas with a one-line angle each." };
    },
  }),
  defineTool({
    name: "write_script",
    description: "Prepare a YouTube script brief (hooks, titles, outline, description, tags, thumbnail text) for an idea and target length.",
    schema: z.object({
      idea: z.string().min(3).max(300),
      length: z.enum(["short", "10min", "18min"]).default("10min").describe("short = ≤60s Short; 10min; 18min"),
    }),
    needsApproval: false,
    handler: async ({ idea, length }) => ({
      idea,
      length,
      instruction: "Write: 3 hooks, 3 titles (<70 chars), outline, description with chapters, 8-12 tags, 3 thumbnail texts (≤3 words).",
    }),
  }),
  defineTool({
    name: "draft_comment_replies",
    description: "Fetch recent comments (optionally for one video) so you can draft friendly replies. Drafting never posts anything.",
    schema: z.object({ videoId: z.string().max(64).optional() }),
    needsApproval: false,
    handler: async ({ videoId }) => {
      const { demo, comments } = await youtube.comments(videoId);
      return { demo, comments: comments.slice(0, 8), instruction: "Draft short, warm replies in the commenter's language. Posting requires post_comment_reply (approval)." };
    },
  }),
  defineTool({
    name: "post_comment_reply",
    description: "Publish a reply to a YouTube comment. REQUIRES the owner's approval.",
    schema: z.object({ commentId: z.string().min(1).max(64), text: z.string().min(1).max(1000) }),
    needsApproval: true,
    describe: ({ text }) => ({ title: "Post comment reply", summary: text.length > 80 ? text.slice(0, 80) + "…" : text }),
    handler: ({ commentId, text }) => youtube.postReply(commentId, text),
  }),
  defineTool({
    name: "schedule_upload",
    description: "Schedule a video upload with metadata. REQUIRES approval and the Allow Uploads permission.",
    schema: z.object({
      title: z.string().min(1).max(100),
      description: z.string().max(5000).default(""),
      tags: z.array(z.string().max(60)).max(30).default([]),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      time: z.string().regex(/^\d{2}:\d{2}$/),
      visibility: z.enum(["public", "unlisted", "private"]).default("public"),
      file: z.string().max(260).optional(),
      fileRef: z.string().max(64).optional().describe("Browser-side handle of the selected file"),
      fileType: z.string().max(100).regex(/^(video\/[\w.+-]+)?$/).optional(),
      fileSize: z.number().int().positive().max(256 * 1024 ** 3).optional(),
    }),
    needsApproval: true,
    describe: (i) => ({ title: `Upload “${i.title}”`, summary: `${i.date} ${i.time} IST · ${i.visibility}${i.file ? ` · ${i.file}` : ""}` }),
    handler: async (i, ctx) => {
      const r = await youtube.createUploadSession(i);
      if ("uploadUrl" in r && r.uploadUrl && i.fileRef) ctx.effects.push({ kind: "upload.start", uploadUrl: r.uploadUrl, fileRef: i.fileRef, title: i.title });
      return "uploadUrl" in r ? { ...r, uploadUrl: r.uploadUrl ? "(issued to browser)" : null } : r;
    },
  }),

  // ── Calendar & meetings ─────────────────────────────────────────────────
  defineTool({
    name: "list_events",
    description: "List Google Calendar events (IST) for today, tomorrow or the next 7 days, with Meet links.",
    schema: z.object({ range: z.enum(["today", "tomorrow", "week"]).default("today") }),
    needsApproval: false,
    handler: ({ range }) => calendar.listEvents(range),
  }),
  defineTool({
    name: "create_event",
    description: "Create a calendar event. Inviting guests REQUIRES approval. Times are IST.",
    schema: z.object({
      title: z.string().min(1).max(200),
      start: z.string().min(10).max(40).describe("ISO date-time, e.g. 2026-12-04T15:00 (IST)"),
      durationMin: z.number().int().min(5).max(480).default(30),
      guests: z.array(z.email()).max(20).default([]),
      meet: z.boolean().default(true),
    }),
    needsApproval: (i) => i.guests.length > 0,
    describe: (i) => ({ title: "Create event with guests", summary: `${i.title} · ${i.start} IST · ${i.guests.join(", ")}` }),
    handler: (i) => calendar.createEvent(i),
  }),
  defineTool({
    name: "send_notetaker",
    description: `Send the AI note-taker bot (display name "${BOT_NAME}") to a Google Meet. REQUIRES approval.`,
    schema: z.object({
      meetUrl: z.url().regex(/^https:\/\/meet\.google\.com\//, "Must be a Google Meet link"),
      eventId: z.string().max(128).optional(),
    }),
    needsApproval: true,
    describe: (i) => ({ title: "Send AI note-taker", summary: `${i.meetUrl.replace("https://", "")} · bot name “${BOT_NAME}”` }),
    handler: async (i, ctx) => {
      const r = await recall.sendBot(i.meetUrl, i.eventId);
      ctx.effects.push({ kind: "notetaker.started", eventId: i.eventId, meetUrl: i.meetUrl, botName: r.botName });
      return r;
    },
  }),

  // ── Calls ────────────────────────────────────────────────────────────────
  defineTool({
    name: "get_call_log",
    description: "Recent phone calls handled by the AI receptionist: caller, time, duration, intent (Brand Deal / Personal / Spam), summary, missed.",
    schema: z.object({ limit: z.number().int().min(1).max(50).default(10) }),
    needsApproval: false,
    handler: ({ limit }) => calls.log(limit),
  }),
  defineTool({
    name: "start_call",
    description: "Place an outbound phone call (call back). REQUIRES approval.",
    schema: z.object({ to: z.string().min(5).max(30), caller: z.string().max(100).optional() }),
    needsApproval: true,
    describe: (i) => ({ title: `Call ${i.caller ?? i.to}`, summary: `${i.to} · via Twilio` }),
    handler: (i) => calls.startCall(i.to),
  }),

  // ── Stocks (research only) ──────────────────────────────────────────────
  defineTool({
    name: "get_stock_snapshot",
    description: "Price, % change, SMA50, SMA200, RSI(14), 52-week range and volume for a ticker. Indicators are computed in code. Research only.",
    schema: z.object({ ticker, exchange }),
    needsApproval: false,
    handler: async ({ ticker, exchange }) => market.snapshot(ticker, await resolveExchange(ticker, exchange)),
  }),
  defineTool({
    name: "analyse_stock",
    description: "Indicators + recent headlines for a neutral research note (trend, key levels, risks, what to monitor). Never give buy/sell advice.",
    schema: z.object({ ticker, exchange }),
    needsApproval: false,
    handler: async ({ ticker, exchange }) => {
      const ex = await resolveExchange(ticker, exchange);
      return {
        ...(await market.snapshot(ticker, ex)),
        headlines: (await market.news(ticker, ex)).headlines,
        rules: "Research only. Neutral language. No buy/sell/hold calls, no price targets, no return guarantees.",
      };
    },
  }),

  // ── Memory & tasks ──────────────────────────────────────────────────────
  defineTool({
    name: "remember",
    description: "Suggest saving a long-term fact about the owner (shown as a 'Save this?' card; the owner decides).",
    schema: z.object({
      key: z.string().min(1).max(40).describe("Category: Name, Channel, Niche, Upload days, Likes, Voice, or a short label"),
      fact: z.string().min(2).max(500),
    }),
    needsApproval: false,
    handler: async ({ key, fact }, ctx) => {
      ctx.effects.push({ kind: "memory.suggest", key, value: fact });
      return { suggested: true, note: "Owner will confirm with 'Save this?'." };
    },
  }),
  defineTool({
    name: "forget",
    description: "Delete a stored memory by its id (ids are listed in the system prompt).",
    schema: z.object({ id: z.string().min(1).max(64) }),
    needsApproval: false,
    handler: async ({ id }, ctx) => {
      if (!ctx.memoryIds.includes(id)) return { ok: false, error: "No memory with that id." };
      if (ctx.persist && !(await repo().memories.remove(id))) return { ok: false, error: "No memory with that id." };
      ctx.effects.push({ kind: "memory.forget", id });
      return { ok: true };
    },
  }),
  defineTool({
    name: "add_task",
    description: "Add a task to the owner's task list.",
    schema: z.object({
      title: z.string().min(1).max(200),
      dueAt: z.string().max(40).optional().describe("Optional ISO date-time (IST)"),
    }),
    needsApproval: false,
    handler: async ({ title, dueAt }, ctx) => {
      const due = dueAt && !Number.isNaN(Date.parse(dueAt)) ? new Date(/[zZ]|[+-]\d\d:\d\d$/.test(dueAt) ? dueAt : `${dueAt}+05:30`).toISOString() : undefined;
      if (ctx.persist) {
        const t = await repo().tasks.add({ title, dueAt: due, source: "conversation" });
        ctx.effects.push({ kind: "task.add", id: t.id, title: t.title, dueAt: t.dueAt, source: "conversation" });
      } else ctx.effects.push({ kind: "task.add", title, dueAt: due, source: "conversation" });
      return { added: true, title, dueAt: due ?? null };
    },
  }),
  defineTool({
    name: "daily_briefing",
    description: "Gather today's calendar, YouTube stats, calls, watchlist movers and open tasks for a concise spoken briefing.",
    schema: z.object({}),
    needsApproval: false,
    handler: async (_i, ctx) => {
      // Each source is optional: anything not connected yet is listed in `notConnected` and skipped.
      const notConnected: string[] = [];
      const soft = <T,>(name: string, p: Promise<T>) =>
        p.catch((e: unknown) => {
          notConnected.push(name);
          if (!(e instanceof Error) || !("code" in e) || (e as { code?: string }).code !== "setup") console.warn(`[briefing] ${name}:`, (e as Error)?.message);
          return null;
        });
      const [events, stats, log, wl] = await Promise.all([
        soft("Google Calendar", calendar.listEvents("today")),
        soft("YouTube", youtube.analytics(7)),
        soft("Calls", calls.log(10)),
        soft("Market data", market.watchlist()),
      ]);
      // Watchlist movers for the briefing (cached series; failures are skipped).
      const snaps = (await Promise.all((wl?.connected ? wl.tickers : []).slice(0, 8).map((t) => market.snapshot(t.ticker, t.exchange).catch(() => null)))).filter(
        (x): x is NonNullable<typeof x> => x !== null,
      );
      const day = 86_400_000;
      return {
        notConnected,
        nowIST: ctx.now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
        events: (events?.events ?? []).map((e) => ({ title: e.title, start: e.start, meet: Boolean(e.meetUrl) })),
        youtube7d: stats ? { views: stats.views, watchHours: stats.watchHours, netSubscribers: stats.netSubscribers } : null,
        calls24h: (log?.calls ?? [])
          .filter((c) => ctx.now.getTime() - new Date(c.startedAt).getTime() < day)
          .map((c) => ({ caller: c.caller, intent: c.intent, missed: c.missed })),
        topMovers: snaps.sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0)).slice(0, 2).map((s) => ({ ticker: s.ticker, changePct: s.changePct })),
        openTasks: ctx.openTasks.slice(0, 6),
      };
    },
  }),
] as const satisfies readonly ToolDef[];

export type ToolName = (typeof TOOLS)[number]["name"];

const byName = new Map<string, ToolDef>(TOOLS.map((t) => [t.name, t as unknown as ToolDef]));
export const getTool = (name: string) => byName.get(name);

/** Gemini function declarations generated from the Zod schemas. */
export function functionDeclarations() {
  return TOOLS.map((t) => {
    const schema = z.toJSONSchema(t.schema, { io: "input" }) as Record<string, unknown>;
    delete schema.$schema;
    return { name: t.name, description: t.description, parametersJsonSchema: schema };
  });
}
