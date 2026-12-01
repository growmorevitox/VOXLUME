import "server-only";
import { z } from "zod";
import { generateJSON, geminiConfigured } from "@/lib/integrations/gemini";
import { templateResearchNote } from "@/lib/market/template-note";
import type { IndicatorSnapshot } from "@/lib/market/indicators";
import type { NewsItem } from "@/lib/types";

export const Note = z.object({
  trend: z.string().max(600),
  levels: z.array(z.string().max(200)).max(6),
  risks: z.array(z.string().max(300)).max(6),
  watch: z.array(z.string().max(200)).max(6),
});
export type ResearchNote = z.infer<typeof Note>;

/**
 * Language that would turn research into advice. Any match is a violation.
 * (Neutral words like "support", "resistance", "trend" are fine.)
 */
const ADVICE =
  /\b(buy(ing)?(?! (pressure|interest|volume|volumes|side))|sell(ing)?(?!-off|off)(?! (pressure|off|volume|volumes|side|interest))|short(ing)? (it|the stock|now)|hold(ing)? (it|the stock|on)|accumulate|book(ing)? (some |partial )?profits?|go long|go short|enter(ing)? (a |the )?(trade|position)|entry (point|price|level)|exit (point|price|level)|stop[- ]?loss|price target|target price|targets? of|upside of|will (rise|fall|go up|go down|double|rally|crash|hit)|guarantee[ds]?|sure[- ]shot|risk[- ]free|can'?t lose|multibagger|strong (buy|sell)|(out|under)perform rating|recommend(ed|ation)?)\b/i;

export function adviceViolations(n: ResearchNote): string[] {
  return [n.trend, ...n.levels, ...n.risks, ...n.watch].filter((s) => ADVICE.test(s));
}

/** Remove any line that still reads as advice (last line of defence). */
function scrub(n: ResearchNote): ResearchNote {
  const ok = (s: string) => !ADVICE.test(s);
  return {
    trend: ok(n.trend) ? n.trend : "Trend summary withheld: it contained advisory language.",
    levels: n.levels.filter(ok),
    risks: n.risks.filter(ok),
    watch: n.watch.filter(ok),
  };
}

const RULES =
  "STRICT RULES: research only. Never recommend buying, selling, holding or shorting. No price targets, stop-losses, entry/exit points, " +
  "predictions of future prices, return guarantees or ratings. Use neutral, factual language about trend, reference levels (moving averages, " +
  "52-week range), risks and what to monitor. Use ONLY the numbers provided (indicators were computed in code — do not compute your own). " +
  "If data is limited (e.g. SMA200 missing), say so.";

export async function researchNote(input: {
  ticker: string;
  exchange: string;
  currency: string;
  snap: IndicatorSnapshot & { days: number; asOf: string };
  headlines: NewsItem[];
  demo: boolean;
}): Promise<{ note: ResearchNote; brain: "gemini" | "template"; scrubbed: boolean }> {
  if (!geminiConfigured()) return { note: templateResearchNote(input.ticker, input.snap, input.currency), brain: "template", scrubbed: false };

  const schema = (() => {
    const s = z.toJSONSchema(Note) as Record<string, unknown>;
    delete s.$schema;
    return s;
  })();
  const ask = (extra = "") =>
    generateJSON({
      system: `You write neutral equity research notes for a private dashboard. ${RULES}${extra}`,
      prompt: JSON.stringify({
        ticker: input.ticker,
        exchange: input.exchange,
        currency: input.currency,
        asOf: input.snap.asOf,
        daysOfHistory: input.snap.days,
        indicators: {
          price: input.snap.price,
          changePct: input.snap.changePct,
          sma50: input.snap.sma50,
          sma200: input.snap.sma200,
          rsi14: input.snap.rsi14,
          high52w: input.snap.high52w,
          low52w: input.snap.low52w,
          volume: input.snap.volume,
          avgVolume20: input.snap.avgVolume20,
          trendByMovingAverages: input.snap.trend,
        },
        headlines: input.headlines.map((h) => h.title),
        dataIsSynthetic: input.demo,
      }),
      jsonSchema: schema,
      parse: (v) => Note.parse(v),
      temperature: 0.3,
    });

  let note = await ask();
  if (adviceViolations(note).length) {
    note = await ask(" Your previous draft contained advisory wording — rewrite strictly descriptively.");
  }
  const bad = adviceViolations(note).length > 0;
  return { note: bad ? scrub(note) : note, brain: "gemini", scrubbed: bad };
}
