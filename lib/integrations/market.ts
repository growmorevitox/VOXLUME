import "server-only";
import { snapshot } from "@/lib/market/indicators";
import { repo } from "@/lib/server/repo";
import type { Candle, Exchange, NewsItem, WatchItem } from "@/lib/types";
import { IntegrationError } from "./errors";
import { demoCandles, demoNews, demoWatchlist } from "./mocks/market";

/**
 * Market data adapter — RESEARCH ONLY. There is deliberately no order,
 * broker or trading capability anywhere in VOXLUME.
 *
 * Providers (MARKET_PROVIDER):
 *  - alphavantage (default): daily OHLCV + NEWS_SENTIMENT headlines.
 *      Free keys get the last 100 days (outputsize=compact) and ~25 requests/day;
 *      set MARKET_OUTPUTSIZE=full with a premium key for SMA200.
 *      Symbols: US "AAPL", BSE "RELIANCE.BSE", NSE "RELIANCE.NSE".
 *  - twelvedata: daily OHLCV (300 days). Free plan = US markets only; NSE/BSE need a paid plan.
 * Results are cached (in memory + app_state) for 12h to protect tiny free quotas.
 */
export type MarketProvider = "alphavantage" | "twelvedata";
export const marketProvider = (): MarketProvider => (process.env.MARKET_PROVIDER?.trim().toLowerCase() === "twelvedata" ? "twelvedata" : "alphavantage");
export const marketConfigured = () => Boolean(process.env.MARKET_API_KEY?.trim());

const CANDLE_TTL = 12 * 60 * 60_000; // daily bars change once a day; free quotas are tiny
const NEWS_TTL = 3 * 60 * 60_000;
const AV = () => process.env.MARKET_BASE_URL?.trim().replace(/\/$/, "") || "https://www.alphavantage.co"; // override = tests only
const TD = () => process.env.MARKET_BASE_URL?.trim().replace(/\/$/, "") || "https://api.twelvedata.com";

export interface Series {
  demo: boolean;
  provider: MarketProvider | "demo";
  ticker: string;
  exchange: Exchange;
  candles: Candle[];
  asOf: string;
  warnings: string[];
}

const mem = new Map<string, { at: number; v: unknown }>();
async function cachedState<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
  const hit = mem.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.v as T;
  try {
    const stored = await repo().state.get<{ at: number; v: T }>(key);
    if (stored && Date.now() - stored.at < ttl) {
      mem.set(key, stored);
      return stored.v;
    }
  } catch {
    /* storage optional */
  }
  const v = await fn();
  const entry = { at: Date.now(), v };
  mem.set(key, entry);
  repo().state.set(key, entry).catch(() => {});
  return v;
}

async function getJson(service: string, url: string): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    throw new IntegrationError(service, 0, "network", `${service}: network error.`);
  }
  if (res.status === 429) throw new IntegrationError(service, 429, "rate", `${service}: rate limit reached — try again later.`);
  if (res.status === 401 || res.status === 403) throw new IntegrationError(service, res.status, "auth", `${service}: invalid API key (MARKET_API_KEY).`);
  if (!res.ok) throw new IntegrationError(service, res.status, "upstream", `${service}: error ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

/* ───────────── Alpha Vantage ───────────── */
function avError(j: Record<string, unknown>) {
  const msg = String(j.Note ?? j.Information ?? j["Error Message"] ?? "");
  if (!msg) return null;
  if (/rate limit|requests per day|call frequency|premium/i.test(msg))
    return new IntegrationError("Alpha Vantage", 429, "rate", `Alpha Vantage: ${/premium/i.test(msg) ? "this request needs a premium key." : "free-tier limit reached (≈25 requests/day). Cached data is used where available."}`);
  if (/apikey|api key/i.test(msg)) return new IntegrationError("Alpha Vantage", 401, "auth", "Alpha Vantage: invalid API key (MARKET_API_KEY).");
  return new IntegrationError("Alpha Vantage", 404, "upstream", "Alpha Vantage: symbol not found.");
}

const avSymbol = (t: string, ex: Exchange) => (ex === "US" ? t : `${t}.${ex === "NSE" ? "NSE" : "BSE"}`);

async function avDaily(t: string, ex: Exchange): Promise<{ candles: Candle[]; warnings: string[] }> {
  const size = process.env.MARKET_OUTPUTSIZE?.trim() === "full" ? "full" : "compact";
  const key = encodeURIComponent(process.env.MARKET_API_KEY!.trim());
  const fetchFor = async (sym: string) => {
    const j = await getJson("Alpha Vantage", `${AV()}/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(sym)}&outputsize=${size}&apikey=${key}`);
    const err = avError(j);
    if (err) throw err;
    const series = j["Time Series (Daily)"] as Record<string, Record<string, string>> | undefined;
    if (!series) throw new IntegrationError("Alpha Vantage", 404, "upstream", "Alpha Vantage: no data for this symbol.");
    return Object.entries(series)
      .map(([d, v]) => ({ t: d, o: +v["1. open"], h: +v["2. high"], l: +v["3. low"], c: +v["4. close"], v: +v["5. volume"] }))
      .filter((c) => Number.isFinite(c.c))
      .sort((a, b) => a.t.localeCompare(b.t));
  };
  const warnings: string[] = [];
  let candles: Candle[];
  try {
    candles = await fetchFor(avSymbol(t, ex));
  } catch (e) {
    // Alpha Vantage's NSE coverage is patchy: fall back to the BSE listing and say so.
    if (ex !== "NSE" || (e as IntegrationError).code !== "upstream") throw e;
    candles = await fetchFor(`${t}.BSE`);
    warnings.push("NSE data unavailable from Alpha Vantage — showing the BSE listing.");
  }
  if (size === "compact") warnings.push("Free Alpha Vantage keys return ~100 trading days: SMA200 needs MARKET_OUTPUTSIZE=full (premium).");
  return { candles, warnings };
}

async function avNews(t: string, ex: Exchange): Promise<NewsItem[]> {
  if (ex !== "US") return []; // NEWS_SENTIMENT ticker coverage is US-centric
  const j = await getJson("Alpha Vantage", `${AV()}/query?function=NEWS_SENTIMENT&tickers=${encodeURIComponent(t)}&limit=10&sort=LATEST&apikey=${encodeURIComponent(process.env.MARKET_API_KEY!.trim())}`);
  const err = avError(j);
  if (err) throw err;
  const feed = (j.feed as { title: string; source: string; time_published: string; url?: string }[] | undefined) ?? [];
  return feed.slice(0, 5).map((f) => ({
    title: f.title,
    source: f.source,
    publishedAt: /^\d{8}T\d{6}$/.test(f.time_published)
      ? `${f.time_published.slice(0, 4)}-${f.time_published.slice(4, 6)}-${f.time_published.slice(6, 8)}T${f.time_published.slice(9, 11)}:${f.time_published.slice(11, 13)}:00Z`
      : new Date().toISOString(),
  }));
}

/* ───────────── Twelve Data ───────────── */
async function tdDaily(t: string, ex: Exchange): Promise<{ candles: Candle[]; warnings: string[] }> {
  const exParam = ex === "US" ? "" : `&exchange=${ex}`;
  const j = await getJson("Twelve Data", `${TD()}/time_series?symbol=${encodeURIComponent(t)}${exParam}&interval=1day&outputsize=300&order=ASC&apikey=${encodeURIComponent(process.env.MARKET_API_KEY!.trim())}`);
  if (j.status === "error") {
    const code = Number(j.code);
    const msg = String(j.message ?? "");
    if (code === 429) throw new IntegrationError("Twelve Data", 429, "rate", "Twelve Data: credit limit reached — try again later.");
    if (code === 401) throw new IntegrationError("Twelve Data", 401, "auth", "Twelve Data: invalid API key (MARKET_API_KEY).");
    if (code === 403 || /plan|upgrade|available starting/i.test(msg))
      throw new IntegrationError("Twelve Data", 403, "scope", `Twelve Data: ${ex} data isn't included in your plan (free plan = US markets only).`);
    throw new IntegrationError("Twelve Data", 404, "upstream", "Twelve Data: symbol not found.");
  }
  const values = (j.values as Record<string, string>[] | undefined) ?? [];
  return {
    candles: values.map((v) => ({ t: v.datetime.slice(0, 10), o: +v.open, h: +v.high, l: +v.low, c: +v.close, v: +(v.volume ?? 0) })).filter((c) => Number.isFinite(c.c)),
    warnings: [],
  };
}

/* ───────────── Public adapter ───────────── */
export function normTicker(raw: string) {
  return raw.trim().toUpperCase().replace(/\.(NS|NSE|BO|BSE)$/, "");
}

export const market = {
  async series(ticker: string, exchange: Exchange): Promise<Series> {
    const t = normTicker(ticker);
    if (!marketConfigured()) {
      const candles = demoCandles(t);
      return { demo: true, provider: "demo", ticker: t, exchange, candles, asOf: candles.at(-1)!.t, warnings: ["Synthetic demo prices — not real market data."] };
    }
    const p = marketProvider();
    const r = await cachedState(`mkt:${p}:${exchange}:${t}`, CANDLE_TTL, () => (p === "twelvedata" ? tdDaily(t, exchange) : avDaily(t, exchange)));
    if (!r.candles.length) throw new IntegrationError("Market data", 404, "upstream", "No price history returned for this symbol.");
    return { demo: false, provider: p, ticker: t, exchange, candles: r.candles, asOf: r.candles.at(-1)!.t, warnings: r.warnings };
  },

  async snapshot(ticker: string, exchange: Exchange = "NSE") {
    const s = await this.series(ticker, exchange);
    const snap = snapshot(s.candles);
    const r = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);
    return {
      demo: s.demo,
      note: s.demo ? "Synthetic demo prices — not real market data." : `Daily data via ${s.provider}, as of ${s.asOf}. Research only.`,
      ticker: s.ticker,
      exchange: s.exchange,
      asOf: s.asOf,
      price: r(snap.price),
      changePct: r(snap.changePct),
      sma50: r(snap.sma50),
      sma200: r(snap.sma200),
      rsi14: r(snap.rsi14),
      high52w: r(snap.high52w),
      low52w: r(snap.low52w),
      volume: snap.volume,
      avgVolume20: snap.avgVolume20 && Math.round(snap.avgVolume20),
      trend: snap.trend,
      days: s.candles.length,
      warnings: s.warnings,
    };
  },

  async news(ticker: string, exchange: Exchange = "NSE"): Promise<{ demo: boolean; supported: boolean; headlines: NewsItem[] }> {
    const t = normTicker(ticker);
    if (!marketConfigured()) return { demo: true, supported: true, headlines: demoNews(t) };
    if (marketProvider() !== "alphavantage" || exchange !== "US") return { demo: false, supported: false, headlines: [] };
    return { demo: false, supported: true, headlines: await cachedState(`news:${exchange}:${t}`, NEWS_TTL, () => avNews(t, exchange)) };
  },

  /**
   * Health check. Twelve Data: /api_usage (costs no credits). Alpha Vantage has no free
   * status endpoint, so this reuses cached data when available and otherwise spends
   * one request (GLOBAL_QUOTE IBM).
   */
  async ping(): Promise<{ provider: MarketProvider; detail: string }> {
    const p = marketProvider();
    const key = encodeURIComponent(process.env.MARKET_API_KEY!.trim());
    if (p === "twelvedata") {
      const j = await getJson("Twelve Data", `${TD()}/api_usage?apikey=${key}`);
      if (j.status === "error") throw new IntegrationError("Twelve Data", Number(j.code) || 401, Number(j.code) === 429 ? "rate" : "auth", `Twelve Data: ${String(j.message ?? "invalid API key")}`);
      return { provider: p, detail: `Plan ${String(j.plan_category ?? "?")} · ${String(j.current_usage ?? "?")}/${String(j.plan_limit ?? "?")} credits used this minute` };
    }
    for (const [k, v] of mem) if (k.startsWith("mkt:alphavantage:") && Date.now() - v.at < CANDLE_TTL) return { provider: p, detail: "Using cached data (no request spent)." };
    const j = await getJson("Alpha Vantage", `${AV()}/query?function=GLOBAL_QUOTE&symbol=IBM&apikey=${key}`);
    const err = avError(j);
    if (err) throw err;
    if (!j["Global Quote"]) throw new IntegrationError("Alpha Vantage", 502, "upstream", "Alpha Vantage: unexpected response.");
    return { provider: p, detail: "Key works (used 1 of your daily requests)." };
  },

  /** Stored watchlist (Supabase when configured, otherwise server memory seeded with demo tickers). */
  async watchlist(): Promise<{ demo: boolean; tickers: WatchItem[] }> {
    try {
      const rows = await repo().watchlist.list();
      if (rows.length) return { demo: !marketConfigured(), tickers: rows };
    } catch {
      /* fall through */
    }
    return { demo: !marketConfigured(), tickers: demoWatchlist };
  },
};
