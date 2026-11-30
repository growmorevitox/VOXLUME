import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_S = 5 * 60; // reject replays older/newer than 5 minutes

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const fresh = (ts: number, now = Math.floor(Date.now() / 1000)) => Number.isFinite(ts) && Math.abs(now - ts) <= TOLERANCE_S;

/**
 * Standard Webhooks / Svix scheme (used by Recall.ai).
 * Headers: webhook-id, webhook-timestamp, webhook-signature ("v1,<base64> v1,<base64>")
 * (legacy accounts: svix-id / svix-timestamp / svix-signature).
 * Secret: "whsec_<base64 key>". Signed content: `${id}.${timestamp}.${rawBody}`.
 */
export function verifyStandardWebhook(headers: Headers, rawBody: string, secret: string | undefined): boolean {
  if (!secret) return false;
  const id = headers.get("webhook-id") ?? headers.get("svix-id");
  const ts = headers.get("webhook-timestamp") ?? headers.get("svix-timestamp");
  const sigs = headers.get("webhook-signature") ?? headers.get("svix-signature");
  if (!id || !ts || !sigs || !fresh(Number(ts))) return false;
  let key: Buffer;
  try {
    key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  } catch {
    return false;
  }
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${rawBody}`).digest("base64");
  // Several signatures may be present during secret rotation.
  return sigs.split(" ").some((s) => {
    const [ver, sig] = s.split(",");
    return ver === "v1" && sig !== undefined && safeEqual(sig, expected);
  });
}

/** ElevenLabs: "ElevenLabs-Signature: t=<unix>,v0=<hex hmac-sha256 of `${t}.${body}`>". */
export function verifyElevenLabs(headers: Headers, rawBody: string, secret: string | undefined): boolean {
  if (!secret) return false;
  const h = headers.get("elevenlabs-signature") ?? "";
  const parts = Object.fromEntries(h.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!parts.v0 || !fresh(t)) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  return safeEqual(parts.v0, expected);
}

/**
 * Shared-secret header (Vapi server URL credential). Accepts `x-vapi-secret: <secret>`
 * or `Authorization: Bearer <secret>`, compared in constant time.
 */
export function verifySharedSecret(headers: Headers, secret: string | undefined): boolean {
  if (!secret) return false;
  const given = headers.get("x-vapi-secret") ?? headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return given.length > 0 && safeEqual(given, secret);
}
