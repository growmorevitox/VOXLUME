import { calls } from "@/lib/integrations/calls";
import { limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";

/** GET /api/calls → { demo, calls[] } (webhook-fed log; backfills from Vapi on first use). */
export async function GET(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "calls", 60);
  if (denied) return denied;
  try {
    return Response.json(await calls.log(30));
  } catch (e) {
    return integrationErrorResponse("Calls", e);
  }
}
