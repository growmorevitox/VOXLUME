"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { GlassPanel, VoxlumeCore } from "@/components/voxlume";

/** Friendly error screen for any module that throws while rendering. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[voxlume] render error", error.digest ?? error.message);
  }, [error]);
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <GlassPanel className="max-w-md text-center">
        <div className="flex justify-center">
          <VoxlumeCore state="idle" size={110} />
        </div>
        <h1 className="mt-2 font-display text-xl text-white">Something glitched</h1>
        <p className="mt-2 text-sm text-u-muted">This screen hit an unexpected error. Your data is safe — try again, or switch to another module.</p>
        {error.digest && <p className="mt-2 font-mono text-[10px] text-u-muted/70">ref {error.digest}</p>}
        <button onClick={reset} className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-signature px-5 py-2 font-grotesk text-sm font-bold text-ink">
          <RotateCcw className="size-4" /> Try again
        </button>
      </GlassPanel>
    </div>
  );
}
