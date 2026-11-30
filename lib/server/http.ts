import "server-only";
import { allowedEmail, auth, googleAuthConfigured } from "@/auth";
import { clientKey, rateLimit } from "./rate-limit";

export type ErrorCode = "unauthorized" | "forbidden" | "rate_limited" | "paused" | "bad_request" | "upstream" | "network" | "not_found";

export function jsonError(code: ErrorCode, message: string, status: number, extra: Record<string, unknown> = {}) {
  return Response.json({ error: { code, message, ...extra } }, { status });
}

/**
 * Owner check for protected API routes (defence in depth behind proxy.ts).
 * DEMO mode (Google OAuth not configured): open, there is nothing private to protect.
 * Live: requires an Auth.js session whose email equals ALLOWED_EMAIL (fails closed if unset).
 */
export async function requireOwner(_req: Request): Promise<Response | null> {
  void _req;
  if (!googleAuthConfigured()) return null;
  const owner = allowedEmail();
  if (!owner) return jsonError("forbidden", "ALLOWED_EMAIL is not configured — refusing all access.", 403);
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return jsonError("unauthorized", "Sign in with the owner Google account.", 401);
  if (email !== owner) return jsonError("forbidden", "This account is not allowed.", 403);
  return null;
}

export function limit(req: Request, scope: string, max = 30): Response | null {
  const r = rateLimit(clientKey(req, scope), max);
  return r.ok
    ? null
    : jsonError("rate_limited", `Too many requests — try again in ${r.retryAfter}s.`, 429, { retryAfter: r.retryAfter });
}
