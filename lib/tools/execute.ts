import "server-only";
import { serverState, newId } from "@/lib/server/state";
import { toIntegrationError } from "@/lib/integrations/errors";
import type { ActionLogEntry, Approval } from "@/lib/types";
import { getTool } from "./registry";
import type { ToolContext } from "./types";

export type ToolOutcome =
  | { status: "ok"; result: unknown; logId: string; logEntry?: ActionLogEntry }
  | { status: "pending_approval"; approval: Approval }
  | { status: "error"; error: string; code?: string }
  | { status: "blocked"; error: string };

function needsApproval(tool: NonNullable<ReturnType<typeof getTool>>, input: unknown) {
  return typeof tool.needsApproval === "function" ? tool.needsApproval(input) : tool.needsApproval;
}

/**
 * Validate + run a tool. Read-only tools execute immediately; sensitive tools
 * become approval requests. Pause blocks everything.
 */
export async function runTool(name: string, rawArgs: unknown, ctx: ToolContext, opts: { paused: boolean }): Promise<ToolOutcome> {
  const tool = getTool(name);
  if (!tool) return { status: "error", error: `Unknown tool: ${name}` };
  if (opts.paused || (await serverState.isPaused())) return { status: "blocked", error: "VOXLUME is paused — no tools may run." };

  const parsed = tool.schema.safeParse(rawArgs ?? {});
  if (!parsed.success) return { status: "error", error: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };

  if (needsApproval(tool, parsed.data)) {
    const d = tool.describe?.(parsed.data) ?? { title: name, summary: "" };
    const approval = await serverState.putApproval({
      id: newId(),
      tool: name,
      title: d.title,
      summary: d.summary,
      payload: parsed.data as Record<string, unknown>,
      status: "pending",
      createdAt: new Date().toISOString(),
    });
    return { status: "pending_approval", approval };
  }
  return execute(name, parsed.data, ctx);
}

/** Execute an already-validated (or owner-approved) call and write the action log. */
export async function execute(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const tool = getTool(name)!;
  try {
    const result = await tool.handler(input, ctx);
    const entry = await serverState.log({ tool: name, input, result, ok: true });
    return { status: "ok", result, logId: entry.id, logEntry: entry };
  } catch (e) {
    const err = toIntegrationError(name, e);
    await serverState.log({ tool: name, input, result: { error: err.message }, ok: false });
    return { status: "error", error: err.message, code: err.code };
  }
}

/** Owner decided on an approval. Re-validates the (possibly edited) payload. */
export async function decideApproval(
  id: string,
  decision: "approved" | "rejected",
  fallback: { tool: string; payload: unknown; title?: string; summary?: string },
  ctx: ToolContext,
): Promise<{ approval: Approval; outcome?: ToolOutcome; error?: string }> {
  const tool = getTool(fallback.tool);
  if (!tool) return { approval: undefined as never, error: `Unknown tool: ${fallback.tool}` };
  if (tool.needsApproval === false)
    return { approval: undefined as never, error: "This tool does not use approvals." };

  const existing = await serverState.getApproval(id);
  if (existing && existing.status !== "pending") return { approval: existing, error: "Already decided." };

  const parsed = tool.schema.safeParse(fallback.payload);
  if (decision === "approved" && !parsed.success)
    return { approval: existing as Approval, error: `Invalid payload: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}` };

  const approval = await serverState.putApproval({
    ...(existing ?? { id, tool: fallback.tool, title: fallback.title ?? fallback.tool, summary: fallback.summary ?? "", createdAt: new Date().toISOString() }),
    payload: (parsed.success ? parsed.data : fallback.payload) as Record<string, unknown>,
    status: decision,
    decidedAt: new Date().toISOString(),
  } as Approval);

  if (decision === "rejected") {
    await serverState.log({ tool: fallback.tool, input: approval.payload, result: { decision: "rejected" }, ok: false });
    return { approval };
  }
  const outcome = await execute(fallback.tool, approval.payload, ctx);
  return { approval, outcome };
}
