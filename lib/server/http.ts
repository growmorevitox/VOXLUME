import "server-only";
import { cookies } from "next/headers";
import { allowedEmail, auth, googleAuthConfigured } from "@/auth";
import { ADMIN_COOKIE, verifyAdminToken } from "./admin-auth";
import { clientKey, rateLimit } from "./rate-limit";
import { loadRuntimeConfig } from "./runtime-config";

export type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "rate_limited"
  | "paused"
  | "bad_request"
  | "upstream"
  | "network"
  | "not_found"
  | "not_connected";

export function jsonError(code: ErrorCode, message: string, status: number, extra: Record<string, unknown> = {}) {
  return Response.json({ error: { code, message, ...extra } }, { status });
}

/**
 * Owner check for every protected API route (defence in depth behind proxy.ts).
 * Also loads the API keys saved in Settings, so the route sees them.
 * Allowed: the admin session cookie, or a Google session whose email is ALLOWED_EMAIL.
 */
export async function requireOwner(_req: Request): Promise<Response | null> {
  void _req;
  await loadRuntimeConfig();
  if (!process.env.AUTH_SECRET?.trim()) return jsonError("forbidden", "Server is missing AUTH_SECRET — refusing all access.", 503);
  const jar = await cookies();
  if (verifyAdminToken(jar.get(ADMIN_COOKIE)?.value)) return null;
  if (googleAuthConfigured()) {
    const owner = allowedEmail();
    const session = await auth();
    const email = session?.user?.email?.toLowerCase();
    if (email && owner && email === owner) return null;
    if (email) return jsonError("forbidden", "This account is not allowed.", 403);
  }
  return jsonError("unauthorized", "Sign in to VOXLUME first.", 401);
}

export function limit(req: Request, scope: string, max = 30): Response | null {
  const r = rateLimit(clientKey(req, scope), max);
  return r.ok
    ? null
    : jsonError("rate_limited", `Too many requests — try again in ${r.retryAfter}s.`, 429, { retryAfter: r.retryAfter });
}
