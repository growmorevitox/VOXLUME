"use client";

import { useEffect, useRef } from "react";
import { animate, motion, useInView } from "framer-motion";
import { cn } from "@/lib/utils";

/** Pill tabs with an animated active indicator. */
export function SegTabs<T extends string>({
  value,
  onChange,
  options,
  light,
  id,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: React.ReactNode }[];
  light?: boolean;
  id: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "inline-flex max-w-full overflow-x-auto rounded-full border p-1",
        light ? "border-paper-line bg-white" : "border-hud-line bg-white/[0.04]",
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative shrink-0 rounded-full px-3.5 py-1.5 font-grotesk text-xs font-medium whitespace-nowrap transition-colors sm:text-[13px]",
              active ? (light ? "text-white" : "text-ink") : light ? "text-slate-500 hover:text-ink" : "text-u-muted hover:text-white",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className={cn("absolute inset-0 rounded-full", light ? "bg-ink" : "bg-signature")}
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Number that counts up when scrolled into view. */
export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString("en-IN"),
  className,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const prev = useRef(0);
  useEffect(() => {
    if (!inView || !ref.current) return;
    const el = ref.current;
    const controls = animate(prev.current, value, {
      duration: 1.2,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        el.textContent = format(v);
      },
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, inView, format]);
  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {format(0)}
    </span>
  );
}

/** Gradient progress bar. */
export function GradientBar({ value, light, className }: { value: number; light?: boolean; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full", light ? "bg-slate-200/80" : "bg-white/10", className)}
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <motion.div
        className="h-full rounded-full bg-signature"
        initial={{ width: 0 }}
        animate={{ width: `${v}%` }}
        transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

/** Generated thumbnail (fallback when a video has no thumbnail). */
export function Thumb({ title, hue, duration, className, src }: { title: string; hue: number; duration?: string; className?: string; src?: string }) {
  return (
    <div
      className={cn("relative aspect-video overflow-hidden rounded-xl", className)}
      style={{
        background: `radial-gradient(120% 120% at 80% 10%, hsl(${hue} 90% 60% / .9), transparent 55%), radial-gradient(100% 100% at 0% 100%, hsl(${(hue + 180) % 360} 80% 45% / .85), transparent 60%), #0b1022`,
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail
        <img src={src} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <div className="absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(255,255,255,.04)_0_1px,transparent_1px_4px)]" />
      )}
      {!src && <p className="absolute inset-x-2.5 bottom-2 line-clamp-2 font-display text-[11px] leading-tight text-white uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,.8)] sm:text-xs">
        {title}
      </p>}
      {duration && (
        <span className="absolute top-2 right-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">{duration}</span>
      )}
    </div>
  );
}

export function SectionTitle({ children, light, right }: { children: React.ReactNode; light?: boolean; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className={cn("font-grotesk text-base font-bold", light ? "text-ink" : "text-white")}>{children}</h3>
      {right}
    </div>
  );
}

export function PageHeader({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl tracking-wide text-white sm:text-3xl">{title}</h1>
        <span aria-hidden className="mt-2 block h-[3px] w-14 rounded-full bg-signature" />
        {sub && <p className="mt-2 font-mono text-[11px] tracking-[0.18em] text-u-muted uppercase">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** Light-card buttons (paper scope). */
export function PaperButton({
  children,
  variant = "dark",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "dark" | "ghost" | "gradient" }) {
  return (
    <button
      {...rest}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 font-grotesk text-[13px] font-bold transition disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
        variant === "dark" && "bg-ink text-white hover:bg-ink/85",
        variant === "ghost" && "border border-paper-line bg-white text-ink hover:bg-slate-50",
        variant === "gradient" && "bg-signature text-ink shadow-[0_6px_20px_-6px_rgba(255,122,26,.6)] hover:brightness-105",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Dark (HUD) buttons. */
export function HudButton({
  children,
  variant = "glass",
  className,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "glass" | "gradient" | "danger" }) {
  return (
    <button
      {...rest}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 font-grotesk text-[13px] font-bold transition disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
        variant === "glass" && "border border-hud-line bg-white/[0.05] text-white hover:border-white/30 hover:bg-white/10",
        variant === "gradient" && "bg-signature text-ink shadow-[0_6px_24px_-6px_rgba(255,122,26,.7)] hover:brightness-105",
        variant === "danger" && "border border-u-danger/50 bg-u-danger/15 text-red-200 hover:bg-u-danger/25",
        className,
      )}
    >
      {children}
    </button>
  );
}

export const fieldPaper =
  "w-full rounded-xl border border-paper-line bg-white px-3 py-2 font-grotesk text-sm text-ink placeholder:text-slate-400 outline-none focus:border-u-blue focus:ring-2 focus:ring-u-blue/20";
export const fieldHud =
  "w-full rounded-xl border border-hud-line bg-white/[0.04] px-3 py-2 font-grotesk text-sm text-white placeholder:text-u-muted/70 outline-none focus:border-u-cyan/60 focus:ring-2 focus:ring-u-cyan/15";
