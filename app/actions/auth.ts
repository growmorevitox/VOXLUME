"use server";

import { googleAuthConfigured, signIn, signOut } from "@/auth";
import { BASE_SCOPES, UPLOAD_SCOPE } from "@/lib/google/scopes";

const safePath = (p: unknown) => (typeof p === "string" && p.startsWith("/") && !p.startsWith("//") ? p : "/core");

export async function signInWithGoogle(formData: FormData) {
  if (!googleAuthConfigured()) return;
  await signIn("google", { redirectTo: safePath(formData.get("callbackUrl")) });
}

export async function signOutAction() {
  if (!googleAuthConfigured()) return;
  await signOut({ redirectTo: "/signin" });
}

/** Incremental consent: request youtube.upload only when Allow Uploads is enabled. */
export async function grantUploadScope() {
  if (!googleAuthConfigured()) return;
  await signIn(
    "google",
    { redirectTo: "/settings?uploads=granted" },
    { scope: [...BASE_SCOPES, UPLOAD_SCOPE].join(" "), prompt: "consent", access_type: "offline", include_granted_scopes: "true" },
  );
}
