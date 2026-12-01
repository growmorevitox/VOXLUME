"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FileSearch, Loader2, Newspaper, Plus, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { DemoBadge, GlassPanel, LiveBadge, SetupCard } from "@/components/voxlume";
import { useMounted } from "@/lib/hooks";
import { currencyFor } from "@/lib/market/currency";
import { apiPost, ApiError } from "@/lib/api-client";
import { invalidateApi, useApi } from "@/lib/use-api";
import { rsi, sma, type IndicatorSnapshot } from "@/lib/market/indicators";
import { useVoxlume } from "@/lib/store/voxlume-store";
import { compact, istDate, num } from "@/lib/time";
import type { Candle, Exchange, NewsItem, WatchItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fieldHud, HudButton, SegTabs } from "../shared";

const RANGES = [
  { value: "66", label: "3M" },
  { value: "130", label: "6M" },
  { value: "252", label: "1Y" },
] as const;

interface CandleShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: { o: number; h: number; l: number; c: number };
}

/** Custom candlestick: the Bar spans [low, high]; we draw wick + body inside it. */
function CandleShape({ x = 0, y = 0, width = 0, height = 0, payload }: CandleShapeProps) {
  if (!payload) return null;
  const { o, h, l, c } = payload;
  const up = c >= o;
  const color = up ? "#22C55E" : "#EF4444";
  const range = h - l || 1;
  const pxPer = height / range;
  const bodyTop = y + (h - Math.max(o, c)) * pxPer;
  const bodyH = Math.max(1, Math.abs(c - o) * pxPer);
  const cx = x + width / 2;
  const bw = Math.max(1.5, width * 0.7);
  return (
    <g>
      <line x1={cx} x2={cx} y1={y} y2={y + height} stroke={color} strokeWidth={1} />
      <rect x={cx - bw / 2} y={bodyTop} width={bw} height={bodyH} fill={color} rx={0.5} />
    </g>
  );
}

const tooltipStyle = {
  background: "rgba(11,17,32,.95)",
  border: "1px solid rgba(255,255,255,.14)",
  borderRadius: 12,
  fontSize: 11,
  color: "#fff",
};

interface SeriesResp {
  demo: boolean;
  provider: string;
  ticker: string;
  exchange: Exchange;
  asOf: string;
  warnings: string[];
  candles: Candle[];
  snapshot: IndicatorSnapshot;
  news: { demo: boolean; supported: boolean; headlines: NewsItem[] } | null;
}
interface Quote {
  ticker: string;
  exchange: Exchange;
  price?: number | null;
  changePct?: number | null;
  error?: string;
}
interface NoteResp {
  demo: boolean;
  brain: "gemini" | "template";
  scrubbed: boolean;
  note: { trend: string; levels: string[]; risks: string[]; watch: string[] };
}

export function StocksView() {
  const mounted = useMounted();
  const { toast, reportError } = useVoxlume();
  const wl = useApi<{ connected: boolean; tickers: WatchItem[] }>("/api/watchlist");
  const [edits, setEdits] = useState<WatchItem[] | null>(null);
  const list = edits ?? wl.data?.tickers ?? [];
  const [sel, setSel] = useState<string | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("130");
  const [newT, setNewT] = useState("");
  const [newEx, setNewEx] = useState<Exchange>("NSE");
  const [note, setNote] = useState<(NoteResp & { key: string }) | null>(null);
  const [analysing, setAnalysing] = useState(false);

  const item = list.find((w) => `${w.ticker}:${w.exchange}` === sel) ?? list[0];
  const key = item ? `${item.ticker}:${item.exchange}` : "";
  const cur = item ? currencyFor(item.exchange) : "₹";
  const quotes = useApi<{ quotes: Quote[] }>(list.length ? `/api/stocks?quotes=${list.map((w) => `${w.ticker}:${w.exchange}`).join(",")}` : null);
  const q = (w: WatchItem) => quotes.data?.quotes.find((x) => x.ticker === w.ticker && x.exchange === w.exchange);
  const data = useApi<SeriesResp>(item ? `/api/stocks?ticker=${encodeURIComponent(item.ticker)}&exchange=${item.exchange}&news=1` : null);
  const d = data.data && data.data.ticker === item?.ticker ? data.data : null;

  // Indicators for the chart are computed in code from the provider's candles.
  const series = useMemo(() => {
    if (!d) return [];
    const closes = d.candles.map((c) => c.c);
    const s50 = sma(closes, 50);
    const s200 = sma(closes, 200);
    const r = rsi(closes, 14);
    return d.candles
      .map((c, i) => ({ ...c, date: istDate(c.t), range: [c.l, c.h] as [number, number], sma50: s50[i], sma200: s200[i], rsi: r[i], up: c.c >= c.o }))
      .slice(-Number(range));
  }, [d, range]);

  const s = d?.snapshot;
  const shownNote = note && note.key === key ? note : null;
  const lo = Math.min(...series.map((x) => Math.min(x.l, x.sma50 ?? Infinity, x.sma200 ?? Infinity)));
  const hi = Math.max(...series.map((x) => Math.max(x.h, x.sma50 ?? -Infinity, x.sma200 ?? -Infinity)));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = newT.trim().toUpperCase().replace(/[^A-Z0-9.&-]/g, "").replace(/\.(NS|NSE|BO|BSE)$/, "");
    if (!t) return;
    if (list.some((w) => w.ticker === t && w.exchange === newEx)) return toast({ tone: "warning", title: `${t} is already in the watchlist` });
    const next = [...list, { ticker: t, exchange: newEx, name: t }];
    setEdits(next);
    setSel(`${t}:${newEx}`);
    setNewT("");
    try {
      await apiPost("/api/watchlist", { ticker: t, exchange: newEx });
      invalidateApi("/api/watchlist");
    } catch (err) {
      reportError(err);
      setEdits(list);
    }
  };

  const remove = async (w: WatchItem) => {
    const next = list.filter((x) => !(x.ticker === w.ticker && x.exchange === w.exchange));
    setEdits(next);
    if (sel === `${w.ticker}:${w.exchange}`) setSel(null);
    try {
      const r = await fetch(`/api/watchlist?ticker=${encodeURIComponent(w.ticker)}&exchange=${w.exchange}`, { method: "DELETE" });
      if (!r.ok) throw new ApiError("upstream", ((await r.json()) as { error?: { message: string } }).error?.message ?? "Couldn't remove", r.status);
      invalidateApi("/api/watchlist");
    } catch (err) {
      reportError(err);
      setEdits(list);
    }
  };

  const analyse = async () => {
    if (!item) return;
    setAnalysing(true);
    try {
      const r = await apiPost<NoteResp>("/api/stocks", { ticker: item.ticker, exchange: item.exchange });
      setNote({ ...r, key });
    } catch (err) {
      reportError(err);
    }
    setAnalysing(false);
  };

  return (
    <div className="pb-10">
      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        {/* watchlist */}
        <GlassPanel title="Watchlist" action={wl.data?.connected ? <LiveBadge /> : <DemoBadge />} className="self-start">
          <ul className="space-y-1">
            {wl.loading && !list.length && <li className="h-40 animate-pulse rounded-xl bg-white/5" />}
            {list.map((w) => {
              const sn = q(w);
              const pos = (sn?.changePct ?? 0) >= 0;
              const k = `${w.ticker}:${w.exchange}`;
              return (
                <li
                  key={k}
                  className={cn(
                    "group flex items-center gap-2 rounded-xl border pr-2 transition",
                    item && k === key ? "border-u-orange/40 bg-u-orange/10" : "border-transparent hover:bg-white/5",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSel(k)}
                    aria-pressed={Boolean(item && k === key)}
                    aria-label={`${w.ticker} ${w.exchange}`}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-grotesk text-sm font-bold text-white">
                        {w.ticker} <span className="font-mono text-[9px] font-normal text-u-muted">{w.exchange}</span>
                      </p>
                      <p className="truncate text-[11px] text-u-muted">{w.name}</p>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums">
                      {sn?.error ? (
                        <p className="max-w-24 truncate text-[10px] text-u-peach" title={sn.error}>
                          unavailable
                        </p>
                      ) : sn?.price != null ? (
                        <>
                          <p className="text-white">
                            {currencyFor(w.exchange)}
                            {num(sn.price, 2)}
                          </p>
                          <p className={pos ? "text-u-success" : "text-red-400"}>
                            {pos ? "+" : ""}
                            {(sn.changePct ?? 0).toFixed(2)}%
                          </p>
                        </>
                      ) : (
                        <p className="text-u-muted">…</p>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(w)}
                    className="shrink-0 rounded-md p-1 text-u-muted opacity-0 group-hover:opacity-100 hover:text-red-400 focus:opacity-100 max-md:opacity-60"
                    aria-label={`Remove ${w.ticker} (${w.exchange})`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
          <form onSubmit={(e) => void add(e)} className="mt-3 flex gap-1.5">
            <input className={cn(fieldHud, "uppercase")} placeholder="Ticker" value={newT} onChange={(e) => setNewT(e.target.value)} aria-label="Ticker" maxLength={15} />
            <select className={cn(fieldHud, "w-20 px-2")} value={newEx} onChange={(e) => setNewEx(e.target.value as Exchange)} aria-label="Exchange">
              <option>NSE</option>
              <option>BSE</option>
              <option>US</option>
            </select>
            <button type="submit" className="grid size-10 shrink-0 place-items-center rounded-xl bg-signature text-ink" aria-label="Add ticker">
              <Plus className="size-4" />
            </button>
          </form>
        </GlassPanel>

        {!item && !wl.loading && (
          <GlassPanel index={1} className="grid min-h-80 place-items-center">
            {wl.data && !wl.data.connected ? (
              <SetupCard service="Market data" className="w-full max-w-md" />
            ) : (
              <p className="max-w-sm text-center text-sm text-u-muted">Your watchlist is empty — add a symbol on the left (e.g. RELIANCE · NSE or AAPL · US). Research only.</p>
            )}
          </GlassPanel>
        )}
        {item && !s && (
          <GlassPanel index={1} className="grid min-h-80 place-items-center">
            {data.error?.code === "not_connected" ? (
              <SetupCard service="Market data" message={data.error.message} className="w-full max-w-md" />
            ) : data.error ? (
              <div className="max-w-md text-center">
                <p className="font-grotesk text-base font-bold text-white">
                  {item.ticker} · {item.exchange}
                </p>
                <p role="alert" className="mt-2 text-sm text-red-200">
                  {data.error.message}
                </p>
              </div>
            ) : (
              <p className="font-mono text-xs text-u-muted">Loading {item.ticker}…</p>
            )}
          </GlassPanel>
        )}
        {item && s && (
          <div className="min-w-0 space-y-5">
            {/* header + chart */}
            <GlassPanel index={1}>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="font-mono text-[11px] tracking-[0.18em] text-u-muted uppercase">
                    {item.exchange} · {item.name}
                  </p>
                  <p className="mt-1 flex items-baseline gap-3">
                    <span className="font-display text-3xl text-white">
                      {cur}
                      {num(s.price, 2)}
                    </span>
                    <span className={cn("flex items-center gap-1 font-mono text-sm", s.change >= 0 ? "text-u-success" : "text-red-400")}>
                      {s.change >= 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
                      {s.change >= 0 ? "+" : ""}
                      {num(s.change, 2)} ({s.changePct.toFixed(2)}%)
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <SegTabs id="stock-range" value={range} onChange={setRange} options={RANGES} />
                  <HudButton variant="gradient" onClick={() => void analyse()} disabled={analysing || !d}>
                    {analysing ? <Loader2 className="animate-spin" /> : <FileSearch />} Analyse
                  </HudButton>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 font-mono text-[10px] text-u-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-u-orange" /> 50-DMA
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-u-cyan" /> SMA 200
                </span>
                <span className="ml-auto">{`${d?.provider} · daily · as of ${d?.asOf}`}</span>
              </div>
              {!!d?.warnings.filter((w) => !/^Synthetic/.test(w)).length && (
                <ul className="mt-2 space-y-0.5">
                  {d.warnings
                    .filter((w) => !/^Synthetic/.test(w))
                    .map((w) => (
                      <li key={w} className="font-mono text-[10px] text-u-peach">
                        ⚠ {w}
                      </li>
                    ))}
                </ul>
              )}
              <div className="mt-2 h-64 sm:h-80">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={series} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} syncId="stk">
                      <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
                      <XAxis dataKey="date" hide />
                      <YAxis
                        domain={[lo * 0.985, hi * 1.015]}
                        orientation="right"
                        tick={{ fontSize: 10, fill: "#9FB0D6" }}
                        tickLine={false}
                        axisLine={false}
                        width={56}
                        tickFormatter={(v: number) => num(v, v > 1000 ? 0 : 1)}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        content={({ active, payload, label }) => {
                          const d = payload?.[0]?.payload as (typeof series)[number] | undefined;
                          if (!active || !d) return null;
                          return (
                            <div style={tooltipStyle} className="p-2.5 font-mono">
                              <p className="text-u-muted">{label}</p>
                              <p>
                                O {num(d.o, 2)} · H {num(d.h, 2)}
                              </p>
                              <p>
                                L {num(d.l, 2)} · C {num(d.c, 2)}
                              </p>
                              <p className="text-u-orange">50-DMA {d.sma50 ? num(d.sma50, 2) : "–"}</p>
                              <p className="text-u-cyan">SMA200 {d.sma200 ? num(d.sma200, 2) : "–"}</p>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="range" shape={(p: unknown) => <CandleShape {...(p as CandleShapeProps)} />} isAnimationActive={false} />
                      <Line type="monotone" dataKey="sma50" stroke="#FF7A1A" strokeWidth={1.6} dot={false} connectNulls isAnimationActive={false} />
                      <Line type="monotone" dataKey="sma200" stroke="#3CC8FF" strokeWidth={1.6} dot={false} connectNulls isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
              {/* volume */}
              <div className="h-16">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={series} margin={{ top: 0, right: 60, left: 0, bottom: 0 }} syncId="stk">
                      <XAxis dataKey="date" hide />
                      <YAxis hide />
                      <Tooltip content={() => null} cursor={{ fill: "rgba(255,255,255,.05)" }} />
                      <Bar
                        dataKey="v"
                        isAnimationActive={false}
                        shape={(p: unknown) => {
                          const { x = 0, y = 0, width = 0, height = 0, payload } = p as CandleShapeProps & { payload: { up: boolean } };
                          return <rect x={x} y={y} width={width} height={height} fill={payload.up ? "rgba(34,197,94,.45)" : "rgba(239,68,68,.45)"} />;
                        }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
              {/* RSI */}
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-u-muted">
                <span>RSI(14)</span>
                <span>{s.rsi14?.toFixed(1)}</span>
              </div>
              <div className="h-24">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={series} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} syncId="stk">
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#9FB0D6" }} tickLine={false} axisLine={false} minTickGap={40} />
                      <YAxis domain={[0, 100]} ticks={[30, 70]} orientation="right" tick={{ fontSize: 10, fill: "#9FB0D6" }} tickLine={false} axisLine={false} width={56} />
                      <ReferenceLine y={70} stroke="rgba(239,68,68,.4)" strokeDasharray="3 3" />
                      <ReferenceLine y={30} stroke="rgba(34,197,94,.4)" strokeDasharray="3 3" />
                      <Tooltip content={() => null} />
                      <Line type="monotone" dataKey="rsi" stroke="#FFB067" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
            </GlassPanel>

            {/* stats */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["50-DMA", s.sma50 ? cur + num(s.sma50, 2) : "–"],
                ["SMA 200", s.sma200 ? cur + num(s.sma200, 2) : "–"],
                ["RSI (14)", s.rsi14?.toFixed(1) ?? "–"],
                ["Volume", compact(s.volume)],
                ["Avg vol (20d)", s.avgVolume20 ? compact(s.avgVolume20) : "–"],
                ["52W high", cur + num(s.high52w, 2)],
                ["52W low", cur + num(s.low52w, 2)],
                ["Trend", s.trend],
              ].map(([k, v], i) => (
                <GlassPanel key={k} index={i} className="p-3 sm:p-3.5">
                  <p className="font-mono text-[10px] tracking-wider text-u-muted uppercase">{k}</p>
                  <p className="mt-1 font-grotesk text-base font-bold text-white capitalize tabular-nums">{v}</p>
                </GlassPanel>
              ))}
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <GlassPanel
                title="AI research note"
                icon={<FileSearch />}
                action={shownNote ? (shownNote.demo ? <DemoBadge /> : <LiveBadge />) : null}
              >
                <AnimatePresence mode="wait">
                  {shownNote ? (
                    <motion.div key={key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3 text-sm text-white/85">
                      <div>
                        <p className="mb-1 font-mono text-[10px] tracking-wider text-u-orange uppercase">Trend</p>
                        <p>{shownNote.note.trend}</p>
                      </div>
                      {(
                        [
                          ["Key levels", shownNote.note.levels],
                          ["Risks", shownNote.note.risks],
                          ["Things to monitor", shownNote.note.watch],
                        ] as const
                      ).map(([h, items]) => (
                        <div key={h}>
                          <p className="mb-1 font-mono text-[10px] tracking-wider text-u-orange uppercase">{h}</p>
                          <ul className="list-disc space-y-0.5 pl-4">
                            {items.map((x) => (
                              <li key={x}>{x}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                      <p className="font-mono text-[10px] text-u-muted">
                        {shownNote.brain === "gemini" ? "Written by Gemini from code-computed indicators" : "Template note (add GEMINI_API_KEY for AI notes)"}
                        {shownNote.scrubbed && " · advisory wording removed"} · Research only · Not financial advice
                      </p>
                    </motion.div>
                  ) : (
                    <p className="text-sm text-u-muted">
                      Tap <b className="text-white">Analyse</b> for a neutral research note on trend, key levels, risks and what to
                      monitor. Indicators are computed in code; VOXLUME never places trades.
                    </p>
                  )}
                </AnimatePresence>
              </GlassPanel>
              <GlassPanel title="Recent headlines" icon={<Newspaper />} action={d?.news?.demo ? <DemoBadge /> : null}>
                {d?.news && !d.news.supported && (
                  <p className="text-sm text-u-muted">Headlines aren&apos;t available for this symbol from your market data provider.</p>
                )}
                {d?.news?.supported && d.news.headlines.length === 0 && <p className="text-sm text-u-muted">No recent headlines.</p>}
                <ul className="space-y-3">
                  {(d?.news?.headlines ?? []).map((n) => (
                    <li key={n.title} className="border-b border-hud-line pb-3 last:border-0 last:pb-0">
                      <p className="text-sm text-white/90">{n.title}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-u-muted">
                        {n.source} · {istDate(n.publishedAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              </GlassPanel>
            </div>
          </div>
        )}
      </div>

      {/* permanent disclaimer footer */}
      <div className="fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 border-t border-hud-line bg-[#060912]/85 py-1.5 text-center font-mono text-[11px] tracking-[0.2em] text-u-peach backdrop-blur md:bottom-0 md:left-[76px]">
        RESEARCH ONLY · NOT FINANCIAL ADVICE
      </div>
    </div>
  );
}
