"use client";

import { motion } from "framer-motion";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { popIn } from "./GlassPanel";
import { DemoBadge } from "./DemoBadge";

interface ScreenCardProps {
  url: string;
  title?: string;
  demo?: boolean;
  toolbar?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

/** Light "browser window" card — #F7F8FC, 28px radius, traffic lights + URL pill. */
export function ScreenCard({ url, title, demo, toolbar, className, bodyClassName, children }: ScreenCardProps) {
  return (
    <motion.section
      {...popIn}
      className={cn(
        "paper relative overflow-hidden rounded-[28px] border border-paper-line bg-paper text-ink",
        "shadow-[0_30px_80px_-30px_rgba(0,0,0,.75),0_0_0_1px_rgba(255,255,255,.04),0_0_60px_-10px_rgba(46,107,255,.35)]",
        className,
      )}
    >
      <header className="flex items-center gap-3 border-b border-paper-line bg-white/70 px-4 py-2.5 sm:px-5">
        <div className="flex shrink-0 gap-1.5" aria-hidden>
          <span className="size-3 rounded-full bg-[#FF5F57]" />
          <span className="size-3 rounded-full bg-[#FEBC2E]" />
          <span className="size-3 rounded-full bg-[#28C840]" />
        </div>
        <div className="mx-auto flex min-w-0 max-w-md flex-1 items-center justify-center gap-1.5 rounded-full border border-paper-line bg-paper px-3 py-1 font-mono text-[11px] text-slate-500">
          <Lock className="size-3 shrink-0" />
          <span className="truncate">{url}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {toolbar}
          {demo && <DemoBadge light />}
        </div>
      </header>
      {title && <h2 className="sr-only">{title}</h2>}
      <div className={cn("p-4 sm:p-6", bodyClassName)}>{children}</div>
    </motion.section>
  );
}
