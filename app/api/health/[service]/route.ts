import { checkHealth, SERVICES } from "@/lib/server/health";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { serverState } from "@/lib/server/state";
import type { IntegrationId } from "@/lib/integrations/status";

/**
 * GET /api/health/<service>  (gemini | elevenlabs | google | supabase | recall | calls | market | all)
 * Makes the cheapest real authenticated call to each integration.
 * Response: { status: "live" | "demo" | "error", latencyMs, message, warnings[] } — never secrets.
 */
export async function GET(req: Request, { params }: { params: Promise<{ service: string }> }) {
  const denied = (await requireOwner(req)) ?? limit(req, "health", 30);
  if (denied) return denied;
  const { service } = await params;
  if (service === "all") {
    const results = await Promise.all(SERVICES.map(checkHealth));
    return Response.json({ results });
  }
  if (!SERVICES.includes(service as IntegrationId)) return jsonError("not_found", `Unknown service. Use one of: ${SERVICES.join(", ")}, all`, 404);
  const r = await checkHealth(service as IntegrationId);
  await serverState.log({ tool: `health.${service}`, input: {}, result: { status: r.status, message: r.message }, ok: r.status !== "error" });
  return Response.json(r, { headers: { "Cache-Control": "no-store" } });
}
