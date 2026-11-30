import { cn } from "@/lib/utils";

/**
 * VOXLUME wordmark: "VOX" (voice) in white + "LUME" (light) in the signature
 * gradient, with a small sound-wave mark. `active` animates the bars.
 */
export function Wordmark({ size = "md", active = false, tagline = false, className }: { size?: "sm" | "md" | "lg"; active?: boolean; tagline?: boolean; className?: string }) {
  const text = { sm: "text-base", md: "text-lg sm:text-xl", lg: "text-3xl sm:text-4xl" }[size];
  const bar = { sm: "h-3", md: "h-4", lg: "h-7" }[size];
  return (
    <span className={cn("inline-flex flex-col", className)}>
      <span className="inline-flex items-center gap-2">
        <span className={cn("flex items-center gap-[2px]", bar)} aria-hidden>
          {[0.45, 0.85, 1, 0.7, 0.4].map((h, i) => (
            <span
              key={i}
              className={cn("wave-bar w-[3px] rounded-full bg-signature", !active && "[animation-play-state:paused]")}
              style={{ height: `${h * 100}%`, animationDelay: `${i * 0.12}s` }}
            />
          ))}
        </span>
        <span className={cn("font-display tracking-[0.14em]", text)}>
          <span className="text-white">VOX</span>
          <span className="text-gradient">LUME</span>
        </span>
      </span>
      {tagline && <span className="mt-1 font-mono text-[10px] tracking-[0.28em] text-u-muted uppercase">Your voice. Your command center.</span>}
    </span>
  );
}
