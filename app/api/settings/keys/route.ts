import { z } from "zod";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { describeKeys, KEY_SPECS, saveRuntimeConfig, storageBackend } from "@/lib/server/runtime-config";
import { serverState } from "@/lib/server/state";

/**
 * Settings → API keys.
 * GET → each key's source ("env" = hosting env var, read-only | "app" = saved here | "none") and a MASKED preview.
 * PUT { values: { KEY: "value" | "" } } → encrypt + save ("" removes). Full secret values are never returned.
 */
export async function GET(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "settings-keys", 60);
  if (denied) return denied;
  return Response.json({ storage: storageBackend(), keys: describeKeys() }, { headers: { "Cache-Control": "no-store" } });
}

const Body = z.object({
  values: z.partialRecord(z.enum(KEY_SPECS.map((k) => k.key) as [string, ...string[]]), z.string().max(2000)),
});

export async function PUT(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "settings-keys", 20);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("bad_request", parsed.error.issues.map((i) => i.message).join("; "), 400);
  // Light format checks for the options-type keys.
  for (const [k, v] of Object.entries(parsed.data.values) as [string, string][]) {
    const spec = KEY_SPECS.find((s) => s.key === k)!;
    if (v && spec.options && !spec.options.includes(v)) return jsonError("bad_request", `${k} must be one of: ${spec.options.join(", ")}`, 400);
    if (v && k === "ALLOWED_EMAIL" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return jsonError("bad_request", "ALLOWED_EMAIL must be an email address.", 400);
    if (v && k === "SUPABASE_URL" && !/^https:\/\/[\w.-]+$/.test(v.replace(/\/$/, ""))) return jsonError("bad_request", "SUPABASE_URL must look like https://xxxx.supabase.co", 400);
  }
  try {
    await saveRuntimeConfig(parsed.data.values as Record<string, string>);
  } catch (e) {
    return jsonError("bad_request", (e as Error).message, 400);
  }
  // Log which keys changed — never their values.
  await serverState.log({ tool: "settings.keys", input: { changed: Object.keys(parsed.data.values) }, result: { saved: true }, ok: true });
  return Response.json({ storage: storageBackend(), keys: describeKeys() });
}
