"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CalendarClock, CandlestickChart, PhoneMissed, ShieldAlert, Video } from "lucide-react";
import { GlassPanel } from "@/components/voxlume";
import { relTime, useNow } from "@/lib/hooks";
import { useApi } from "@/lib/use-api";
import type { CalendarEvent, CallRecord, WatchItem, Video as YtVideo } from "@/lib/types";
import { useVoxlume } from "@/lib/store/voxlume-store";
import { istDay, istTime12 } from "@/lib/time";
import { cn } from "@/lib/utils";

function Card({
  href,
  icon,
  label,
  value,
  sub,
  index,
  accent = "cyan",
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  index: number;
  accent?: "cyan" | "orange";
}) {
  return (
    <Link href={href} className="group block">
      <GlassPanel index={index} className="h-full transition-colors group-hover:border-white/25">
        <div className="flex items-center justify-between">
          <span className={cn("[&_svg]:size-4", accent === "cyan" ? "text-u-cyan" : "text-u-orange")}>{icon}</span>
          <span className="font-mono text-[10px] tracking-[0.18em] text-u-muted uppercase">{label}</span>
        </div>
        <div className="mt-3 font-grotesk text-[15px] leading-snug font-bold text-white">{value}</div>
        {sub && <div className="mt-1 font-mono text-[11px] text-u-muted">{sub}</div>}
      </GlassPanel>
    </Link>
  );
}

export function TodayCards() {
  const now = useNow();
  const { approvals } = useVoxlume();
  const cal = useApi<{ events: CalendarEvent[] }>("/api/calendar?range=week");
  const vids = useApi<{ scheduled: YtVideo[] }>("/api/youtube/videos?limit=8");
  const log = useApi<{ calls: CallRecord[] }>("/api/calls");
  const wl = useApi<{ connected: boolean; tickers: WatchItem[] }>("/api/watchlist");
  const first = wl.data?.connected ? wl.data.tickers[0] : undefined;
  const snap = useApi<{ quotes: { changePct?: number | null }[] }>(first ? `/api/stocks?quotes=${encodeURIComponent(`${first.ticker}:${first.exchange}`)}` : null);
  const data = useMemo(() => {
    const ref = now ?? new Date();
    const next = (cal.data?.events ?? []).find((e) => new Date(e.end) > ref);
    const sched = vids.data?.scheduled?.[0];
    const missed = (log.data?.calls ?? []).filter((c) => c.missed && ref.getTime() - new Date(c.startedAt).getTime() < 86_400_000);
    return { next, sched, missed };
  }, [now, cal.data, vids.data, log.data]);
  const off = (e: { error: { code: string } | null }) => e.error?.code === "not_connected";
  const chg = snap.data?.quotes?.[0]?.changePct ?? null;
  const pending = approvals.filter((a) => a.status === "pending").length;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="font-mono text-[11px] tracking-[0.22em] text-u-muted uppercase">Today</h2>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        <Card
          index={0}
          href="/meetings"
          icon={<CalendarClock />}
          label="Next meeting"
          value={off(cal) ? "Connect Google" : data.next?.title ?? (cal.loading ? "…" : "No more meetings")}
          sub={data.next && now ? `${istTime12(data.next.start)} · ${relTime(data.next.start, now)}` : " "}
        />
        <Card
          index={1}
          href="/youtube"
          accent="orange"
          icon={<Video />}
          label="Scheduled"
          value={off(vids) ? "Connect YouTube" : data.sched?.title ?? (vids.loading ? "…" : "Nothing scheduled")}
          sub={data.sched ? `${istDay(data.sched.publishedAt)} · ${istTime12(data.sched.publishedAt)}` : "\u00a0"}
        />
        <Card
          index={2}
          href="/calls"
          icon={<PhoneMissed />}
          label="Missed calls"
          value={off(log) ? "Connect calls" : log.loading ? "…" : `${data.missed.length} missed`}
          sub={data.missed.map((c) => c.caller).join(", ") || "\u00a0"}
        />
        <Card
          index={3}
          href="/stocks"
          accent="orange"
          icon={<CandlestickChart />}
          label="Watchlist"
          value={
            !wl.data?.connected ? (
              wl.loading ? "…" : "Connect market data"
            ) : !first ? (
              "Add a symbol"
            ) : (
              <span>
                {first.ticker}{" "}
                {chg != null && (
                  <span className={chg >= 0 ? "text-u-success" : "text-red-400"}>
                    {chg >= 0 ? "+" : ""}
                    {chg.toFixed(2)}%
                  </span>
                )}
              </span>
            )
          }
          sub={first ? `${first.exchange} · research only` : "\u00a0"}
        />
        <Card
          index={4}
          href="/settings"
          icon={<ShieldAlert />}
          label="Approvals"
          value={`${pending} pending`}
          sub="Tap the bell to review"
          accent="orange"
        />
      </div>
    </div>
  );
}
