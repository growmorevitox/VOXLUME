import "server-only";
import { z } from "zod";
import { jsonError, limit, requireOwner } from "./http";
import { integrationErrorResponse } from "./integration-response";
import { supabaseConfigured } from "./repo";

/** Shared guard for the memory/tasks CRUD routes. */
export async function guard(req: Request) {
  return (await requireOwner(req)) ?? limit(req, "crud", 120);
}

/** In DEMO (no Supabase) the browser's localStorage is the source of truth. */
export const localMode = () => (supabaseConfigured() ? null : Response.json({ local: true, items: [] }));

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T> | Response> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  return parsed.success ? parsed.data : jsonError("bad_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), 400);
}

export const idParam = (req: Request) => {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  return /^[\w-]{1,64}$/.test(id) ? id : null;
};

export async function run(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    return integrationErrorResponse("Supabase", e);
  }
}
