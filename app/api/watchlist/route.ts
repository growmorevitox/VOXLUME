import { z } from "zod";
import { demoWatchlist } from "@/lib/integrations/mocks/market";
import { market, normTicker } from "@/lib/integrations/market";
import { body, guard, run } from "@/lib/server/crud";
import { jsonError } from "@/lib/server/http";
import { repo } from "@/lib/server/repo";

/** Research watchlist (Supabase when configured, server memory otherwise). */
const Item = z.object({
  ticker: z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9.&-]+$/),
  exchange: z.enum(["NSE", "BSE", "US"]),
  name: z.string().trim().max(80).optional(),
});

/** First edit: persist the default list so it doesn't vanish. */
async function ensureSeeded() {
  if (await repo().state.get<boolean>("watchlist_seeded")) return;
  if (!(await repo().watchlist.list()).length) for (const w of demoWatchlist) await repo().watchlist.add(w);
  await repo().state.set("watchlist_seeded", true);
}

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return run(async () => Response.json(await market.watchlist()));
}

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const b = await body(req, Item);
  if (b instanceof Response) return b;
  return run(async () => {
    await ensureSeeded();
    if ((await repo().watchlist.list()).length >= 30) return jsonError("bad_request", "Watchlist is limited to 30 symbols.", 400);
    const t = normTicker(b.ticker);
    const item = await repo().watchlist.add({ ticker: t, exchange: b.exchange, name: b.name || t });
    return Response.json({ item }, { status: 201 });
  });
}

export async function DELETE(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const q = new URL(req.url).searchParams;
  const parsed = Item.pick({ ticker: true, exchange: true }).safeParse({ ticker: q.get("ticker"), exchange: q.get("exchange") });
  if (!parsed.success) return jsonError("bad_request", "ticker and exchange are required", 400);
  return run(async () => {
    await ensureSeeded();
    return (await repo().watchlist.remove(normTicker(parsed.data.ticker), parsed.data.exchange)) ? Response.json({ ok: true }) : jsonError("not_found", "Not in watchlist", 404);
  });
}
