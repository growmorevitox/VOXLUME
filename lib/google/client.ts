import "server-only";
import { google } from "googleapis";
import { getToken } from "next-auth/jwt";
import { headers } from "next/headers";
import { googleAuthConfigured } from "@/auth";
import { open } from "@/lib/crypto/secret-box";
import { IntegrationError, notConnected } from "@/lib/integrations/errors";

export interface GoogleCtx {
  email: string;
  scopes: string[];
  auth: InstanceType<typeof google.auth.OAuth2>;
}

/**
 * GOOGLE_API_ROOT_URL is a test-only hook (points every Google API, the token
 * endpoint and uploads at a mock server). Leave unset in normal use.
 */
export const googleRoot = () => process.env.GOOGLE_API_ROOT_URL?.trim().replace(/\/$/, "") || null;
/** Extra client options for google.youtube()/calendar()/… (test root override). */
export const apiOpts = () => (googleRoot() ? { rootUrl: `${googleRoot()}/` } : {});

/** Refreshed access tokens, kept in memory only (never logged or sent to the browser). */
const refreshed = new Map<string, { at: string; exp: number }>();

async function readJwt() {
  const h = await headers();
  const secret = process.env.AUTH_SECRET!;
  const https = (h.get("x-forwarded-proto") ?? "").startsWith("https") || process.env.NEXT_PUBLIC_APP_URL?.startsWith("https");
  return (
    (await getToken({ req: { headers: h }, secret, secureCookie: Boolean(https) })) ??
    (await getToken({ req: { headers: h }, secret, secureCookie: !https }))
  );
}

async function refreshAccessToken(refreshToken: string) {
  let res: Response;
  try {
    res = await fetch(googleRoot() ? `${googleRoot()}/token` : "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });
  } catch {
    throw new IntegrationError("Google", 0, "network", "Google: network error while refreshing the session.");
  }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !j.access_token)
    throw new IntegrationError("Google", 401, "auth", "Google session expired or access was revoked — sign in again.");
  return { at: j.access_token, exp: Math.floor(Date.now() / 1000) + (j.expires_in ?? 3600) };
}

/**
 * Authorised Google client for the signed-in owner, or null when Google
 * isn't configured. Throws a 401 IntegrationError if not signed in.
 */
export async function googleCtx(): Promise<GoogleCtx | null> {
  if (!googleAuthConfigured()) return null;
  const token = await readJwt();
  const email = typeof token?.email === "string" ? token.email.toLowerCase() : null;
  if (!token || !email) throw notConnected("Google", "Connect your Google account: Settings → Google → Connect Google.");

  let at = typeof token.at === "string" ? token.at : undefined;
  let exp = typeof token.atExp === "number" ? token.atExp : 0;
  const now = Math.floor(Date.now() / 1000);
  if (!at || exp - 60 < now) {
    const cached = refreshed.get(email);
    if (cached && cached.exp - 60 > now) ({ at, exp } = cached);
    else {
      const rt = typeof token.rt === "string" ? open(token.rt) : null;
      if (!rt) throw new IntegrationError("Google", 401, "auth", "Google session expired — sign in again.");
      const fresh = await refreshAccessToken(rt);
      refreshed.set(email, fresh);
      ({ at, exp } = fresh);
    }
  }
  const auth = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
  auth.setCredentials({ access_token: at, expiry_date: exp * 1000 });
  return { email, scopes: (token.scopes as string[] | undefined) ?? [], auth };
}
