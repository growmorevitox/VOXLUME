import { calls, callsConfigured } from "@/lib/integrations/calls";
import { limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";

/** GET → current/last live call (polled every ~2s by the Calls screen while visible). */
export async function GET(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "calls-live", 120);
  if (denied) return denied;
  try {
    const live = await calls.live();
    // Hide finished calls after 30 minutes.
    const stale = live?.status === "ended" && Date.now() - Date.parse(live.startedAt) > 30 * 60_000;
    return Response.json({ demo: !callsConfigured(), live: stale ? null : live });
  } catch (e) {
    return integrationErrorResponse("Calls", e);
  }
}
