"use client";

import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";

export const popIn = {
  initial: { opacity: 0, scale: 0.88, y: 14 },
  animate: { opacity: 1, scale: 1, y: 0 },
  transition: { type: "spring" as const, stiffness: 320, damping: 26, mass: 0.8 },
};

export const slideUp = (i = 0) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] as const },
});

interface GlassPanelProps extends Omit<HTMLMotionProps<"div">, "title"> {
  title?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  index?: number;
  padded?: boolean;
}

/** Frosted white panel: hairline border, 24px radius, backdrop blur, soft layered shadow. */
export function GlassPanel({ title, icon, action, index = 0, padded = true, className, children, ...rest }: GlassPanelProps) {
  return (
    <motion.div
      {...slideUp(index)}
      className={cn(
        "relative min-w-0 rounded-[24px] border border-hud-line bg-glass backdrop-blur-xl shadow-soft",
        padded && "p-4 sm:p-5",
        className,
      )}
      {...rest}
    >
            {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium tracking-[0.08em] text-u-muted uppercase">
            {icon && <span className="grid size-6 place-items-center rounded-full bg-lavender text-u-cyan [&_svg]:size-3.5">{icon}</span>}
            <span className="truncate">{title}</span>
          </div>
          {action}
        </div>
      )}
      {children as React.ReactNode}
    </motion.div>
  );
}
