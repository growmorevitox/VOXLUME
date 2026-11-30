import { z } from "zod";
import { jsonError, requireOwner } from "@/lib/server/http";
import { serverState } from "@/lib/server/state";
import { integrationErrorResponse } from "@/lib/server/integration-response";

/** Pause VOXLUME server-side: blocks every tool execution and external action. */
export async function GET(req: Request) {
  const denied = await requireOwner(req);
  if (denied) return denied;
  return Response.json({ paused: await serverState.isPaused() });
}

export async function POST(req: Request) {
  const denied = await requireOwner(req);
  if (denied) return denied;
  const parsed = z.object({ paused: z.boolean() }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("bad_request", "Expected { paused: boolean }", 400);
  try {
    await serverState.setPaused(parsed.data.paused);
  } catch (e) {
    return integrationErrorResponse("Supabase", e);
  }
  await serverState.log({ tool: "control.pause", input: parsed.data, result: { paused: parsed.data.paused }, ok: true });
  return Response.json({ paused: await serverState.isPaused() });
}
