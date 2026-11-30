"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CalendarClock, CandlestickChart, PhoneMissed, ShieldAlert, Video } from "lucide-react";
import { DemoBadge, GlassPanel } from "@/components/voxlume";
import { relTime, useNow } from "@/lib/hooks";
import { demoCalls } from "@/lib/integrations/mocks/calls";
import { demoCandles, demoWatchlist } from "@/lib/integrations/mocks/market";
import { useApi } from "@/lib/use-api";
import type { CalendarEvent, Video as YtVideo } from "@/lib/types";
import { snapshot } from "@/lib/market/indicators";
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
  const data = useMemo(() => {
    const ref = now ?? new Date();
    const next = (cal.data?.events ?? []).find((e) => new Date(e.end) > ref);
    const sched = vids.data?.scheduled?.[0];
    const missed = demoCalls(ref).filter((c) => c.missed);
    const movers = demoWatchlist
      .map((w) => ({ ...w, s: snapshot(demoCandles(w.ticker)) }))
      .sort((a, b) => Math.abs(b.s.changePct) - Math.abs(a.s.changePct));
    return { next, sched, missed, top: movers[0] };
  }, [now, cal.data, vids.data]);
  const pending = approvals.filter((a) => a.status === "pending").length;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="font-mono text-[11px] tracking-[0.22em] text-u-muted uppercase">Today</h2>
        <DemoBadge />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        <Card
          index={0}
          href="/meetings"
          icon={<CalendarClock />}
          label="Next meeting"
          value={data.next?.title ?? (cal.loading ? "…" : "No more meetings")}
          sub={data.next && now ? `${istTime12(data.next.start)} · ${relTime(data.next.start, now)}` : " "}
        />
        <Card
          index={1}
          href="/youtube"
          accent="orange"
          icon={<Video />}
          label="Scheduled"
          value={data.sched?.title ?? (vids.loading ? "…" : "Nothing scheduled")}
          sub={data.sched ? `${istDay(data.sched.publishedAt)} · ${istTime12(data.sched.publishedAt)}` : "\u00a0"}
        />
        <Card
          index={2}
          href="/calls"
          icon={<PhoneMissed />}
          label="Missed calls"
          value={`${data.missed.length} missed`}
          sub={data.missed.map((c) => c.caller).join(", ")}
        />
        <Card
          index={3}
          href="/stocks"
          accent="orange"
          icon={<CandlestickChart />}
          label="Top mover"
          value={
            <span>
              {data.top.ticker}{" "}
              <span className={data.top.s.changePct >= 0 ? "text-u-success" : "text-red-400"}>
                {data.top.s.changePct >= 0 ? "+" : ""}
                {data.top.s.changePct.toFixed(2)}%
              </span>
            </span>
          }
          sub={`${data.top.exchange} · synthetic demo price`}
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
