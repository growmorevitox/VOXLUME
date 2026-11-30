"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { NAV } from "@/lib/nav";
import { useVoxlume } from "@/lib/store/voxlume-store";
import { useVoice } from "@/lib/voice/voice-context";
import { cn } from "@/lib/utils";
import { VoxlumeCore } from "./VoxlumeCore";

/** Slim desktop navigation rail. */
export function NavRail() {
  const pathname = usePathname();
  const { orb, settings } = useVoxlume();
  const voice = useVoice();
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-y-0 left-0 z-40 hidden w-[76px] flex-col items-center gap-1 border-r border-hud-line bg-[#070b16]/70 py-4 backdrop-blur-xl md:flex"
    >
      <Link href="/core" aria-label="VOXLUME core" className="mb-4">
        <VoxlumeCore getLevel={voice.getLevel} state={settings.paused ? "idle" : orb} size={44} />
      </Link>
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex w-14 flex-col items-center gap-1 rounded-xl py-2 transition-colors",
              active ? "text-white" : "text-u-muted hover:text-white",
            )}
          >
            {active && (
              <motion.span
                layoutId="rail-active"
                className="absolute inset-0 rounded-xl border border-u-orange/40 bg-gradient-to-b from-u-orange/20 to-u-cyan/10"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
              />
            )}
            <Icon className={cn("relative size-5", active && "text-u-peach")} />
            <span className="relative font-mono text-[9px] tracking-wider uppercase">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
