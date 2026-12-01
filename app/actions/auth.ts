"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, googleAuthConfigured, signIn, signOut } from "@/auth";
import { BASE_SCOPES, UPLOAD_SCOPE } from "@/lib/google/scopes";
import { ADMIN_COOKIE, ADMIN_TTL_S, adminConfigured, checkCredentials, createAdminToken, verifyAdminToken } from "@/lib/server/admin-auth";
import { rateLimit } from "@/lib/server/rate-limit";
import { loadRuntimeConfig } from "@/lib/server/runtime-config";

const safePath = (p: unknown) => (typeof p === "string" && p.startsWith("/") && !p.startsWith("//") ? p : "/core");

export interface LoginState {
  error?: string;
  /** Echoed back so the field stays filled after a failed attempt. */
  username?: string;
}

/** Username + password login (admin). Rate-limited: 5 attempts per 10 minutes per IP. */
export async function adminLogin(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const username = String(formData.get("username") ?? "").slice(0, 100);
  const password = String(formData.get("password") ?? "").slice(0, 200);
  if (!rateLimit(`admin-login:${ip}`, 5, 10 * 60_000).ok) return { username, error: "Too many attempts. Wait 10 minutes and try again." };
  if (!adminConfigured()) return { username, error: "Admin login isn't configured on the server (ADMIN_USERNAME / ADMIN_PASSWORD_HASH / AUTH_SECRET)." };
  if (!checkCredentials(username, password)) return { username, error: "Wrong username or password." };
  (await cookies()).set(ADMIN_COOKIE, createAdminToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_TTL_S,
  });
  redirect(safePath(formData.get("callbackUrl")));
}

export async function signInWithGoogle(formData: FormData) {
  await loadRuntimeConfig();
  if (!googleAuthConfigured()) return;
  await signIn("google", { redirectTo: safePath(formData.get("callbackUrl")) });
}

/** Connect Google while already signed in as admin (YouTube + Calendar access). */
export async function connectGoogle() {
  await loadRuntimeConfig();
  if (!googleAuthConfigured()) return;
  await signIn("google", { redirectTo: "/settings?google=connected" });
}

/** Signs out of everything: admin session and Google session. */
export async function signOutAction() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  await loadRuntimeConfig();
  if (googleAuthConfigured() && (await auth())) await signOut({ redirectTo: "/signin" });
  redirect("/signin");
}

/** Incremental consent: request youtube.upload only when Allow Uploads is enabled. */
export async function grantUploadScope() {
  await loadRuntimeConfig();
  if (!googleAuthConfigured()) return;
  await signIn(
    "google",
    { redirectTo: "/settings?uploads=granted" },
    { scope: [...BASE_SCOPES, UPLOAD_SCOPE].join(" "), prompt: "consent", access_type: "offline", include_granted_scopes: "true" },
  );
}

/** For server components: is the current visitor the admin? */
export async function isAdmin() {
  return verifyAdminToken((await cookies()).get(ADMIN_COOKIE)?.value);
}
