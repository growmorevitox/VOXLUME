"use client";

import { useMemo, useState } from "react";
import { Area, ComposedChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BadgeCheck, Clock, Eye, Timer, Users } from "lucide-react";
import { ScreenCard, SetupCard } from "@/components/voxlume";
import { useMounted } from "@/lib/hooks";
import { useApi } from "@/lib/use-api";
import type { ChannelInfo, DailyStat } from "@/lib/types";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { compact, formatDuration, istDate, num } from "@/lib/time";
import { cn } from "@/lib/utils";
import { AnimatedNumber, GradientBar, SegTabs } from "../shared";
import { CommentsTab, IdeasTab, ScheduleTab, ScriptLabTab, VideosTab } from "./tabs";

type Range = "28" | "60" | "90";
type Tab = "videos" | "ideas" | "script" | "comments" | "schedule";

const TABS = [
  { value: "videos", label: "Videos" },
  { value: "ideas", label: "Ideas" },
  { value: "script", label: "Script Lab" },
  { value: "comments", label: "Comments" },
  { value: "schedule", label: "Schedule" },
] as const;

function Kpi({
  icon,
  label,
  value,
  format,
  delta,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  format?: (n: number) => string;
  delta: number;
}) {
  return (
    <div className="rounded-2xl border border-paper-line bg-white p-4 shadow-[0_1px_0_rgba(14,20,36,.03)]">
      <div className="flex items-center gap-2 text-slate-500">
        <span className="grid size-7 place-items-center rounded-lg bg-orange-50 text-u-orange [&_svg]:size-4">{icon}</span>
        <span className="font-mono text-[10px] tracking-[0.16em] uppercase">{label}</span>
      </div>
      <p className="mt-2 font-grotesk text-2xl font-bold text-ink">
        <AnimatedNumber value={value} format={format} />
      </p>
      <p className={cn("mt-0.5 font-mono text-[11px]", delta >= 0 ? "text-emerald-600" : "text-red-600")}>
        {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}% vs prev. period
      </p>
    </div>
  );
}

export function YouTubeView() {
  const mounted = useMounted();
  const [range, setRange] = useState<Range>("28");
  const [tab, setTab] = useState<Tab>("videos");
  const ov = useApi<{ demo: boolean; channel: ChannelInfo; daily: DailyStat[]; yearWatchHours: number }>("/api/youtube/overview?days=180");
  const all = useMemo(() => ov.data?.daily ?? [], [ov.data]);
  const ch: ChannelInfo = ov.data?.channel ?? { id: "", title: "…", handle: "", description: "", subscribers: 0, videoCount: 0, totalViews: 0 };

  const { cur, kpis, yearHours } = useMemo(() => {
    const n = Number(range);
    const cur = all.slice(-n);
    const prev = all.slice(-2 * n, -n);
    const sum = (a: typeof all, k: "views" | "watchHours") => a.reduce((s, d) => s + d[k], 0);
    const net = (a: typeof all) => a.reduce((s, d) => s + d.subscribersGained - d.subscribersLost, 0);
    const avd = (a: typeof all) => a.reduce((s, d) => s + d.avgViewDurationSec, 0) / Math.max(1, a.length);
    const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);
    const prevScale = prev.length ? n / prev.length : 1; // short history → scale the previous period
    const yearHours = ov.data?.yearWatchHours ?? 0;
    return {
      cur,
      yearHours,
      kpis: {
        views: { v: sum(cur, "views"), d: pct(sum(cur, "views"), sum(prev, "views") * prevScale) },
        hours: { v: sum(cur, "watchHours"), d: pct(sum(cur, "watchHours"), sum(prev, "watchHours") * prevScale) },
        subs: { v: net(cur), d: pct(net(cur), net(prev) * prevScale) },
        avd: { v: avd(cur), d: pct(avd(cur), avd(prev)) },
      },
    };
  }, [all, range, ov.data]);

  const chartData = cur.map((d) => ({
    date: istDate(d.date),
    views: d.views,
    subs: d.subscribersGained - d.subscribersLost,
  }));

  if (ov.error?.code === "not_connected")
    return (
      <ScreenCard url="youtube.com">
        <SetupCard
          light
          service="YouTube"
          message="Sign in with the Google account that owns your channel: Settings → Google → Connect Google. (Add your Google OAuth client ID/secret in Settings → API keys first.)"
        />
      </ScreenCard>
    );

  return (
    <ScreenCard
      url={`youtube.com/${ch.handle}`}
      bodyClassName="p-0 sm:p-0"
      toolbar={
        <button onClick={ov.reload} className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-ink" aria-label="Refresh analytics">
          <RefreshCw className={cn("size-3.5", ov.loading && "animate-spin")} />
        </button>
      }
    >
      {ov.error && (
        <div role="alert" className="m-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-bold">Couldn&apos;t load YouTube data</p>
            <p>{ov.error.message}</p>
          </div>
        </div>
      )}
      {/* banner */}
      <div className="relative h-28 overflow-hidden sm:h-40">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(60% 120% at 85% 0%, rgba(255,122,26,.9), transparent 60%), radial-gradient(60% 140% at 10% 100%, rgba(46,107,255,.95), transparent 60%), linear-gradient(120deg,#0b1022,#131c3a)",
          }}
        />
        {ch.bannerUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- channel banner from Google
          <img src={ch.bannerUrl} alt="" className="absolute inset-0 size-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(255,255,255,.7)_1px,transparent_1.5px)] bg-[length:28px_28px] opacity-30" />
        )}
        <p className="absolute right-5 bottom-3 hidden font-display sm:block text-sm tracking-[0.3em] text-white/80 uppercase sm:text-lg">
          {ch.bannerUrl ? "" : ch.title}
        </p>
      </div>

      <div className="px-4 pb-6 sm:px-6">
        {/* channel header */}
        <div className="relative z-10 -mt-10 flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-paper bg-[conic-gradient(from_200deg,#FF7A1A,#FFB067,#3CC8FF,#2E6BFF,#FF7A1A)] shadow-lg sm:size-24">
            {ch.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- channel avatar from Google
              <img src={ch.avatarUrl} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <span className="font-display text-xl text-white drop-shadow sm:text-2xl">
                {ch.title
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 3)
                  .toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 basis-[180px] pb-1 max-sm:pt-11">
            <h1 className="flex items-center gap-1.5 font-grotesk text-xl font-bold text-ink sm:text-2xl">
              {ch.title} <BadgeCheck className="size-5 text-slate-400" />
            </h1>
            <p className="font-mono text-xs text-slate-500">
              {ch.handle} ·{" "}
              <b className="text-ink">
                <AnimatedNumber value={ch.subscribers} />
              </b>{" "}
              subs · {ch.videoCount} videos · {compact(ch.totalViews)} views
            </p>
          </div>
          <SegTabs
            className="max-sm:basis-full max-sm:justify-center"
            id="yt-range"
            light
            value={range}
            onChange={setRange}
            options={[
              { value: "28", label: "28d" },
              { value: "60", label: "60d" },
              { value: "90", label: "90d" },
            ]}
          />
        </div>

        {/* KPIs */}
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi icon={<Eye />} label="Views" value={kpis.views.v} format={(n) => compact(n)} delta={kpis.views.d} />
          <Kpi icon={<Clock />} label="Watch hours" value={kpis.hours.v} format={(n) => compact(n)} delta={kpis.hours.d} />
          <Kpi
            icon={<Users />}
            label="Subscribers"
            value={kpis.subs.v}
            format={(n) => `${n >= 0 ? "+" : ""}${num(n)}`}
            delta={kpis.subs.d}
          />
          <Kpi icon={<Timer />} label="Avg view dur." value={kpis.avd.v} format={formatDuration} delta={kpis.avd.d} />
        </div>

        {/* chart + monetization */}
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="rounded-2xl border border-paper-line bg-white p-4">
            <div className="mb-2 flex flex-wrap items-center gap-4 font-mono text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-4 rounded-sm bg-u-orange" /> Views
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-u-blue" /> Net subscribers
              </span>
              <span className="ml-auto">Last {range} days</span>
            </div>
            <div className="h-56 sm:h-64">
              {mounted && (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 6, right: 4, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="ytViews" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FF7A1A" stopOpacity={0.45} />
                        <stop offset="100%" stopColor="#FF7A1A" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#E3E6EF" strokeDasharray="3 4" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis yAxisId="v" tick={{ fontSize: 10, fill: "#64748b" }} tickLine={false} axisLine={false} tickFormatter={(v) => compact(v)} />
                    <YAxis yAxisId="s" orientation="right" tick={{ fontSize: 10, fill: "#2E6BFF" }} tickLine={false} axisLine={false} width={32} />
                    <Tooltip
                      contentStyle={{ borderRadius: 12, border: "1px solid #E3E6EF", fontSize: 12 }}
                      formatter={(v, n) => [num(Number(v)), n === "views" ? "Views" : "Net subs"]}
                    />
                    <Area yAxisId="v" type="monotone" dataKey="views" stroke="#FF7A1A" strokeWidth={2} fill="url(#ytViews)" />
                    <Line yAxisId="s" type="monotone" dataKey="subs" stroke="#2E6BFF" strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-paper-line bg-white p-4">
            <p className="font-grotesk text-sm font-bold text-ink">Monetization (YPP)</p>
            <p className="mt-0.5 text-xs text-slate-500">Partner Programme requirements</p>
            <div className="mt-4 space-y-4">
              <div>
                <div className="mb-1.5 flex justify-between font-mono text-[11px]">
                  <span className="text-slate-600">Subscribers</span>
                  <span className="text-ink">
                    {compact(ch.subscribers)} / 1K
                  </span>
                </div>
                <GradientBar light value={(ch.subscribers / 1000) * 100} />
              </div>
              <div>
                <div className="mb-1.5 flex justify-between font-mono text-[11px]">
                  <span className="text-slate-600">Watch hours (365d)</span>
                  <span className="text-ink">{compact(yearHours)} / 4K</span>
                </div>
                <GradientBar light value={(yearHours / 4000) * 100} />
              </div>
            </div>
            {ch.subscribers >= 1000 && yearHours >= 4000 && (
              <p className="mt-4 flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                <BadgeCheck className="size-4" /> Both thresholds met
              </p>
            )}
          </div>
        </div>

        {/* tabs */}
        <div className="mt-6">
          <SegTabs id="yt-tabs" light value={tab} onChange={setTab} options={TABS} />
          <div className="mt-4">
            {tab === "videos" && <VideosTab />}
            {tab === "ideas" && <IdeasTab />}
            {tab === "script" && <ScriptLabTab />}
            {tab === "comments" && <CommentsTab />}
            {tab === "schedule" && <ScheduleTab />}
          </div>
        </div>
      </div>
    </ScreenCard>
  );
}
