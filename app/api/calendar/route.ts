import { z } from "zod";
import { calendar } from "@/lib/integrations/calendar";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";

/**
 * GET /api/calendar?range=today|tomorrow|week → { demo, events[] } (IST).
 * Creating events goes through /api/approvals (tool: create_event) so that
 * invites to guests always require approval.
 */
export async function GET(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "calendar", 60);
  if (denied) return denied;
  const range = z.enum(["today", "tomorrow", "week"]).safeParse(new URL(req.url).searchParams.get("range") ?? "week");
  if (!range.success) return jsonError("bad_request", "range must be today, tomorrow or week", 400);
  try {
    return Response.json(await calendar.listEvents(range.data));
  } catch (e) {
    return integrationErrorResponse("Google Calendar", e);
  }
}
