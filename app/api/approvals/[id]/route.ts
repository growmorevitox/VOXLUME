import { z } from "zod";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { serverState } from "@/lib/server/state";
import { uiContext } from "@/lib/server/tool-context";
import { decideApproval } from "@/lib/tools/execute";
import { integrationErrorResponse } from "@/lib/server/integration-response";

const Decide = z.object({
  decision: z.enum(["approved", "rejected"]),
  tool: z.string().min(1).max(64),
  payload: z.record(z.string(), z.unknown()),
  title: z.string().max(200).optional(),
  summary: z.string().max(500).optional(),
  paused: z.boolean().default(false),
});

/** Approve (→ validate + execute + log) or reject a pending action. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = (await requireOwner(req)) ?? limit(req, "approvals", 60);
  if (denied) return denied;
  const { id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) return jsonError("bad_request", "Bad approval id", 400);
  const parsed = Decide.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("bad_request", "Invalid request body", 400);
  const d = parsed.data;
  if (d.decision === "approved" && (d.paused || (await serverState.isPaused())))
    return jsonError("paused", "VOXLUME is paused — resume it in Settings to run actions.", 423);

  const ctx = uiContext("approval");
  let res;
  try {
    res = await decideApproval(id, d.decision, d, ctx);
  } catch (e) {
    return integrationErrorResponse("Supabase", e);
  }
  if (res.error && !res.approval) return jsonError("bad_request", res.error, 400);
  if (res.error) return jsonError("bad_request", res.error, 409, { approval: res.approval });
  const entry = res.outcome?.status === "ok" ? res.outcome.logEntry : undefined;
  return Response.json({ approval: res.approval, outcome: res.outcome, effects: ctx.effects, log: entry ? [entry] : [] });
}
