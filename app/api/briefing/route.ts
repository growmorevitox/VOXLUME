import { z } from "zod";
import { writeBriefing, sections, type BriefingData } from "@/lib/ai/briefing";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";
import { repo, supabaseConfigured } from "@/lib/server/repo";
import { uiContext } from "@/lib/server/tool-context";
import { runTool } from "@/lib/tools/execute";

/**
 * POST /api/briefing → { sections, spoken, brain, demo }
 * Combines calendar, YouTube, calls, watchlist and tasks (via the daily_briefing
 * tool, so it's logged and blocked while paused) and phrases it for speech.
 * Body (no Supabase only): { openTasks } — with Supabase, tasks are read from the DB.
 */
const Body = z.object({
  openTasks: z.array(z.object({ title: z.string().max(200), dueAt: z.string().max(40).optional() })).max(50).default([]),
  paused: z.boolean().default(false),
});

export async function POST(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "briefing", 10);
  if (denied) return denied;
  const b = Body.safeParse(await req.json().catch(() => ({})));
  if (!b.success) return jsonError("bad_request", "Invalid body", 400);
  try {
    const ctx = uiContext();
    ctx.openTasks = supabaseConfigured()
      ? (await repo().tasks.list()).filter((t) => !t.done).map((t) => ({ title: t.title, dueAt: t.dueAt }))
      : b.data.openTasks;
    const outcome = await runTool("daily_briefing", {}, ctx, { paused: b.data.paused });
    if (outcome.status === "blocked") return jsonError("paused", outcome.error, 423);
    if (outcome.status !== "ok") return jsonError("upstream", outcome.status === "error" ? outcome.error : "Briefing failed", 502);
    const data = outcome.result as BriefingData;
    const { spoken, brain } = await writeBriefing(data);
    return Response.json({ demo: false, notConnected: data.notConnected ?? [], brain, sections: sections(data), spoken });
  } catch (e) {
    return integrationErrorResponse("Briefing", e);
  }
}
