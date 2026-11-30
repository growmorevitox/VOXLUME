import { z } from "zod";
import { calls, withDisclosure } from "@/lib/integrations/calls";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";
import { serverState } from "@/lib/server/state";

const Day = z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
const Cfg = z.object({
  greeting: z.string().trim().min(5).max(500),
  from: z.string().regex(/^\d{2}:\d{2}$/),
  to: z.string().regex(/^\d{2}:\d{2}$/),
  days: z.array(Day).max(7),
  collect: z.array(z.string().max(40)).max(10),
  forward: z.boolean(),
  forwardTo: z.string().max(30),
  forwardRule: z.enum(["brand", "all", "personal"]),
});

export async function GET(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "receptionist", 60);
  if (denied) return denied;
  try {
    return Response.json({ cfg: await calls.getReceptionist() });
  } catch (e) {
    return integrationErrorResponse("Calls", e);
  }
}

/** Save + sync to Vapi / ElevenLabs. The greeting always discloses that it's an AI. */
export async function PUT(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "receptionist", 20);
  if (denied) return denied;
  const parsed = Cfg.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("bad_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 400);
  if (parsed.data.forward && !/^\+[1-9]\d{7,14}$/.test(parsed.data.forwardTo.replace(/[\s()-]/g, "")))
    return jsonError("bad_request", "Forwarding number must be in E.164 format, e.g. +919812345678", 400);
  if (await serverState.isPaused()) return jsonError("paused", "VOXLUME is paused — resume it to change the receptionist.", 423);
  try {
    const r = await calls.saveReceptionist(parsed.data);
    await serverState.log({ tool: "receptionist.save", input: { ...parsed.data, greeting: withDisclosure(parsed.data.greeting) }, result: { synced: r.synced, demo: r.demo }, ok: true });
    return Response.json(r);
  } catch (e) {
    return integrationErrorResponse("Calls", e);
  }
}
