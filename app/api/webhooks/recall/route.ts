import { after } from "next/server";
import { recall } from "@/lib/integrations/recall";
import { jsonError, limit } from "@/lib/server/http";
import { loadRuntimeConfig } from "@/lib/server/runtime-config";
import { serverState } from "@/lib/server/state";
import { verifyStandardWebhook } from "@/lib/server/webhook-verify";

/**
 * Recall.ai status-change webhook. Verified with RECALL_WEBHOOK_SECRET (whsec_…)
 * BEFORE the body is parsed; acknowledged immediately, heavy work runs after().
 * Configure in Recall: Webhooks → endpoint https://<app>/api/webhooks/recall
 */
interface RecallEvent {
  event?: string;
  data?: { bot?: { id?: string; metadata?: Record<string, string> }; data?: { code?: string } };
}

export async function POST(req: Request) {
  const limited = limit(req, "webhook-recall", 300);
  if (limited) return limited;
  await loadRuntimeConfig(); // webhook secrets may be saved from Settings
  const raw = await req.text();
  if (!process.env.RECALL_WEBHOOK_SECRET?.trim()) return jsonError("forbidden", "Webhook secret not configured", 503);
  if (!verifyStandardWebhook(req.headers, raw, process.env.RECALL_WEBHOOK_SECRET.trim()))
    return jsonError("unauthorized", "Invalid signature", 401);

  let evt: RecallEvent;
  try {
    evt = JSON.parse(raw) as RecallEvent;
  } catch {
    return jsonError("bad_request", "Invalid JSON", 400);
  }
  const botId = evt.data?.bot?.id;
  const code = evt.data?.data?.code ?? evt.event?.replace(/^bot\./, "");
  if (botId && (evt.event === "transcript.done" || evt.event === "recording.done")) {
    after(() => recall.finalize(botId).then(() => undefined).catch(() => undefined));
    return Response.json({ received: true });
  }
  if (!botId || !code || !evt.event?.startsWith("bot.")) return Response.json({ ignored: true });

  after(async () => {
    try {
      const m = await recall.applyStatus(botId, code, evt.data?.bot?.metadata?.event_id);
      await serverState.log({ tool: "webhook.recall", input: { botId, code }, result: { status: m.status }, ok: true });
      if (m.status === "done") await recall.finalize(botId);
    } catch (e) {
      await serverState.log({ tool: "webhook.recall", input: { botId, code }, result: { error: (e as Error).message }, ok: false });
    }
  });
  return Response.json({ received: true });
}
