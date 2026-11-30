import { z } from "zod";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { serverState } from "@/lib/server/state";
import { uiContext } from "@/lib/server/tool-context";
import { runTool } from "@/lib/tools/execute";
import { integrationErrorResponse } from "@/lib/server/integration-response";

/** GET: pending/decided approvals + recent action log. */
export async function GET(req: Request) {
  const denied = await requireOwner(req);
  if (denied) return denied;
  try {
    const [approvals, log, paused] = await Promise.all([serverState.listApprovals(), serverState.listLog(), serverState.isPaused()]);
    return Response.json({ approvals, log, paused });
  } catch (e) {
    return integrationErrorResponse("Supabase", e);
  }
}

const Create = z.object({ tool: z.string().min(1).max(64), payload: z.record(z.string(), z.unknown()), paused: z.boolean().default(false) });

/**
 * POST: a module button requests a tool. Sensitive tools become a pending
 * approval; tools that don't need approval run immediately.
 */
export async function POST(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "approvals", 60);
  if (denied) return denied;
  const parsed = Create.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("bad_request", "Invalid request body", 400);
  const ctx = uiContext();
  let outcome;
  try {
    outcome = await runTool(parsed.data.tool, parsed.data.payload, ctx, { paused: parsed.data.paused });
  } catch (e) {
    return integrationErrorResponse("Supabase", e);
  }
  if (outcome.status === "blocked") return jsonError("paused", outcome.error, 423);
  if (outcome.status === "error") return jsonError("bad_request", outcome.error, 400);
  return Response.json({ outcome, effects: ctx.effects, log: outcome.status === "ok" && outcome.logEntry ? [outcome.logEntry] : [] });
}
