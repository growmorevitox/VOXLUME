import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { allowedEmail, auth, googleAuthConfigured } from "@/auth";
import { isAdmin, signInWithGoogle } from "@/app/actions/auth";
import { HudBackground } from "@/components/voxlume/HudBackground";
import { VoxlumeCore } from "@/components/voxlume/VoxlumeCore";
import { Wordmark } from "@/components/voxlume/Wordmark";
import { loadRuntimeConfig } from "@/lib/server/runtime-config";
import { AdminLoginForm } from "./AdminLoginForm";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  AccessDenied: "Only the owner's Google account can sign in to VOXLUME.",
  Configuration: "Google sign-in is misconfigured — check the Google keys in Settings and the redirect URI.",
  OAuthCallbackError: "Google sign-in was cancelled or failed. Try again.",
};

async function SignInCard({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  await connection();
  await loadRuntimeConfig();
  const { error, callbackUrl } = await searchParams;
  const next = callbackUrl?.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/core";
  if (await isAdmin()) redirect(next);
  const google = googleAuthConfigured();
  if (google) {
    const s = await auth();
    if (s?.user?.email && s.user.email.toLowerCase() === allowedEmail()) redirect(next);
  }
  return (
    <div className="relative z-10 w-full max-w-sm rounded-[22px] border-[1.5px] border-hud-line bg-glass p-7 text-center backdrop-blur-xl">
      <div className="flex justify-center">
        <VoxlumeCore state="idle" size={130} />
      </div>
      <h1 className="mt-3 flex justify-center">
        <Wordmark size="lg" tagline className="items-center" />
      </h1>
      <p className="mt-2 font-mono text-[11px] tracking-[0.2em] text-u-muted uppercase">Private · owner access only</p>
      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-u-danger/40 bg-u-danger/10 px-3 py-2 text-sm text-red-700">
          {ERRORS[error] ?? "Sign-in failed. Try again."}
        </p>
      )}

      <AdminLoginForm callbackUrl={next} />

      {google && (
        <>
          <div className="my-5 flex items-center gap-3 font-mono text-[10px] tracking-[0.2em] text-u-muted">
            <span className="h-px flex-1 bg-hud-line" /> OR <span className="h-px flex-1 bg-hud-line" />
          </div>
          <form action={signInWithGoogle}>
            <input type="hidden" name="callbackUrl" value={next} />
            <button className="flex w-full items-center justify-center gap-2.5 rounded-full border border-hud-line bg-white px-4 py-3 font-grotesk text-sm font-bold text-ink shadow-soft transition hover:bg-surface">
              <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              Sign in with Google
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <HudBackground />
      <Suspense fallback={<div className="relative z-10"><VoxlumeCore state="thinking" size={130} /></div>}>
        <SignInCard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
