/**
 * Technical indicators — always computed in application code,
 * never delegated to the LLM.
 */
import type { Candle } from "@/lib/types";

/** Simple moving average; returns null until enough data points exist. */
export function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Wilder's RSI. Returns null for the first `period` points. */
export function rsi(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  const calc = () => (avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
  out[period] = calc();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = calc();
  }
  return out;
}

export interface IndicatorSnapshot {
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  volume: number;
  avgVolume20: number | null;
  high52w: number;
  low52w: number;
  trend: "uptrend" | "downtrend" | "sideways";
}

export function snapshot(candles: Candle[]): IndicatorSnapshot {
  const closes = candles.map((c) => c.c);
  const vols = candles.map((c) => c.v);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] ?? last;
  const s50 = sma(closes, 50).at(-1) ?? null;
  const s200 = sma(closes, 200).at(-1) ?? null;
  const r = rsi(closes, 14).at(-1) ?? null;
  const yr = candles.slice(-252);
  let trend: IndicatorSnapshot["trend"] = "sideways";
  if (s50 != null && s200 != null) {
    if (last.c > s50 && s50 > s200) trend = "uptrend";
    else if (last.c < s50 && s50 < s200) trend = "downtrend";
  }
  return {
    price: last.c,
    prevClose: prev.c,
    change: last.c - prev.c,
    changePct: ((last.c - prev.c) / prev.c) * 100,
    sma50: s50,
    sma200: s200,
    rsi14: r,
    volume: last.v,
    avgVolume20: sma(vols, 20).at(-1) ?? null,
    high52w: Math.max(...yr.map((c) => c.h)),
    low52w: Math.min(...yr.map((c) => c.l)),
    trend,
  };
}
