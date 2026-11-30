"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { MoreHorizontal } from "lucide-react";
import { NAV } from "@/lib/nav";
import { useVoxlume } from "@/lib/store/voxlume-store";
import { useVoice } from "@/lib/voice/voice-context";
import { cn } from "@/lib/utils";
import { VoxlumeCore } from "./VoxlumeCore";

const PRIMARY = ["/youtube", "/meetings", "/stocks"];

function Item({ href, label, icon: Icon, pathname }: (typeof NAV)[number] & { pathname: string }) {
  const active = pathname.startsWith(href);
  return (
    <Link href={href} className={cn("flex flex-1 flex-col items-center gap-0.5 py-2", active ? "text-u-peach" : "text-u-muted")}>
      <Icon className="size-5" />
      <span className="font-mono text-[9px] tracking-wider uppercase">{label}</span>
    </Link>
  );
}

/** Fixed mobile bottom navigation with a large central orb action. */
export function MobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { orb, settings } = useVoxlume();
  const voice = useVoice();
  const [more, setMore] = useState(false);
  const items = NAV.filter((n) => PRIMARY.includes(n.href));
  const rest = NAV.filter((n) => !PRIMARY.includes(n.href) && n.href !== "/core");


  return (
    <>
      <AnimatePresence>
        {more && (
          <motion.div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMore(false)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              className="absolute inset-x-3 bottom-[calc(96px+env(safe-area-inset-bottom))] grid grid-cols-4 gap-2 rounded-[22px] border-[1.5px] border-hud-line bg-[#0b1120]/95 p-3"
            >
              {rest.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMore(false)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl py-3",
                    pathname.startsWith(href) ? "bg-u-orange/15 text-u-peach" : "text-u-muted",
                  )}
                >
                  <Icon className="size-5" />
                  <span className="font-mono text-[10px] uppercase">{label}</span>
                </Link>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-hud-line bg-[#070b16]/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="relative mx-auto flex max-w-md items-end px-2">
          <Item {...items[0]} pathname={pathname} />
          <Item {...items[1]} pathname={pathname} />
          <div className="flex w-24 shrink-0 justify-center">
            <button
              aria-label="Open VOXLUME core"
              onClick={() => router.push("/core?listen=1")}
              className="-mt-8 rounded-full bg-[#060912] p-1 shadow-[0_0_30px_rgba(255,122,26,.45)] ring-1 ring-u-orange/40"
            >
              <VoxlumeCore getLevel={voice.getLevel} state={settings.paused ? "idle" : orb} size={68} />
            </button>
          </div>
          <Item {...items[2]} pathname={pathname} />
          <button
            onClick={() => setMore((v) => !v)}
            className={cn("flex flex-1 flex-col items-center gap-0.5 py-2", more ? "text-u-peach" : "text-u-muted")}
            aria-expanded={more}
          >
            <MoreHorizontal className="size-5" />
            <span className="font-mono text-[9px] tracking-wider uppercase">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
