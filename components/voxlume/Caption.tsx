"use client";

import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";

/** Live caption line under the orb (what VOXLUME is saying / hearing). */
export function Caption({ text, who, className }: { text?: string; who: "user" | "voxlume"; className?: string }) {
  return (
    <div className={cn("min-h-[3.5rem] text-center", className)} aria-live="polite">
      <AnimatePresence mode="wait">
        {text && (
          <motion.p
            key={text.slice(0, 24) + who}
            initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            className="mx-auto max-w-xl font-grotesk text-base leading-snug font-medium sm:text-lg"
          >
            <span className={cn("mr-2 font-mono text-[10px] tracking-[0.2em] uppercase", who === "user" ? "text-u-cyan" : "text-u-orange")}>
              {who === "user" ? "You" : "Voxlume"}
            </span>
            <span className="text-white/90">{text}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
