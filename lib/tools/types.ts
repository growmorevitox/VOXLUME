import type { z } from "zod";
import type { MemoryLike } from "@/lib/memory/retrieve";

/** Side-effects the browser applies (memory/tasks live client-side until Phase 5). */
export type ClientEffect =
  | { kind: "memory.suggest"; key: string; value: string }
  | { kind: "memory.forget"; id: string }
  | { kind: "task.add"; title: string; dueAt?: string; source: "conversation" | "meeting"; id?: string }
  | { kind: "notetaker.started"; eventId?: string; meetUrl: string; botName: string }
  /** Browser uploads the held file straight to Google's resumable session URL. */
  | { kind: "upload.start"; uploadUrl: string; fileRef: string; title: string };

export interface ToolContext {
  now: Date;
  memories: MemoryLike[];
  openTasks: { title: string; dueAt?: string }[];
  /** Ids of ALL stored memories (memories above is only the top-k relevant ones). */
  memoryIds: string[];
  /** true when Supabase is the source of truth: tools write to the DB directly. */
  persist: boolean;
  effects: ClientEffect[];
  /** "chat" = called by Gemini, "approval" = owner approved, "ui" = a module button. */
  via: "chat" | "approval" | "ui";
}

export interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  /** true, or a predicate (e.g. create_event only when guests are invited). */
  needsApproval: boolean | ((input: z.infer<S>) => boolean);
  /** Human-readable card text for the approval request. */
  describe?: (input: z.infer<S>) => { title: string; summary: string };
  handler: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
}

export const defineTool = <S extends z.ZodType>(t: ToolDef<S>): ToolDef<S> => t;
