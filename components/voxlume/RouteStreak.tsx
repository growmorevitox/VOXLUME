"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";

/** Orange→cyan diagonal light streak that sweeps across on route change. */
export function RouteStreak() {
  const pathname = usePathname();
  const first = useRef(true);
  const [key, setKey] = useState<string | null>(null);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setKey(pathname + Date.now());
  }, [pathname]);
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden>
      <AnimatePresence>
        {key && (
          <motion.div
            key={key}
            initial={{ x: "-60vw", opacity: 0 }}
            animate={{ x: "160vw", opacity: [0, 1, 1, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: [0.4, 0, 0.2, 1] }}
            onAnimationComplete={() => setKey(null)}
            className="absolute -top-1/2 h-[200vh] w-24 rotate-[24deg] blur-md"
            style={{
              background: "linear-gradient(90deg, transparent, rgba(255,122,26,.55), rgba(255,176,103,.6), rgba(60,200,255,.55), transparent)",
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
