import type { IndicatorSnapshot } from "./indicators";

/**
 * Template research note built from computed indicators (no LLM). Phase 7 hands
 * the same snapshot to Gemini with strict research-only instructions.
 * Language is deliberately neutral: no buy/sell calls, no return promises.
 */
export function templateResearchNote(ticker: string, s: IndicatorSnapshot, cur: string) {
  const f = (n: number | null) => (n == null ? "n/a" : `${cur}${n.toFixed(2)}`);
  const rsiTxt =
    s.rsi14 == null
      ? "RSI not available"
      : s.rsi14 >= 70
        ? `RSI(14) at ${s.rsi14.toFixed(1)} is in the conventionally 'overbought' zone, which historically can precede consolidation — but it can also persist in strong trends`
        : s.rsi14 <= 30
          ? `RSI(14) at ${s.rsi14.toFixed(1)} is in the conventionally 'oversold' zone; this alone is not a reversal signal`
          : `RSI(14) at ${s.rsi14.toFixed(1)} is in a neutral range`;
  return {
    trend: `${ticker} is in ${s.trend === "uptrend" ? "an" : "a"} ${s.trend} by moving-average structure: price ${f(s.price)} vs 50-DMA ${f(s.sma50)} and 200-DMA ${f(s.sma200)}.`,
    levels: [
      `52-week range: ${f(s.low52w)} – ${f(s.high52w)}`,
      `50-DMA ${f(s.sma50)} is a commonly watched reference level`,
      `200-DMA ${f(s.sma200)} marks the long-term trend reference`,
    ],
    risks: [
      rsiTxt + ".",
      "Synthetic demo data — not real market prices.",
      "Company-specific news, earnings and broad market moves can override technical patterns.",
    ],
    watch: [
      "Whether price holds above / reclaims the 50-DMA",
      `Volume vs 20-day average (${s.avgVolume20 ? Math.round((s.volume / s.avgVolume20) * 100) : "–"}% today)`,
      "Upcoming earnings date and guidance",
    ],
  };
}
