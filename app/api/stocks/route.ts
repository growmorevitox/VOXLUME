import { z } from "zod";
import { researchNote } from "@/lib/ai/research-note";
import { market, normTicker } from "@/lib/integrations/market";
import { snapshot } from "@/lib/market/indicators";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";
import { serverState } from "@/lib/server/state";

/**
 * RESEARCH ONLY — there is no trading endpoint, by design.
 * GET  /api/stocks?ticker=TCS&exchange=NSE&news=1 → candles + indicators (computed in code) + headlines
 * GET  /api/stocks?quotes=TCS:NSE,AAPL:US        → watchlist snapshots (max 12)
 * POST /api/stocks { ticker, exchange }           → neutral AI research note
 */
const Ticker = z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9.&-]+$/);
const Ex = z.enum(["NSE", "BSE", "US"]);
const currency = (ex: string) => (ex === "US" ? "$" : "₹");

export async function GET(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "stocks", 120);
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  try {
    if (q.has("quotes")) {
      const items = (q.get("quotes") ?? "")
        .split(",")
        .filter(Boolean)
        .slice(0, 12)
        .map((s) => s.split(":"));
      const out = await Promise.all(
        items.map(async ([t, ex]) => {
          const tt = Ticker.safeParse(t);
          const ee = Ex.safeParse(ex);
          if (!tt.success || !ee.success) return { ticker: t, exchange: ex, error: "Invalid symbol" };
          try {
            const s = await market.snapshot(tt.data, ee.data);
            return { ticker: s.ticker, exchange: s.exchange, price: s.price, changePct: s.changePct, demo: s.demo, asOf: s.asOf };
          } catch (e) {
            return { ticker: normTicker(tt.data), exchange: ee.data, error: (e as Error).message };
          }
        }),
      );
      return Response.json({ quotes: out });
    }
    const t = Ticker.safeParse(q.get("ticker"));
    const ex = Ex.safeParse(q.get("exchange") ?? "NSE");
    if (!t.success || !ex.success) return jsonError("bad_request", "ticker and exchange (NSE|BSE|US) are required", 400);
    const s = await market.series(t.data, ex.data);
    const news = q.get("news") === "1" ? await market.news(t.data, ex.data).catch(() => ({ demo: s.demo, supported: false, headlines: [] })) : null;
    return Response.json({
      demo: s.demo,
      provider: s.provider,
      ticker: s.ticker,
      exchange: s.exchange,
      asOf: s.asOf,
      warnings: s.warnings,
      candles: s.candles.slice(-300),
      snapshot: snapshot(s.candles),
      news,
    });
  } catch (e) {
    return integrationErrorResponse("Market data", e);
  }
}

export async function POST(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "stocks-analyse", 20);
  if (denied) return denied;
  const b = z.object({ ticker: Ticker, exchange: Ex }).safeParse(await req.json().catch(() => null));
  if (!b.success) return jsonError("bad_request", "ticker and exchange (NSE|BSE|US) are required", 400);
  if (await serverState.isPaused()) return jsonError("paused", "VOXLUME is paused.", 423);
  try {
    const s = await market.series(b.data.ticker, b.data.exchange);
    const snap = snapshot(s.candles);
    const news = await market.news(b.data.ticker, b.data.exchange).catch(() => ({ headlines: [] }));
    const r = await researchNote({
      ticker: s.ticker,
      exchange: s.exchange,
      currency: currency(s.exchange),
      snap: { ...snap, days: s.candles.length, asOf: s.asOf },
      headlines: news.headlines,
      demo: s.demo,
    });
    await serverState.log({ tool: "analyse_stock", input: { ticker: s.ticker, exchange: s.exchange }, result: { brain: r.brain, scrubbed: r.scrubbed }, ok: true });
    return Response.json({ demo: s.demo, ...r, disclaimer: "Research only · Not financial advice" });
  } catch (e) {
    return integrationErrorResponse("Market data", e);
  }
}
