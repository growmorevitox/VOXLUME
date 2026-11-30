import "server-only";
import { demoWatchlist } from "@/lib/integrations/mocks/market";
import type { ToolOutcome } from "@/lib/tools/execute";

/**
 * DEMO brain (no GEMINI_API_KEY): routes the request to real registry tools
 * (which return demo data) and phrases a Hinglish reply from their results.
 * It's deliberately simple and honest about being a demo.
 */
export interface PlannedCall {
  name: string;
  args: Record<string, unknown>;
}

const TICKERS = new Set([...demoWatchlist.map((w) => w.ticker), "SBIN", "ITC", "WIPRO", "MSFT", "GOOGL", "TSLA", "AMZN"]);

export function planDemo(text: string): PlannedCall[] {
  const q = text.toLowerCase();
  const tick = text.toUpperCase().match(/\b[A-Z]{2,10}\b/g)?.find((t) => TICKERS.has(t));
  const after = (re: RegExp) => text.replace(re, "").trim();

  if (/^(remember|yaad rakh|note that)/i.test(text) || /yaad rakhna/i.test(q))
    return [{ name: "remember", args: { key: "Other", fact: after(/^(please\s+)?(remember( that)?|yaad rakh(na|o)?( ki)?|note that)\s*/i).replace(/\s*yaad rakhna\s*$/i, "") || text } }];
  if (/(add|create|new) (a )?task|remind me to|task add/i.test(q))
    return [{ name: "add_task", args: { title: after(/^.*?(add (a )?task( to)?|create (a )?task( to)?|remind me to|task add( karo)?)\s*:?\s*/i) || text } }];
  if (/note.?taker|bot bhej|send (the )?bot|send voxlume/i.test(q)) return [{ name: "list_events", args: { range: "today" } }, { name: "send_notetaker", args: {} }];
  if (/brief|aaj ka|today|morning|summary of my day/.test(q)) return [{ name: "daily_briefing", args: {} }];
  if (/script/.test(q)) return [{ name: "write_script", args: { idea: after(/^.*?script( likh(o|na)?| for| on| about)?\s*:?\s*/i) || "The Wow! signal", length: "10min" } }];
  if (/idea/.test(q)) return [{ name: "generate_video_ideas", args: {} }];
  if (/comment|repl/.test(q)) return [{ name: "draft_comment_replies", args: {} }];
  if (/recent video|latest video|upload/.test(q)) return [{ name: "list_recent_videos", args: { limit: 5 } }];
  if (/analytic|channel|views|subscriber|stats|watch hour/.test(q))
    return [{ name: "get_channel_stats", args: {} }, { name: "get_analytics", args: { range: 28 } }];
  if (/meeting|meet|calendar|schedule|event/.test(q)) return [{ name: "list_events", args: { range: /tomorrow|kal/.test(q) ? "tomorrow" : /week|hafte/.test(q) ? "week" : "today" } }];
  if (/call|missed|phone/.test(q)) return [{ name: "get_call_log", args: { limit: 10 } }];
  if (tick && /analy|research|note|samjha/.test(q)) return [{ name: "analyse_stock", args: { ticker: tick } }];
  if (tick) return [{ name: "get_stock_snapshot", args: { ticker: tick } }];
  if (/stock|watchlist|market|share|nifty/.test(q))
    return demoWatchlist.slice(0, 3).map((w) => ({ name: "get_stock_snapshot", args: { ticker: w.ticker } }));
  return [];
}

const istTime = (d: string) => new Date(d).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const n = (x: number) => x.toLocaleString("en-IN");
const pl = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
type R = Record<string, unknown>;

export function phraseDemo(results: { name: string; outcome: ToolOutcome }[]): string {
  if (results.some((r) => r.outcome.status === "blocked")) return "VOXLUME abhi paused hai — main koi action nahi chala sakta. Settings se resume karo.";
  const out: string[] = [];
  const usedDemoData = results.some((r) => r.outcome.status === "ok" && (r.outcome.result as { demo?: boolean } | null)?.demo);
  for (const { name, outcome } of results) {
    if (outcome.status === "pending_approval") {
      out.push(`“${outcome.approval.title}” aapke approval ke liye bell mein rakh diya hai — approve karte hi chalega.`);
      continue;
    }
    if (outcome.status === "error") {
      out.push(`${name} mein dikkat aayi: ${outcome.error}`);
      continue;
    }
    if (outcome.status !== "ok") continue;
    const r = outcome.result as R;
    switch (name) {
      case "daily_briefing": {
        const ev = r.events as { title: string; start: string }[];
        const yt = r.youtube7d as R;
        const calls = r.calls24h as { caller: string; missed: boolean; intent: string }[];
        const mv = r.topMovers as { ticker: string; changePct: number }[];
        const tasks = r.openTasks as { title: string }[];
        const next = ev.find((e) => new Date(e.start) > new Date());
        out.push(
          `Aaj ${pl(ev.length, "event")} hain${next ? `, agla ${istTime(next.start)} pe — ${next.title}` : ""}.`,
          `Pichle 7 din mein ${n(yt.views as number)} views aur +${n(yt.netSubscribers as number)} subscribers.`,
          `${pl(calls.filter((c) => c.missed).length, "missed call")}, ${pl(calls.filter((c) => c.intent === "Brand Deal").length, "brand enquiry", "brand enquiries")}.`,
          mv[0] ? `Watchlist mein ${mv[0].ticker} sabse zyada move hua (${mv[0].changePct > 0 ? "+" : ""}${mv[0].changePct}%) — research only.` : "",
          tasks.length ? `${pl(tasks.length, "open task")}, pehla: ${tasks[0].title}.` : "Koi open task nahi.",
        );
        break;
      }
      case "get_channel_stats": {
        const c = r.channel as R;
        out.push(`${c.title}: ${n(c.subscribers as number)} subscribers, ${c.videoCount} videos.`);
        break;
      }
      case "get_analytics":
        out.push(
          `Last ${r.rangeDays} days: ${n(r.views as number)} views, ${n(r.watchHours as number)} watch hours, net +${n(r.netSubscribers as number)} subscribers, avg view ${Math.floor((r.avgViewDurationSec as number) / 60)}:${String((r.avgViewDurationSec as number) % 60).padStart(2, "0")}.`,
        );
        break;
      case "list_recent_videos": {
        const v = (r.videos as { title: string; views: number }[]).slice(0, 3);
        out.push(`Recent uploads: ${v.map((x) => `“${x.title}” (${n(x.views)} views)`).join(", ")}.`);
        break;
      }
      case "list_events": {
        const ev = r.events as { title: string; start: string; meetUrl?: string }[];
        const next = ev.find((e) => new Date(e.start) > new Date());
        out.push(
          ev.length
            ? `${ev.length} events. ${next ? `Agla: ${next.title}, ${istTime(next.start)} IST${next.meetUrl ? " (Google Meet)" : ""}.` : "Aaj ke sab ho gaye."}`
            : "Koi event nahi hai.",
        );
        break;
      }
      case "get_call_log": {
        const c = r.calls as { caller: string; missed: boolean; intent: string }[];
        const missed = c.filter((x) => x.missed);
        const brand = c.filter((x) => x.intent === "Brand Deal");
        out.push(`${missed.length} missed calls${missed.length ? ` (${missed.map((x) => x.caller).join(", ")})` : ""}. ${brand.length} brand deal calls — ${brand.map((x) => x.caller).join(", ")}.`);
        break;
      }
      case "get_stock_snapshot":
        out.push(`${r.ticker}: ${r.price} (${(r.changePct as number) >= 0 ? "+" : ""}${r.changePct}%), RSI ${r.rsi14}, ${r.trend}.`);
        break;
      case "analyse_stock":
        out.push(
          `${r.ticker} ${r.trend} mein hai — price ${r.price} vs 50-DMA ${r.sma50} aur 200-DMA ${r.sma200}. RSI(14) ${r.rsi14}. 52-week range ${r.low52w}–${r.high52w}. Earnings aur volume pe nazar rakho. Research only, not financial advice.`,
        );
        break;
      case "generate_video_ideas": {
        const ideas = (r.ideas as { title: string }[]).slice(0, 3);
        out.push(`3 ideas: ${ideas.map((x, i) => `${i + 1}) ${x.title}`).join(" ")}.`);
        break;
      }
      case "write_script": {
        const s = r.script as { hooks: string[]; titles: string[] };
        out.push(`Hook: “${s.hooks[0]}” Title option: “${s.titles[0]}”. Poora draft YouTube → Script Lab mein dekh lo.`);
        break;
      }
      case "draft_comment_replies": {
        const c = r.comments as { author: string }[];
        out.push(`${c.length} recent comments hain (${c.slice(0, 3).map((x) => x.author).join(", ")}…). Drafts YouTube → Comments tab mein ready kar sakte ho; post karne se pehle approval lagega.`);
        break;
      }
      case "remember":
        out.push("Ye yaad rakhun? Neeche “Save this?” pe confirm kar do.");
        break;
      case "add_task":
        out.push(`Task add kar diya: “${r.title}”.`);
        break;
      case "forget":
        out.push("Theek hai, wo memory hata di.");
        break;
    }
  }
  const text = out.filter(Boolean).join(" ");
  if (!text)
    return "Main abhi DEMO mode mein hoon — briefing, analytics, meetings, calls, watchlist, ideas ya tasks pooch sakte ho. GEMINI_API_KEY add karte hi main free-form baat-cheet bhi kar paunga.";
  return usedDemoData ? `${text} (Demo data)` : text;
}

/** Fill args that depend on earlier results (e.g. notetaker → next Meet link). */
export function fillArgs(call: PlannedCall, prior: { name: string; outcome: ToolOutcome }[]): PlannedCall {
  if (call.name === "send_notetaker") {
    const ev = prior.find((p) => p.name === "list_events" && p.outcome.status === "ok");
    const events = ((ev?.outcome as { result?: { events?: { id: string; start: string; meetUrl?: string }[] } })?.result?.events ?? [])
      .filter((e) => e.meetUrl && new Date(e.start) > new Date());
    if (events[0]) return { ...call, args: { meetUrl: events[0].meetUrl, eventId: events[0].id } };
  }
  return call;
}
