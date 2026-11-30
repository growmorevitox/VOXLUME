import "server-only";
import type { ActionLogEntry, Approval } from "@/lib/types";
import { repo } from "./repo";

/**
 * Server runtime state (approvals, action log, pause flag) backed by the repo:
 * Supabase when configured, in-process memory otherwise.
 */
export const newId = () => crypto.randomUUID();

let pausedCache: { v: boolean; at: number } | null = null;
const PAUSE_TTL = 2_000; // other server instances see a pause within ~2s

export const serverState = {
  async isPaused() {
    if (pausedCache && Date.now() - pausedCache.at < PAUSE_TTL) return pausedCache.v;
    try {
      const v = Boolean(await repo().state.get<boolean>("paused"));
      pausedCache = { v, at: Date.now() };
      return v;
    } catch {
      return pausedCache?.v ?? false;
    }
  },
  async setPaused(v: boolean) {
    pausedCache = { v, at: Date.now() };
    await repo().state.set("paused", v);
  },

  listApprovals: () => repo().approvals.list(),
  getApproval: (id: string) => repo().approvals.get(id),
  putApproval: (a: Approval) => repo().approvals.put(a),

  /** Never throws: a logging failure must not break the action itself. */
  async log(e: Omit<ActionLogEntry, "id" | "createdAt">): Promise<ActionLogEntry> {
    const clean = { ...e, input: redact(e.input), result: redact(e.result) };
    try {
      return await repo().log.add(clean);
    } catch (err) {
      console.warn(`[voxlume] action log write failed for ${e.tool}: ${(err as Error).message}`);
      return { ...clean, id: newId(), createdAt: new Date().toISOString() };
    }
  },
  listLog: () => repo().log.list(),
};

const SECRET_KEY = /(token|secret|password|api[_-]?key|authorization|refresh|upload_?url)/i;

/** Mask anything that looks like a credential before it is logged or returned. */
export function redact<T>(v: T, depth = 0): T {
  if (depth > 6 || v == null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => redact(x, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    out[k] = SECRET_KEY.test(k) && typeof val === "string" ? `••••${val.slice(-2)}` : redact(val, depth + 1);
  }
  return out as T;
}
