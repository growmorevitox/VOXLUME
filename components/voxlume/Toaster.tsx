"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useVoxlume } from "@/lib/store/voxlume-store";
import { cn } from "@/lib/utils";

const icons = { info: Info, success: CheckCircle2, error: XCircle, warning: AlertTriangle };
const tones = {
  info: "text-u-cyan",
  success: "text-u-success",
  error: "text-red-400",
  warning: "text-u-peach",
};

/** Toast stack (bottom-right on desktop, above the mobile nav on phones). */
export function Toaster() {
  const { toasts, dismissToast } = useVoxlume();
  return (
    <div className="pointer-events-none fixed right-3 bottom-28 z-[60] flex w-[min(92vw,360px)] flex-col gap-2 md:right-5 md:bottom-5">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon = icons[t.tone];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 40, scale: 0.92 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, scale: 0.92 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              role="status"
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border-[1.5px] border-hud-line bg-[#0b1120]/90 p-3.5 shadow-2xl backdrop-blur-xl"
            >
              <Icon className={cn("mt-0.5 size-4 shrink-0", tones[t.tone])} />
              <div className="min-w-0 flex-1">
                <p className="font-grotesk text-sm font-bold text-white">{t.title}</p>
                {t.body && <p className="mt-0.5 text-xs text-u-muted">{t.body}</p>}
              </div>
              <button onClick={() => dismissToast(t.id)} className="text-u-muted hover:text-white" aria-label="Dismiss">
                <X className="size-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export { Toaster as Toast };
