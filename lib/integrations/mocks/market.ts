import { hashString, seeded } from "@/lib/seeded";
import type { Candle, NewsItem, WatchItem } from "@/lib/types";

/**
 * DEMO market data — synthetic random-walk prices, clearly NOT real quotes.
 * Research only · Not financial advice.
 */
export const demoWatchlist: WatchItem[] = [
  { ticker: "RELIANCE", exchange: "NSE", name: "Reliance Industries" },
  { ticker: "TCS", exchange: "NSE", name: "Tata Consultancy Services" },
  { ticker: "HDFCBANK", exchange: "NSE", name: "HDFC Bank" },
  { ticker: "INFY", exchange: "BSE", name: "Infosys" },
  { ticker: "AAPL", exchange: "US", name: "Apple Inc." },
  { ticker: "NVDA", exchange: "US", name: "NVIDIA Corp." },
];

const BASE: Record<string, number> = {
  RELIANCE: 1420, TCS: 3480, HDFCBANK: 1960, INFY: 1610, AAPL: 238, NVDA: 182,
};

export function demoCandles(ticker: string, days = 260, now = new Date()): Candle[] {
  const rand = seeded(hashString(ticker));
  const start = BASE[ticker] ?? 100 + (hashString(ticker) % 900);
  const drift = (rand() - 0.42) * 0.0016;
  const vol = 0.011 + rand() * 0.008;
  const out: Candle[] = [];
  let price = start * (0.8 + rand() * 0.2);
  const d = new Date(now);
  const dates: string[] = [];
  while (dates.length < days) {
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) dates.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  for (const t of dates) {
    const shock = (rand() + rand() + rand() - 1.5) * 2 * vol;
    const o = price * (1 + (rand() - 0.5) * vol * 0.6);
    const c = Math.max(1, o * (1 + drift + shock));
    const h = Math.max(o, c) * (1 + rand() * vol * 0.8);
    const l = Math.min(o, c) * (1 - rand() * vol * 0.8);
    const v = Math.round((0.6 + rand() * 0.9 + Math.abs(shock) * 25) * (start > 1000 ? 4_000_000 : 40_000_000));
    out.push({ t, o: +o.toFixed(2), h: +h.toFixed(2), l: +l.toFixed(2), c: +c.toFixed(2), v });
    price = c;
  }
  return out;
}

export function demoNews(ticker: string, now = new Date()): NewsItem[] {
  const H = 3_600_000;
  return [
    { title: `${ticker}: sector peers report mixed quarterly numbers (demo headline)`, source: "Demo Wire", publishedAt: new Date(now.getTime() - 3 * H).toISOString() },
    { title: `Analysts watch margins and guidance ahead of ${ticker} earnings (demo headline)`, source: "Demo Markets", publishedAt: new Date(now.getTime() - 20 * H).toISOString() },
    { title: `Index rebalancing could affect ${ticker} flows next month (demo headline)`, source: "Demo Finance", publishedAt: new Date(now.getTime() - 46 * H).toISOString() },
  ];
}

export const currencyFor = (exchange: WatchItem["exchange"]) => (exchange === "US" ? "$" : "₹");
