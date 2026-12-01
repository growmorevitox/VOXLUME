import { cn } from "@/lib/utils";

/** Shown when an integration isn't connected yet (or data is only stored locally). */
export function DemoBadge({ light, className, label = "NOT CONNECTED" }: { light?: boolean; className?: string; label?: string }) {
  return (
    <span
      title="Not connected — add the API key in Settings → API keys"
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.16em]",
        light
          ? "border-orange-200 bg-orange-50 text-orange-600"
          : "border-u-orange/40 bg-u-orange/10 text-u-peach",
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function LiveBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-u-success/40 bg-u-success/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.16em] text-u-success",
        className,
      )}
    >
      <span className="size-1.5 animate-pulse rounded-full bg-current" />
      LIVE
    </span>
  );
}

export function ModeBadge({ mode, light }: { mode: "live" | "off"; light?: boolean }) {
  return mode === "live" ? <LiveBadge /> : <DemoBadge light={light} />;
}
