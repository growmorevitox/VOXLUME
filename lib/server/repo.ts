import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { IntegrationError } from "@/lib/integrations/errors";
import type { ActionLogEntry, Approval, CallRecord, Exchange, MeetingRecord, Memory, Task, TaskSource, WatchItem } from "@/lib/types";

/**
 * Persistence for VOXLUME. Supabase (Postgres, service-role key, RLS on) when
 * SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set; otherwise an in-process
 * store (no Supabase — memories/tasks then live in the browser's localStorage).
 */
export interface Repo {
  kind: "supabase" | "memory";
  memories: {
    list(): Promise<Memory[]>;
    add(key: string, value: string): Promise<Memory>;
    update(id: string, p: Partial<Pick<Memory, "key" | "value">>): Promise<Memory | null>;
    remove(id: string): Promise<boolean>;
  };
  tasks: {
    list(): Promise<Task[]>;
    add(t: { title: string; dueAt?: string | null; source: TaskSource; done?: boolean }): Promise<Task>;
    /** dueAt: null clears the due date; undefined leaves it unchanged. */
    update(id: string, p: { title?: string; dueAt?: string | null; done?: boolean }): Promise<Task | null>;
    remove(id: string): Promise<boolean>;
  };
  approvals: {
    list(): Promise<Approval[]>;
    get(id: string): Promise<Approval | null>;
    put(a: Approval): Promise<Approval>;
  };
  log: {
    add(e: Omit<ActionLogEntry, "id" | "createdAt">): Promise<ActionLogEntry>;
    list(): Promise<ActionLogEntry[]>;
  };
  state: {
    get<T>(key: string): Promise<T | null>;
    set(key: string, value: unknown): Promise<void>;
  };
  calls: {
    list(limit?: number): Promise<CallRecord[]>;
    /** Insert or update by provider call id (webhooks may be delivered twice). */
    upsert(c: Omit<CallRecord, "id"> & { externalId: string; raw?: unknown }): Promise<CallRecord>;
  };
  watchlist: {
    list(): Promise<WatchItem[]>;
    add(w: WatchItem): Promise<WatchItem>;
    remove(ticker: string, exchange: Exchange): Promise<boolean>;
  };
  meetings: {
    byEvent(eventId: string): Promise<MeetingRecord | null>;
    byBot(botId: string): Promise<MeetingRecord | null>;
    recent(limit?: number): Promise<MeetingRecord[]>;
    upsert(m: Omit<MeetingRecord, "id" | "updatedAt">): Promise<MeetingRecord>;
  };
}

export const supabaseConfigured = () => Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

/* ───────────────────────── in-process (no Supabase) ───────────────────────── */
function memoryRepo(): Repo {
  type Db = { m: Memory[]; t: Task[]; a: Map<string, Approval>; l: ActionLogEntry[]; s: Map<string, unknown>; c: Map<string, CallRecord>; mt: Map<string, MeetingRecord>; w: WatchItem[] };
  const g = globalThis as unknown as { __voxlumeMem?: Db };
  const db: Db = (g.__voxlumeMem ??= { m: [] as Memory[], t: [] as Task[], a: new Map(), l: [] as ActionLogEntry[], s: new Map(), c: new Map(), mt: new Map(), w: [] as WatchItem[] });
  db.w ??= [];
  db.c ??= new Map();
  db.mt ??= new Map();
  const now = () => new Date().toISOString();
  return {
    kind: "memory",
    memories: {
      list: async () => [...db.m],
      add: async (key, value) => {
        const m = { id: crypto.randomUUID(), key, value, createdAt: now() };
        db.m.push(m);
        return m;
      },
      update: async (id, p) => {
        const m = db.m.find((x) => x.id === id);
        if (m) Object.assign(m, p);
        return m ?? null;
      },
      remove: async (id) => db.m.length !== (db.m = db.m.filter((x) => x.id !== id)).length,
    },
    tasks: {
      list: async () => [...db.t],
      add: async (t) => {
        const task: Task = { id: crypto.randomUUID(), title: t.title, dueAt: t.dueAt ?? undefined, done: t.done ?? false, source: t.source };
        db.t.unshift(task);
        return task;
      },
      update: async (id, p) => {
        const t = db.t.find((x) => x.id === id);
        if (t) Object.assign(t, p, p.dueAt === null ? { dueAt: undefined } : {});
        return t ?? null;
      },
      remove: async (id) => db.t.length !== (db.t = db.t.filter((x) => x.id !== id)).length,
    },
    approvals: {
      list: async () => [...db.a.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100),
      get: async (id) => db.a.get(id) ?? null,
      put: async (a) => {
        db.a.set(a.id, a);
        if (db.a.size > 500) db.a.delete(db.a.keys().next().value!);
        return a;
      },
    },
    log: {
      add: async (e) => {
        const entry = { ...e, id: crypto.randomUUID(), createdAt: now() };
        db.l.unshift(entry);
        db.l.length = Math.min(db.l.length, 500);
        return entry;
      },
      list: async () => db.l.slice(0, 200),
    },
    state: {
      get: async <T,>(k: string) => (db.s.has(k) ? (db.s.get(k) as T) : null),
      set: async (k, v) => void db.s.set(k, v),
    },
    calls: {
      list: async (limit = 50) => [...db.c.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, limit),
      upsert: async (c) => {
        const prev = db.c.get(c.externalId);
        const rec: CallRecord = { ...prev, ...c, id: prev?.id ?? crypto.randomUUID() };
        delete (rec as { raw?: unknown }).raw;
        db.c.set(c.externalId, rec);
        return rec;
      },
    },
    watchlist: {
      list: async () => [...db.w],
      add: async (w) => {
        if (!db.w.some((x) => x.ticker === w.ticker && x.exchange === w.exchange)) db.w.push(w);
        return w;
      },
      remove: async (t, ex) => db.w.length !== (db.w = db.w.filter((x) => !(x.ticker === t && x.exchange === ex))).length,
    },
    meetings: {
      byEvent: async (id) => [...db.mt.values()].filter((m) => m.eventId === id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null,
      byBot: async (id) => db.mt.get(id) ?? null,
      recent: async (limit = 20) => [...db.mt.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit),
      upsert: async (m) => {
        const prev = db.mt.get(m.botId);
        const rec: MeetingRecord = { ...prev, ...m, id: prev?.id ?? crypto.randomUUID(), updatedAt: now() };
        db.mt.set(m.botId, rec);
        return rec;
      },
    },
  };
}

/* ───────────────────────── Supabase ───────────────────────── */
type Row = Record<string, unknown>;
const toMemory = (r: Row): Memory => ({ id: String(r.id), key: String(r.key), value: String(r.value), createdAt: String(r.created_at) });
const toTask = (r: Row): Task => ({
  id: String(r.id),
  title: String(r.title),
  dueAt: r.due_at ? new Date(String(r.due_at)).toISOString() : undefined,
  done: Boolean(r.done),
  source: r.source as TaskSource,
});
const toApproval = (r: Row): Approval => ({
  id: String(r.id),
  tool: String(r.tool),
  title: String(r.title ?? r.tool),
  summary: String(r.summary ?? ""),
  payload: (r.payload ?? {}) as Record<string, unknown>,
  status: r.status as Approval["status"],
  createdAt: new Date(String(r.created_at)).toISOString(),
  decidedAt: r.decided_at ? new Date(String(r.decided_at)).toISOString() : undefined,
});
const toCall = (r: Row): CallRecord => ({
  id: String(r.id),
  externalId: r.external_id ? String(r.external_id) : undefined,
  caller: String(r.caller ?? "Unknown"),
  number: String(r.number ?? ""),
  startedAt: new Date(String(r.started_at)).toISOString(),
  durationSec: Number(r.duration_s ?? 0),
  summary: String(r.summary ?? ""),
  intent: (r.intent as CallRecord["intent"]) ?? "Personal",
  missed: Boolean(r.missed),
});
const toMeeting = (r: Row): MeetingRecord => ({
  id: String(r.id),
  eventId: r.event_id ? String(r.event_id) : undefined,
  botId: String(r.bot_id),
  meetUrl: r.meet_url ? String(r.meet_url) : undefined,
  status: r.status as MeetingRecord["status"],
  transcript: r.transcript ? String(r.transcript) : undefined,
  summary: r.summary ? String(r.summary) : undefined,
  decisions: (r.decisions as string[]) ?? [],
  actionItems: (r.action_items as MeetingRecord["actionItems"]) ?? [],
  updatedAt: new Date(String(r.updated_at ?? r.created_at)).toISOString(),
});
const toLog = (r: Row): ActionLogEntry => ({
  id: String(r.id),
  tool: String(r.tool),
  input: r.input,
  result: r.result,
  ok: Boolean(r.ok),
  createdAt: new Date(String(r.created_at)).toISOString(),
});

function dbError(e: { message?: string; code?: string; status?: number } | null, what: string): never {
  const msg = e?.message ?? "unknown error";
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|network/i.test(msg))
    throw new IntegrationError("Supabase", 0, "network", "Supabase: network error — check SUPABASE_URL.");
  if (e?.code === "42P01" || /relation .* does not exist|Could not find the table/i.test(msg))
    throw new IntegrationError("Supabase", 500, "upstream", "Supabase: tables missing — run supabase/schema.sql in the SQL Editor.");
  if (/JWT|Invalid API key|permission denied|401/i.test(msg))
    throw new IntegrationError("Supabase", 401, "auth", "Supabase: access denied — use the service_role key in SUPABASE_SERVICE_ROLE_KEY.");
  throw new IntegrationError("Supabase", 500, "upstream", `Supabase (${what}): ${msg}`);
}

function supabaseRepo(sb: SupabaseClient): Repo {
  const q = async <T,>(p: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>, what: string) => {
    let res: { data: T | null; error: { message: string; code?: string } | null };
    try {
      res = await p;
    } catch (e) {
      dbError(e as Error, what);
    }
    if (res.error) dbError(res.error, what);
    return res.data as T;
  };
  return {
    kind: "supabase",
    memories: {
      list: async () => (await q<Row[]>(sb.from("memories").select("*").order("created_at").limit(500), "memories.list")).map(toMemory),
      add: async (key, value) => toMemory(await q<Row>(sb.from("memories").insert({ key, value }).select().single(), "memories.add")),
      update: async (id, p) => {
        const rows = await q<Row[]>(sb.from("memories").update(p).eq("id", id).select(), "memories.update");
        return rows[0] ? toMemory(rows[0]) : null;
      },
      remove: async (id) => (await q<Row[]>(sb.from("memories").delete().eq("id", id).select("id"), "memories.remove")).length > 0,
    },
    tasks: {
      list: async () =>
        (await q<Row[]>(sb.from("tasks").select("*").order("done").order("due_at", { ascending: true, nullsFirst: false }).limit(500), "tasks.list")).map(toTask),
      add: async (t) =>
        toTask(await q<Row>(sb.from("tasks").insert({ title: t.title, due_at: t.dueAt ?? null, source: t.source, done: t.done ?? false }).select().single(), "tasks.add")),
      update: async (id, p) => {
        const patch: Row = {};
        if (p.title !== undefined) patch.title = p.title;
        if (p.done !== undefined) patch.done = p.done;
        if (p.dueAt !== undefined) patch.due_at = p.dueAt ?? null;
        const rows = await q<Row[]>(sb.from("tasks").update(patch).eq("id", id).select(), "tasks.update");
        return rows[0] ? toTask(rows[0]) : null;
      },
      remove: async (id) => (await q<Row[]>(sb.from("tasks").delete().eq("id", id).select("id"), "tasks.remove")).length > 0,
    },
    approvals: {
      list: async () => (await q<Row[]>(sb.from("approvals").select("*").order("created_at", { ascending: false }).limit(100), "approvals.list")).map(toApproval),
      get: async (id) => {
        const rows = await q<Row[]>(sb.from("approvals").select("*").eq("id", id).limit(1), "approvals.get");
        return rows[0] ? toApproval(rows[0]) : null;
      },
      put: async (a) =>
        toApproval(
          await q<Row>(
            sb
              .from("approvals")
              .upsert({ id: a.id, tool: a.tool, title: a.title, summary: a.summary, payload: a.payload, status: a.status, created_at: a.createdAt, decided_at: a.decidedAt ?? null })
              .select()
              .single(),
            "approvals.put",
          ),
        ),
    },
    log: {
      add: async (e) => toLog(await q<Row>(sb.from("action_log").insert({ tool: e.tool, input: e.input ?? null, result: e.result ?? null, ok: e.ok }).select().single(), "log.add")),
      list: async () => (await q<Row[]>(sb.from("action_log").select("*").order("created_at", { ascending: false }).limit(200), "log.list")).map(toLog),
    },
    state: {
      get: async <T,>(key: string) => {
        const rows = await q<Row[]>(sb.from("app_state").select("value").eq("key", key).limit(1), "state.get");
        return rows[0] ? (rows[0].value as T) : null;
      },
      set: async (key, value) => {
        await q(sb.from("app_state").upsert({ key, value, updated_at: new Date().toISOString() }).select("key"), "state.set");
      },
    },
    calls: {
      list: async (limit = 50) => (await q<Row[]>(sb.from("calls").select("*").order("started_at", { ascending: false }).limit(limit), "calls.list")).map(toCall),
      upsert: async (c) =>
        toCall(
          await q<Row>(
            sb
              .from("calls")
              .upsert(
                {
                  external_id: c.externalId,
                  caller: c.caller,
                  number: c.number,
                  started_at: c.startedAt,
                  duration_s: Math.max(0, Math.round(c.durationSec)),
                  summary: c.summary,
                  intent: c.intent,
                  missed: c.missed,
                  raw: c.raw ?? null,
                },
                { onConflict: "external_id" },
              )
              .select()
              .single(),
            "calls.upsert",
          ),
        ),
    },
    watchlist: {
      list: async () =>
        (await q<Row[]>(sb.from("watchlist").select("*").order("ticker"), "watchlist.list")).map((r) => ({
          ticker: String(r.ticker),
          exchange: r.exchange as Exchange,
          name: String(r.name ?? r.ticker),
        })),
      add: async (w) => {
        await q(sb.from("watchlist").upsert({ ticker: w.ticker, exchange: w.exchange, name: w.name }, { onConflict: "ticker,exchange" }).select("id"), "watchlist.add");
        return w;
      },
      remove: async (t, ex) => (await q<Row[]>(sb.from("watchlist").delete().eq("ticker", t).eq("exchange", ex).select("id"), "watchlist.remove")).length > 0,
    },
    meetings: {
      byEvent: async (id) => {
        const rows = await q<Row[]>(sb.from("meetings").select("*").eq("event_id", id).order("updated_at", { ascending: false }).limit(1), "meetings.byEvent");
        return rows[0] ? toMeeting(rows[0]) : null;
      },
      byBot: async (id) => {
        const rows = await q<Row[]>(sb.from("meetings").select("*").eq("bot_id", id).limit(1), "meetings.byBot");
        return rows[0] ? toMeeting(rows[0]) : null;
      },
      recent: async (limit = 20) => (await q<Row[]>(sb.from("meetings").select("*").order("updated_at", { ascending: false }).limit(limit), "meetings.recent")).map(toMeeting),
      upsert: async (m) =>
        toMeeting(
          await q<Row>(
            sb
              .from("meetings")
              .upsert(
                {
                  bot_id: m.botId,
                  event_id: m.eventId ?? null,
                  meet_url: m.meetUrl ?? null,
                  status: m.status,
                  transcript: m.transcript ?? null,
                  summary: m.summary ?? null,
                  decisions: m.decisions,
                  action_items: m.actionItems,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: "bot_id" },
              )
              .select()
              .single(),
            "meetings.upsert",
          ),
        ),
    },
  };
}

let cached: { sig: string; repo: Repo } | null = null;
export function repo(): Repo {
  // Re-create when the Supabase keys change (they can be edited in Settings).
  const sig = supabaseConfigured() ? `${process.env.SUPABASE_URL}|${process.env.SUPABASE_SERVICE_ROLE_KEY?.slice(-8)}` : "memory";
  if (cached?.sig === sig) return cached.repo;
  let r: Repo;
  if (supabaseConfigured()) {
    const sb = createClient(process.env.SUPABASE_URL!.trim(), process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "x-client-info": "voxlume-server" } },
    });
    r = supabaseRepo(sb);
  } else r = memoryRepo();
  cached = { sig, repo: r };
  return r;
}
