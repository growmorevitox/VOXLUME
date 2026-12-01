"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react";
import { adminLogin, type LoginState } from "@/app/actions/auth";

const field =
  "w-full rounded-xl border border-hud-line bg-white/[0.04] px-3.5 py-2.5 font-grotesk text-sm text-white placeholder:text-u-muted/70 outline-none focus:border-u-cyan/60 focus:ring-2 focus:ring-u-cyan/15";

export function AdminLoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(adminLogin, {});
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="mt-6 space-y-2.5 text-left">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <label className="block">
        <span className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-u-muted uppercase">Username</span>
        <input name="username" autoComplete="username" required maxLength={100} defaultValue={state.username} className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-u-muted uppercase">Password</span>
        <span className="relative block">
          <input name="password" type={show ? "text" : "password"} autoComplete="current-password" required maxLength={200} className={`${field} pr-10`} />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute inset-y-0 right-2 grid place-items-center px-1 text-u-muted hover:text-white"
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </span>
      </label>
      {state.error && (
        <p role="alert" className="rounded-xl border border-u-danger/40 bg-u-danger/10 px-3 py-2 text-sm text-red-200">
          {state.error}
        </p>
      )}
      <button
        disabled={pending}
        className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-signature px-4 py-3 font-grotesk text-sm font-bold text-ink transition hover:brightness-105 disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <LockKeyhole className="size-4" />} Sign in
      </button>
    </form>
  );
}
