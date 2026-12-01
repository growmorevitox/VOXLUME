import { z } from "zod";
import { body, guard, idParam, localMode, run } from "@/lib/server/crud";
import { jsonError } from "@/lib/server/http";
import { repo } from "@/lib/server/repo";

/** Long-term memories (Supabase). Without Supabase the browser keeps them in localStorage. */
const Key = z.string().trim().min(1).max(60);
const Value = z.string().trim().min(1).max(600);

export async function GET(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  return run(async () => Response.json({ local: false, items: await repo().memories.list() }));
}

export async function POST(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  const b = await body(req, z.object({ key: Key, value: Value }));
  if (b instanceof Response) return b;
  return run(async () => Response.json({ item: await repo().memories.add(b.key, b.value) }, { status: 201 }));
}

export async function PATCH(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  const b = await body(req, z.object({ id: z.string().min(1).max(64), key: Key.optional(), value: Value.optional() }));
  if (b instanceof Response) return b;
  return run(async () => {
    const item = await repo().memories.update(b.id, { ...(b.key ? { key: b.key } : {}), ...(b.value ? { value: b.value } : {}) });
    return item ? Response.json({ item }) : jsonError("not_found", "Memory not found", 404);
  });
}

export async function DELETE(req: Request) {
  const denied = (await guard(req)) ?? localMode();
  if (denied) return denied;
  const id = idParam(req);
  if (!id) return jsonError("bad_request", "Missing or bad id", 400);
  return run(async () => ((await repo().memories.remove(id)) ? Response.json({ ok: true }) : jsonError("not_found", "Memory not found", 404)));
}
