"use client";

import Link from "next/link";
import { PlugZap } from "lucide-react";
import type { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** True when an API error means "this integration isn't connected yet". */
export const isNotConnected = (e: ApiError | null | undefined) => e?.code === "not_connected";

/** Friendly card shown instead of data when an integration has no keys yet. */
export function SetupCard({
  service,
  message,
  className,
  compact,
  light,
}: {
  service: string;
  message?: string;
  className?: string;
  compact?: boolean;
  /** For light "paper" screens (YouTube, Calendar). */
  light?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-dashed text-center",
        light ? "border-sky-300 bg-sky-50" : "border-u-cyan/30 bg-u-cyan/[0.04]",
        compact ? "p-3" : "p-6",
        className,
      )}
    >
      <PlugZap className={cn("mx-auto text-u-cyan", compact ? "size-4" : "size-6")} />
      <p className={cn("font-grotesk font-bold", light ? "text-ink" : "text-white", compact ? "mt-1 text-sm" : "mt-2")}>{service} isn&apos;t connected</p>
      <p className={cn("mx-auto mt-1 max-w-sm text-xs", light ? "text-slate-600" : "text-u-muted")}>{message ?? `Add your ${service} key in Settings → API keys, then press Save & test.`}</p>
      <Link
        href="/settings#keys"
        className={cn(
          "mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] uppercase",
          light ? "border-sky-400 bg-white text-sky-700 hover:bg-sky-100" : "border-u-cyan/40 bg-u-cyan/10 text-u-cyan hover:bg-u-cyan/20",
        )}
      >
        Open Settings
      </Link>
    </div>
  );
}
