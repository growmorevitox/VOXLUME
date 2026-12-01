import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { ADMIN_COOKIE, verifyAdminToken } from "@/lib/server/admin-auth";

/**
 * The whole site is LOCKED. Every page and API needs either:
 *  - the admin session (username + password login), or
 *  - a Google session (only ALLOWED_EMAIL can ever obtain one).
 * Open paths: sign-in, Auth.js callbacks, signed webhooks, PWA assets.
 */
export async function proxy(req: NextRequest) {
  const secret = process.env.AUTH_SECRET?.trim();
  const isApi = req.nextUrl.pathname.startsWith("/api/");
  let ok = false;
  if (secret) {
    ok = verifyAdminToken(req.cookies.get(ADMIN_COOKIE)?.value);
    if (!ok) {
      const secure = req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
      const token = await getToken({ req, secret, secureCookie: secure }).catch(() => null);
      ok = Boolean(token?.email);
    }
  }
  if (ok) return NextResponse.next();
  if (isApi) return NextResponse.json({ error: { code: "unauthorized", message: "Sign in to VOXLUME first." } }, { status: 401 });
  const url = new URL("/signin", req.nextUrl);
  url.searchParams.set("callbackUrl", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/auth|api/webhooks|signin|_next/static|_next/image|favicon.ico|manifest.webmanifest|pwa/|sw.js|offline.html).*)"],
};
