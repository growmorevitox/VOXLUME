import { z } from "zod";
import { body, guard, idParam, localMode, run } from "@/lib/server/crud";
import { jsonError } from "@/lib/server/http";
import { repo } from "@/lib/server/repo";

/** Tasks (Supabase). Without Supabase the browser keeps them in localStorage. */
const Title = z.string().trim().min(1).max(200);
const Due = z.iso.datetime({ offset: true }).nullable();

export async function GET(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  return run(async () => Response.json({ local: false, items: await repo().tasks.list() }));
}

export async function POST(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  const b = await body(
    req,
    z.object({ title: Title, dueAt: Due.optional(), source: z.enum(["meeting", "conversation", "manual"]).default("manual"), done: z.boolean().optional() }),
  );
  if (b instanceof Response) return b;
  return run(async () => Response.json({ item: await repo().tasks.add(b) }, { status: 201 }));
}

export async function PATCH(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  const b = await body(req, z.object({ id: z.string().min(1).max(64), title: Title.optional(), dueAt: Due.optional(), done: z.boolean().optional() }));
  if (b instanceof Response) return b;
  const { id, ...patch } = b;
  return run(async () => {
    const item = await repo().tasks.update(id, patch);
    return item ? Response.json({ item }) : jsonError("not_found", "Task not found", 404);
  });
}

export async function DELETE(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  const id = idParam(req);
  if (!id) return jsonError("bad_request", "Missing or bad id", 400);
  return run(async () => ((await repo().tasks.remove(id)) ? Response.json({ ok: true }) : jsonError("not_found", "Task not found", 404)));
}
