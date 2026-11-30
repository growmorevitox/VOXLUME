"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiPost, ApiError, describeError } from "@/lib/api-client";
import { getFile, uploadToSession } from "@/lib/upload-client";
import { invalidateApi } from "@/lib/use-api";
import { demoApprovals, demoMemories, demoTasks } from "@/lib/integrations/mocks/personal";
import type { ClientEffect } from "@/lib/tools/types";
import type { ActionLogEntry, Approval, Memory, OrbState, Task } from "@/lib/types";

export interface Settings {
  paused: boolean;
  autoSpeak: boolean;
  wakeWord: boolean;
  allowUploads: boolean;
  longTermMemory: boolean;
  speechRate: number;
  /** Speech recognition language. en-IN handles Hinglish well; hi-IN for Hindi. */
  voiceLang: "en-IN" | "hi-IN";
}

export interface ToastItem {
  id: string;
  title: string;
  body?: string;
  tone: "info" | "success" | "error" | "warning";
}

export interface MemorySuggestion {
  id: string;
  key: string;
  value: string;
}

export interface Decision {
  approvalId: string;
  tool: string;
  status: "approved" | "rejected";
  result?: unknown;
}

type Outcome =
  | { status: "ok"; result: unknown }
  | { status: "pending_approval"; approval: Approval }
  | { status: "error"; error: string };

interface Persisted {
  settings: Settings;
  approvals: Approval[];
  tasks: Task[];
  memories: Memory[];
  actionLog: ActionLogEntry[];
  suggestions: MemorySuggestion[];
}

interface Store extends Persisted {
  orb: OrbState;
  setOrb: (s: OrbState) => void;
  toasts: ToastItem[];
  toast: (t: Omit<ToastItem, "id" | "tone"> & { tone?: ToastItem["tone"] }) => void;
  dismissToast: (id: string) => void;
  reportError: (e: unknown) => void;
  updateSettings: (p: Partial<Settings>) => void;
  /** Ask the server to run a tool from a UI button. Sensitive tools become approvals. */
  requestAction: (tool: string, payload: Record<string, unknown>) => Promise<Outcome | null>;
  decideApproval: (id: string, status: "approved" | "rejected", payload?: Record<string, unknown>) => Promise<Decision | null>;
  decisions: Decision[];
  ingestApproval: (a: Approval) => void;
  ingestLog: (e: ActionLogEntry) => void;
  applyEffects: (effects: ClientEffect[]) => void;
  acceptSuggestion: (id: string) => void;
  dismissSuggestion: (id: string) => void;
  addTask: (t: Omit<Task, "id" | "done"> & { done?: boolean }) => void;
  updateTask: (id: string, p: Partial<Task>) => void;
  removeTask: (id: string) => void;
  addMemory: (key: string, value: string) => void;
  updateMemory: (id: string, p: Partial<Memory>) => void;
  removeMemory: (id: string) => void;
}

const KEY = "voxlume:v1";
const uid = () => Math.random().toString(36).slice(2, 10);

const defaults = (): Persisted => ({
  settings: { paused: false, autoSpeak: true, wakeWord: false, allowUploads: false, longTermMemory: true, speechRate: 1, voiceLang: "en-IN" },
  approvals: demoApprovals(),
  tasks: demoTasks(),
  memories: demoMemories(),
  actionLog: [],
  suggestions: [
    { id: "s1", key: "Collabs", value: "Open to brand deals in audio, edtech and travel — not crypto or betting" },
    { id: "s2", key: "Upload days", value: "Shorts go out every Sunday at 11 AM IST" },
  ],
});

const mergeById = <T extends { id: string }>(local: T[], incoming: T[]) => {
  const map = new Map(local.map((x) => [x.id, x]));
  for (const x of incoming) map.set(x.id, { ...map.get(x.id), ...x });
  return [...map.values()];
};

const Ctx = createContext<Store | null>(null);
const ModesCtx = createContext<Modes | null>(null);

/** JSON request helper for the Supabase-backed CRUD routes. */
async function api<T>(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  } catch {
    throw new ApiError("network", "Couldn't reach VOXLUME's server.", 0);
  }
  const j = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok) throw new ApiError(j?.error?.code ?? String(res.status), j?.error?.message ?? `Request failed (${res.status})`, res.status);
  return j as T;
}

export function VoxlumeProvider({ children }: { children: React.ReactNode }) {
  /** Supabase = source of truth for memories/tasks/approvals/log; otherwise localStorage. */
  const dbLive = useContext(ModesCtx)?.supabase === "live";
  const [state, setState] = useState<Persisted>(defaults);
  const [orb, setOrb] = useState<OrbState>("idle");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const hydrated = useRef(false);
  const toastRef = useRef<(t: Omit<ToastItem, "id" | "tone"> & { tone?: ToastItem["tone"] }) => void>(() => {});
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state, dbLive]);

  const patch = useCallback((fn: (s: Persisted) => Persisted) => setState(fn), []);

  // Hydrate from localStorage, then sync with the server (approvals, log, pause).
  useEffect(() => {
    let saved: Partial<Persisted> = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Persisted>;
    } catch {
      /* corrupted storage → defaults */
    }
    if (dbLive) {
      // DB mode: never trust stale local copies of server-owned data.
      saved = Object.fromEntries(
        Object.entries({ settings: saved.settings, suggestions: saved.suggestions }).filter(([, v]) => v !== undefined),
      ) as Partial<Persisted>;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from storage
    setState((s) => ({
      ...s,
      ...saved,
      ...(dbLive ? { memories: [], tasks: [], approvals: [], actionLog: [] } : {}),
      settings: { ...s.settings, ...saved.settings },
    }));
    hydrated.current = true;
    if (dbLive) {
      void apiGet<{ paused: boolean }>("/api/control")
        .then((r) => setState((s) => ({ ...s, settings: { ...s.settings, paused: r.paused } })))
        .catch(() => {});
      void Promise.all([api<{ items: Memory[] }>("GET", "/api/memory"), api<{ items: Task[] }>("GET", "/api/tasks")])
        .then(([m, t]) => setState((s) => ({ ...s, memories: m.items, tasks: t.items })))
        .catch((e: unknown) => toastRef.current({ tone: "error", ...describeError(e) }));
    } else {
      void apiPost("/api/control", { paused: Boolean(saved.settings?.paused) }).catch(() => {});
    }
    void apiGet<{ approvals: Approval[]; log: ActionLogEntry[] }>("/api/approvals")
      .then((r) =>
        setState((s) => ({
          ...s,
          approvals: (dbLive ? r.approvals : mergeById(s.approvals, r.approvals)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
          actionLog: (dbLive ? r.log : mergeById(s.actionLog, r.log)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200),
        })),
      )
      .catch(() => {});
  }, [dbLive]);

  useEffect(() => {
    if (!hydrated.current) return;
    try {
      const toSave = dbLive
        ? { settings: state.settings, suggestions: state.suggestions } // server-owned data stays on the server
        : { ...state, actionLog: state.actionLog.slice(0, 200) };
      localStorage.setItem(KEY, JSON.stringify(toSave));
    } catch {
      /* quota / private mode */
    }
  }, [state, dbLive]);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback<Store["toast"]>(
    (t) => {
      const id = uid();
      setToasts((list) => [...list.slice(-3), { tone: "info", ...t, id }]);
      setTimeout(() => dismissToast(id), 4800);
    },
    [dismissToast],
  );
  const reportError = useCallback((e: unknown) => toast({ tone: "error", ...describeError(e) }), [toast]);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  /** Re-read memories/tasks from the server (after a failed optimistic write). */
  const resync = useCallback(() => {
    if (!dbLive) return;
    void Promise.all([api<{ items: Memory[] }>("GET", "/api/memory"), api<{ items: Task[] }>("GET", "/api/tasks")])
      .then(([m, t]) => setState((s) => ({ ...s, memories: m.items, tasks: t.items })))
      .catch(() => {});
  }, [dbLive]);
  /** Optimistic local change + server write (DB mode); local-only in DEMO. */
  const remote = useCallback(
    (fn: () => Promise<unknown>) => {
      if (!dbLive) return;
      fn().catch((e: unknown) => {
        reportError(e);
        resync();
      });
    },
    [dbLive, reportError, resync],
  );

  const ingestApproval = useCallback(
    (a: Approval) => patch((s) => ({ ...s, approvals: mergeById(s.approvals, [a]).sort((x, y) => y.createdAt.localeCompare(x.createdAt)) })),
    [patch],
  );
  const ingestLog = useCallback(
    (e: ActionLogEntry) => patch((s) => ({ ...s, actionLog: [e, ...s.actionLog.filter((x) => x.id !== e.id)].slice(0, 200) })),
    [patch],
  );

  const addTask = useCallback<Store["addTask"]>(
    (t) => {
      const temp = { done: false, ...t, id: uid() };
      patch((s) => ({ ...s, tasks: [temp, ...s.tasks] }));
      remote(async () => {
        const r = await api<{ item: Task }>("POST", "/api/tasks", { title: t.title, dueAt: t.dueAt ?? null, source: t.source, done: t.done });
        patch((s) => ({ ...s, tasks: s.tasks.map((x) => (x.id === temp.id ? r.item : x)) }));
      });
    },
    [patch, remote],
  );
  const addMemory = useCallback(
    (key: string, value: string) => {
      const temp = { id: uid(), key, value, createdAt: new Date().toISOString() };
      patch((s) => ({ ...s, memories: [...s.memories, temp] }));
      remote(async () => {
        const r = await api<{ item: Memory }>("POST", "/api/memory", { key, value });
        patch((s) => ({ ...s, memories: s.memories.map((x) => (x.id === temp.id ? r.item : x)) }));
      });
    },
    [patch, remote],
  );

  const applyEffects = useCallback(
    (effects: ClientEffect[]) => {
      for (const ef of effects) {
        if (ef.kind === "memory.suggest")
          patch((s) => ({ ...s, suggestions: [{ id: uid(), key: ef.key, value: ef.value }, ...s.suggestions].slice(0, 20) }));
        else if (ef.kind === "memory.forget") patch((s) => ({ ...s, memories: s.memories.filter((m) => m.id !== ef.id) }));
        else if (ef.kind === "task.add") {
          const dueAt = ef.dueAt && !Number.isNaN(Date.parse(ef.dueAt)) ? new Date(ef.dueAt).toISOString() : undefined;
          if (ef.id) {
            // already saved by the server → just show it
            const id = ef.id;
            patch((s) => ({ ...s, tasks: [{ id, title: ef.title, dueAt, done: false, source: ef.source }, ...s.tasks.filter((x) => x.id !== id)] }));
          } else addTask({ title: ef.title, dueAt, source: ef.source });
          toast({ tone: "success", title: "Task added", body: ef.title });
        } else if (ef.kind === "upload.start") {
          const file = getFile(ef.fileRef);
          if (!file) {
            toast({ tone: "error", title: "Upload needs the file again", body: "The page was reloaded — re-select the video in YouTube → Schedule." });
            continue;
          }
          toast({ title: `Uploading “${ef.title}”…`, body: "Keep this tab open until it finishes." });
          let last = 0;
          uploadToSession(ef.uploadUrl, file, (pct) => {
            if (pct - last >= 25) {
              last = pct;
              toast({ title: `Uploading… ${pct}%`, body: ef.title });
            }
          })
            .then((r) => {
              invalidateApi("/api/youtube/videos");
              toast({ tone: "success", title: "Upload complete", body: r.id ? `Video id ${r.id}` : ef.title });
            })
            .catch((e: Error) => toast({ tone: "error", title: "Upload failed", body: e.message }));
        }
      }
    },
    [patch, addTask, toast],
  );

  const requestAction = useCallback<Store["requestAction"]>(
    async (tool, payload) => {
      try {
        const r = await apiPost<{ outcome: Outcome; effects: ClientEffect[]; log: ActionLogEntry[] }>("/api/approvals", {
          tool,
          payload,
          paused: stateRef.current.settings.paused,
        });
        if (r.outcome.status === "pending_approval") ingestApproval(r.outcome.approval);
        r.log.forEach(ingestLog);
        applyEffects(r.effects);
        return r.outcome;
      } catch (e) {
        reportError(e);
        return null;
      }
    },
    [ingestApproval, ingestLog, applyEffects, reportError],
  );

  const decideApproval = useCallback<Store["decideApproval"]>(
    async (id, status, payload) => {
      const a = stateRef.current.approvals.find((x) => x.id === id);
      if (!a) return null;
      try {
        const r = await apiPost<{ approval: Approval; outcome?: Outcome; effects: ClientEffect[]; log: ActionLogEntry[] }>(`/api/approvals/${id}`, {
          decision: status,
          tool: a.tool,
          payload: payload ?? a.payload,
          title: a.title,
          summary: a.summary,
          paused: stateRef.current.settings.paused,
        });
        ingestApproval(r.approval);
        r.log.forEach(ingestLog);
        applyEffects(r.effects);
        if (r.outcome?.status === "error") toast({ tone: "error", title: `${a.tool} failed`, body: r.outcome.error });
        const d: Decision = { approvalId: id, tool: a.tool, status, result: r.outcome?.status === "ok" ? r.outcome.result : undefined };
        setDecisions((list) => [...list, d]);
        return d;
      } catch (e) {
        reportError(e);
        return null;
      }
    },
    [ingestApproval, ingestLog, applyEffects, reportError, toast],
  );

  const store = useMemo<Store>(
    () => ({
      ...state,
      orb,
      setOrb,
      toasts,
      toast,
      dismissToast,
      reportError,
      decisions,
      ingestApproval,
      ingestLog,
      applyEffects,
      requestAction,
      decideApproval,
      updateSettings: (p) => {
        patch((s) => ({ ...s, settings: { ...s.settings, ...p } }));
        if (p.paused !== undefined) void apiPost("/api/control", { paused: p.paused }).catch(reportError);
      },
      acceptSuggestion: (id) => {
        const sg = stateRef.current.suggestions.find((x) => x.id === id);
        if (!sg) return;
        patch((s) => ({ ...s, suggestions: s.suggestions.filter((x) => x.id !== id) }));
        addMemory(sg.key, sg.value);
      },
      dismissSuggestion: (id) => patch((s) => ({ ...s, suggestions: s.suggestions.filter((x) => x.id !== id) })),
      addTask,
      updateTask: (id, p) => {
        patch((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
        remote(() =>
          api("PATCH", "/api/tasks", { id, ...("title" in p ? { title: p.title } : {}), ...("done" in p ? { done: p.done } : {}), ...("dueAt" in p ? { dueAt: p.dueAt ?? null } : {}) }),
        );
      },
      removeTask: (id) => {
        patch((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) }));
        remote(() => api("DELETE", `/api/tasks?id=${encodeURIComponent(id)}`));
      },
      addMemory,
      updateMemory: (id, p) => {
        patch((s) => ({ ...s, memories: s.memories.map((m) => (m.id === id ? { ...m, ...p } : m)) }));
        remote(() => api("PATCH", "/api/memory", { id, ...(p.key ? { key: p.key } : {}), ...(p.value ? { value: p.value } : {}) }));
      },
      removeMemory: (id) => {
        patch((s) => ({ ...s, memories: s.memories.filter((m) => m.id !== id) }));
        remote(() => api("DELETE", `/api/memory?id=${encodeURIComponent(id)}`));
      },
    }),
    [state, orb, toasts, toast, dismissToast, reportError, decisions, ingestApproval, ingestLog, applyEffects, requestAction, decideApproval, patch, addTask, addMemory, remote],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useVoxlume() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useVoxlume must be used inside <VoxlumeProvider>");
  return v;
}

/** Integration modes resolved on the server, passed down to the client. */
export type Modes = Record<"gemini" | "elevenlabs" | "google" | "supabase" | "recall" | "calls" | "market", "live" | "demo">;
export function ModesProvider({ modes, children }: { modes: Modes; children: React.ReactNode }) {
  return <ModesCtx.Provider value={modes}>{children}</ModesCtx.Provider>;
}
export function useModes() {
  const v = useContext(ModesCtx);
  if (!v) throw new Error("useModes must be used inside <ModesProvider>");
  return v;
}

/** Signed-in owner (profile + granted scopes only — never tokens). */
export interface OwnerInfo {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  scopes: string[];
}
const OwnerCtx = createContext<OwnerInfo | null>(null);
export function OwnerProvider({ owner, children }: { owner: OwnerInfo | null; children: React.ReactNode }) {
  return <OwnerCtx.Provider value={owner}>{children}</OwnerCtx.Provider>;
}
export const useOwner = () => useContext(OwnerCtx);
