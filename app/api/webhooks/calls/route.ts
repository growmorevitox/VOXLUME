import { after } from "next/server";
import { calls, provider, type ElevenEvent, type VapiMessage } from "@/lib/integrations/calls";
import { jsonError, limit } from "@/lib/server/http";
import { loadRuntimeConfig } from "@/lib/server/runtime-config";
import { serverState } from "@/lib/server/state";
import { verifyElevenLabs, verifySharedSecret } from "@/lib/server/webhook-verify";

/**
 * Call webhooks (verified BEFORE parsing; fails closed without CALLS_WEBHOOK_SECRET).
 *  - Vapi: set the assistant's Server URL to https://<app>/api/webhooks/calls and add the
 *    header `x-vapi-secret: <CALLS_WEBHOOK_SECRET>` (Server URL credential / custom header).
 *  - ElevenLabs Agents: post-call webhook with HMAC; its signing secret goes in CALLS_WEBHOOK_SECRET.
 * Vapi status/transcript events update the live-call card synchronously (fast);
 * end-of-call reports are classified after the 200 response.
 */
export async function POST(req: Request) {
  const limited = limit(req, "webhook-calls", 600);
  if (limited) return limited;
  await loadRuntimeConfig(); // webhook secrets may be saved from Settings
  const raw = await req.text();
  const secret = process.env.CALLS_WEBHOOK_SECRET?.trim();
  if (!secret) return jsonError("forbidden", "Webhook secret not configured", 503);
  const p = provider();
  const ok = p === "vapi" ? verifySharedSecret(req.headers, secret) : verifyElevenLabs(req.headers, raw, secret);
  if (!ok) return jsonError("unauthorized", "Invalid signature", 401);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError("bad_request", "Invalid JSON", 400);
  }

  if (p === "vapi") {
    const msg = (body as { message?: VapiMessage }).message ?? {};
    if (msg.type === "end-of-call-report") {
      after(async () => {
        try {
          const saved = await calls.handleVapi(msg);
          await serverState.log({ tool: "webhook.calls", input: { type: msg.type, callId: msg.call?.id }, result: saved, ok: true });
        } catch (e) {
          await serverState.log({ tool: "webhook.calls", input: { type: msg.type, callId: msg.call?.id }, result: { error: (e as Error).message }, ok: false });
        }
      });
      return Response.json({ received: true });
    }
    await calls.handleVapi(msg);
    return Response.json({ received: true });
  }

  const evt = body as ElevenEvent;
  after(async () => {
    try {
      const saved = await calls.handleEleven(evt);
      await serverState.log({ tool: "webhook.calls", input: { type: evt.type, id: evt.data?.conversation_id }, result: saved, ok: true });
    } catch (e) {
      await serverState.log({ tool: "webhook.calls", input: { type: evt.type }, result: { error: (e as Error).message }, ok: false });
    }
  });
  return Response.json({ received: true });
}
