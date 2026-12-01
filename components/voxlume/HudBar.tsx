"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, LogOut, Mic, PauseCircle } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { useVoice } from "@/lib/voice/voice-context";
import { useModes, useOwner, useVoxlume } from "@/lib/store/voxlume-store";
import { istTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ApprovalCard } from "./ApprovalCard";
import { Wordmark } from "./Wordmark";

function IstClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock must start client-side only
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="font-mono text-xs text-white/80 tabular-nums" suppressHydrationWarning>
      {now ? istTime(now, true) : "--:--:--"} <span className="text-u-muted">IST</span>
    </span>
  );
}

/** Top status bar: wordmark, connection status, IST clock, approval bell, account menu. */
export function HudBar() {
  const modes = useModes();
  const { approvals, settings } = useVoxlume();
  const voice = useVoice();
  const owner = useOwner();
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);
  const pending = approvals.filter((a) => a.status === "pending");
  const liveCount = Object.values(modes).filter((m) => m === "live").length;
  const demo = liveCount === 0; // nothing connected yet

  return (
    <header className="sticky top-0 z-30 border-b border-hud-line bg-[#060912]/60 backdrop-blur-xl">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <Wordmark size="md" active={voice.listening || voice.speaking} />
        <span
          className={cn(
            "hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] tracking-[0.18em] sm:inline-flex",
            settings.paused
              ? "border-u-danger/50 bg-u-danger/10 text-red-300"
              : demo
                ? "border-u-orange/40 bg-u-orange/10 text-u-peach"
                : "border-u-success/40 bg-u-success/10 text-u-success",
          )}
        >
          {settings.paused ? <PauseCircle className="size-3" /> : <span className="size-1.5 animate-pulse rounded-full bg-current" />}
          {settings.paused ? "PAUSED" : demo ? "SETUP NEEDED" : `ONLINE · ${liveCount}/7 CONNECTED`}
        </span>
        {/* compact status dot on phones */}
        <span
          className={cn(
            "size-2 rounded-full sm:hidden",
            settings.paused ? "bg-u-danger" : demo ? "bg-u-orange" : "bg-u-success",
          )}
          aria-label={settings.paused ? "Paused" : demo ? "Setup needed" : "Online"}
        />
        <div className="ml-auto flex items-center gap-3">
          {(voice.wakeActive || voice.listening) && (
            <span
              className="flex items-center gap-1.5 rounded-full border border-u-cyan/50 bg-u-cyan/10 px-2.5 py-1 font-mono text-[10px] tracking-wider text-u-cyan"
              role="status"
              title={voice.listening ? "Microphone is on" : "Listening for “Hey Voxlume” in this tab"}
            >
              <Mic className="size-3 animate-pulse" />
              <span className="hidden sm:inline">{voice.listening ? "MIC ON" : "HEY VOXLUME"}</span>
            </span>
          )}
          <IstClock />
          <button
            onClick={() => setOpen((v) => !v)}
            className="relative rounded-full border border-hud-line p-2 text-white/80 transition hover:border-u-orange/50 hover:text-white"
            aria-label={`Approvals (${pending.length} pending)`}
            aria-expanded={open}
          >
            <Bell className="size-4" />
            {pending.length > 0 && (
              <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-u-orange font-mono text-[9px] font-bold text-ink">
                {pending.length}
              </span>
            )}
          </button>
          {owner && (
            <div className="relative">
              <button
                onClick={() => setMenu((v) => !v)}
                className="grid size-8 place-items-center overflow-hidden rounded-full border border-hud-line bg-white/5 font-grotesk text-xs font-bold text-white"
                aria-label={`Account: ${owner.email ?? owner.name}`}
                aria-expanded={menu}
              >
                {owner.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Google avatar, tiny
                  <img src={owner.image} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  (owner.name ?? owner.email ?? "?")[0]
                )}
              </button>
              {menu && (
                <div className="absolute top-10 right-0 z-50 w-60 rounded-2xl border-[1.5px] border-hud-line bg-[#0b1120] p-3 shadow-2xl">
                  <p className="truncate font-grotesk text-sm font-bold text-white">{owner.name}</p>
                  <p className="truncate font-mono text-[11px] text-u-muted">{owner.email ?? (owner.admin ? "Admin login" : "")}</p>
                  <form action={signOutAction} className="mt-3">
                    <button className="flex w-full items-center justify-center gap-1.5 rounded-full border border-hud-line py-1.5 font-grotesk text-xs text-white hover:bg-white/5">
                      <LogOut className="size-3.5" /> Sign out
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-30"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              className="absolute top-14 right-3 z-40 max-h-[70vh] w-[min(94vw,420px)] overflow-y-auto rounded-[22px] border-[1.5px] border-hud-line bg-[#0b1120] p-4 shadow-[0_30px_80px_rgba(0,0,0,.7)]"
            >
              <p className="mb-3 font-mono text-[11px] tracking-[0.18em] text-u-muted uppercase">
                Approvals · {pending.length} pending
              </p>
              <div className="flex flex-col gap-2.5">
                {approvals.length === 0 && <p className="text-sm text-u-muted">Nothing waiting for you.</p>}
                {[...pending, ...approvals.filter((a) => a.status !== "pending").slice(0, 3)].map((a) => (
                  <ApprovalCard key={a.id} approval={a} />
                ))}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}
