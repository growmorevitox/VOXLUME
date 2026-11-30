import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { allowedEmail, googleAuthConfigured } from "@/auth";

/**
 * Owner-only gate. In DEMO mode (Google not configured) the app is open.
 * Once Google OAuth is configured, every page requires a session whose email
 * equals ALLOWED_EMAIL (fails closed if unset); API routes get 401 JSON.
 * Webhooks are excluded (they verify signatures instead).
 */
export async function proxy(req: NextRequest) {
  if (!googleAuthConfigured()) return NextResponse.next();
  const secure = req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  const token = await getToken({ req, secret: process.env.AUTH_SECRET!, secureCookie: secure });
  const email = typeof token?.email === "string" ? token.email.toLowerCase() : null;
  const owner = allowedEmail();
  if (owner && email === owner) return NextResponse.next();

  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/"))
    return NextResponse.json(
      { error: { code: email ? "forbidden" : "unauthorized", message: email ? "This account is not allowed." : "Sign in with the owner Google account." } },
      { status: email ? 403 : 401 },
    );
  const url = new URL("/signin", req.nextUrl);
  url.searchParams.set("callbackUrl", pathname + search);
  if (email) url.searchParams.set("error", "AccessDenied");
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/auth|api/webhooks|signin|_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/|sw.js|offline.html).*)"],
};
