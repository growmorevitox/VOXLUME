import { z } from "zod";
import type { Approval } from "@/lib/types";
import type { ClientEffect } from "@/lib/tools/types";

/** POST /api/chat body. */
export const ChatRequest = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "model"]), text: z.string().max(8000) }))
    .min(1)
    .max(40),
  event: z
    .object({
      type: z.literal("approval"),
      tool: z.string().max(64),
      status: z.enum(["approved", "rejected"]),
      result: z.unknown().optional(),
    })
    .optional(),
  memories: z
    .array(z.object({ id: z.string().max(64), key: z.string().max(60), value: z.string().max(600), createdAt: z.string().max(40).optional() }))
    .max(200)
    .default([]),
  openTasks: z.array(z.object({ title: z.string().max(200), dueAt: z.string().max(40).optional() })).max(50).default([]),
  paused: z.boolean().default(false),
  longTermMemory: z.boolean().default(true),
});
export type ChatRequest = z.infer<typeof ChatRequest>;

/** NDJSON events streamed back from /api/chat. */
export type ChatEvent =
  | { type: "meta"; brain: "gemini" | "offline"; model?: string }
  | { type: "step"; id: string; name: string; status: "running" | "done" | "error" | "approval" | "blocked" }
  | { type: "text"; delta: string }
  | { type: "approval"; approval: Approval }
  | { type: "effect"; effect: ClientEffect }
  | { type: "log"; entry: { id: string; tool: string; input: unknown; result: unknown; ok: boolean; createdAt: string } }
  | { type: "error"; code: string; message: string }
  | { type: "done" };
