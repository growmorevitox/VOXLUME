import { recall, recallConfigured } from "@/lib/integrations/recall";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";
import { repo } from "@/lib/server/repo";
import { serverState } from "@/lib/server/state";
import { uiContext } from "@/lib/server/tool-context";
import { runTool } from "@/lib/tools/execute";

/**
 * GET  /api/meetings/bot?eventId=…  → { demo, meeting } (polls Recall if webhooks are quiet)
 * POST /api/meetings/bot { meetUrl, eventId? } → creates an APPROVAL request (send_notetaker);
 *      the bot only joins after the owner approves.
 */
export async function GET(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "meetings", 120);
  if (denied) return denied;
  const eventId = new URL(req.url).searchParams.get("eventId") ?? "";
  if (!/^[\w@.-]{1,200}$/.test(eventId)) return jsonError("bad_request", "Missing or bad eventId", 400);
  try {
    const m = await repo().meetings.byEvent(eventId);
    return Response.json({ demo: !recallConfigured(), meeting: m ? await recall.refresh(m) : null });
  } catch (e) {
    return integrationErrorResponse("Recall.ai", e);
  }
}

export async function POST(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "meetings", 30);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as { meetUrl?: string; eventId?: string } | null;
  try {
    const outcome = await runTool("send_notetaker", { meetUrl: b?.meetUrl, eventId: b?.eventId }, uiContext(), { paused: await serverState.isPaused() });
    if (outcome.status === "blocked") return jsonError("paused", outcome.error, 423);
    if (outcome.status === "error") return jsonError("bad_request", outcome.error, 400);
    return Response.json({ outcome });
  } catch (e) {
    return integrationErrorResponse("Recall.ai", e);
  }
}
