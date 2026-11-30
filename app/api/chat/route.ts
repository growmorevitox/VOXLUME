import type { Content, Part } from "@google/genai";
import { buildSystemPrompt } from "@/lib/ai/system-prompt";
import { fillArgs, phraseDemo, planDemo } from "@/lib/ai/demo-brain";
import { ChatRequest, type ChatEvent } from "@/lib/chat/protocol";
import { toIntegrationError } from "@/lib/integrations/errors";
import { gemini, geminiConfigured, geminiModel } from "@/lib/integrations/gemini";
import { memory } from "@/lib/integrations/memory";
import { integrationModes } from "@/lib/integrations/status";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { serverState } from "@/lib/server/state";
import { integrationErrorResponse } from "@/lib/server/integration-response";
import { repo, supabaseConfigured } from "@/lib/server/repo";
import { runTool, type ToolOutcome } from "@/lib/tools/execute";
import { functionDeclarations } from "@/lib/tools/registry";
import type { ToolContext } from "@/lib/tools/types";

export const maxDuration = 60;

const MAX_TOOL_ROUNDS = 5;
const encoder = new TextEncoder();

/** What Gemini sees as the function result (approval → pending, never "done"). */
function toFunctionResponse(o: ToolOutcome): Record<string, unknown> {
  switch (o.status) {
    case "ok":
      return { status: "ok", result: o.result };
    case "pending_approval":
      return { status: "pending_approval", approvalId: o.approval.id, message: "Waiting for the owner's approval. Not executed yet." };
    case "blocked":
      return { status: "blocked", error: o.error };
    case "error":
      return { status: "error", error: o.error };
  }
}

export async function POST(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "chat", 30);
  if (denied) return denied;

  let body: ChatRequest;
  try {
    body = ChatRequest.parse(await req.json());
  } catch (e) {
    return jsonError("bad_request", `Invalid request: ${(e as Error).message.slice(0, 300)}`, 400);
  }

  const paused = body.paused || (await serverState.isPaused());
  const now = new Date();
  const lastUser = [...body.messages].reverse().find((m) => m.role === "user")?.text ?? "";
  // Supabase is the source of truth when configured; otherwise the browser sends its local data.
  const persist = supabaseConfigured();
  let allMemories = body.memories;
  let openTasks = body.openTasks;
  if (persist) {
    try {
      const [m, t] = await Promise.all([repo().memories.list(), repo().tasks.list()]);
      allMemories = m;
      openTasks = t.filter((x) => !x.done).map((x) => ({ title: x.title, dueAt: x.dueAt }));
    } catch (e) {
      return integrationErrorResponse("Supabase", e);
    }
  }
  const memories = body.longTermMemory ? memory.relevant(allMemories, lastUser, 6) : [];
  const ctx: ToolContext = {
    now,
    memories,
    memoryIds: body.longTermMemory ? allMemories.map((m) => m.id) : [],
    openTasks,
    persist,
    effects: [],
    via: "chat",
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      const flushEffects = () => {
        for (const effect of ctx.effects.splice(0)) send({ type: "effect", effect });
      };
      const call = async (name: string, args: unknown, id: string) => {
        send({ type: "step", id, name, status: "running" });
        const outcome = await runTool(name, args, ctx, { paused });
        send({
          type: "step",
          id,
          name,
          status: outcome.status === "ok" ? "done" : outcome.status === "pending_approval" ? "approval" : outcome.status === "blocked" ? "blocked" : "error",
        });
        if (outcome.status === "pending_approval") send({ type: "approval", approval: outcome.approval });
        if (outcome.status === "ok" && outcome.logEntry) send({ type: "log", entry: outcome.logEntry });
        flushEffects();
        return outcome;
      };

      try {
        if (paused && !body.event) {
          send({ type: "meta", brain: geminiConfigured() ? "gemini" : "demo" });
          send({ type: "text", delta: "VOXLUME is paused — I won't run any tools or actions until you resume me in Settings." });
          return;
        }
        if (geminiConfigured()) await runGemini();
        else await runDemo();
      } catch (e) {
        const err = toIntegrationError("Gemini", e);
        send({ type: "error", code: err.code, message: err.message });
      } finally {
        send({ type: "done" });
        controller.close();
      }

      /* ── Gemini: stream text, execute function calls, loop ── */
      async function runGemini() {
        const model = geminiModel();
        send({ type: "meta", brain: "gemini", model });
        const modes = integrationModes();
        const systemInstruction = buildSystemPrompt({
          now,
          memories,
          demoData: [modes.google, modes.calls, modes.market].includes("demo"),
        });
        const contents: Content[] = body.messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
        if (body.event) {
          contents.push({
            role: "user",
            parts: [
              {
                text: `[System update] The owner ${body.event.status.toUpperCase()} the pending "${body.event.tool}" action.` +
                  (body.event.result !== undefined ? ` Result: ${JSON.stringify(body.event.result).slice(0, 2000)}` : "") +
                  " Briefly confirm what happened in one or two sentences.",
              },
            ],
          });
        }
        const tools = [{ functionDeclarations: functionDeclarations() }];

        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
          const res = await gemini().models.generateContentStream({
            model,
            contents,
            config: {
              systemInstruction,
              tools: paused || round === MAX_TOOL_ROUNDS ? undefined : tools,
              temperature: 0.7,
            },
          });
          const modelParts: Part[] = [];
          const calls: { id: string; name: string; args: unknown }[] = [];
          for await (const chunk of res) {
            for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
              modelParts.push(part); // keep thought signatures intact for the next round
              if (part.text && !part.thought) send({ type: "text", delta: part.text });
              if (part.functionCall?.name)
                calls.push({
                  id: part.functionCall.id ?? `${part.functionCall.name}-${round}-${calls.length}`,
                  name: part.functionCall.name,
                  args: part.functionCall.args ?? {},
                });
            }
          }
          if (!calls.length) return;
          contents.push({ role: "model", parts: modelParts });
          const responses: Part[] = [];
          for (const c of calls) {
            const outcome = await call(c.name, c.args, c.id);
            responses.push({ functionResponse: { id: c.id, name: c.name, response: toFunctionResponse(outcome) } });
          }
          contents.push({ role: "user", parts: responses });
        }
      }

      /* ── DEMO brain: same registry + executor, templated phrasing ── */
      async function runDemo() {
        send({ type: "meta", brain: "demo" });
        let text: string;
        if (body.event) {
          text =
            body.event.status === "approved"
              ? `Done — “${body.event.tool}” approve ho gaya. DEMO mode hai, isliye koi real external action nahi hua.`
              : `Theek hai, “${body.event.tool}” cancel kar diya. Kuch nahi bheja gaya.`;
        } else {
          const plan = planDemo(lastUser);
          const results: { name: string; outcome: ToolOutcome }[] = [];
          for (const [i, p] of plan.entries()) {
            const filled = fillArgs(p, results);
            await new Promise((r) => setTimeout(r, 250)); // let the step chips breathe
            results.push({ name: filled.name, outcome: await call(filled.name, filled.args, `demo-${i}`) });
          }
          text = phraseDemo(results);
        }
        // stream word-by-word so the UI types naturally
        const words = text.split(/(\s+)/);
        for (let i = 0; i < words.length; i += 4) {
          send({ type: "text", delta: words.slice(i, i + 4).join("") });
          await new Promise((r) => setTimeout(r, 35));
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
