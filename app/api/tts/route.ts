import { z } from "zod";
import { elevenConfigured, synthesize } from "@/lib/integrations/elevenlabs";
import { IntegrationError } from "@/lib/integrations/errors";
import { jsonError, limit, requireOwner } from "@/lib/server/http";

export const maxDuration = 30;

const Body = z.object({
  text: z.string().trim().min(1).max(1200),
  speed: z.number().min(0.7).max(1.2).default(1),
});

/**
 * POST { text, speed } → streamed audio/mpeg from ElevenLabs.
 * No ElevenLabs key: 200 JSON { demo: true } → the browser uses its built-in voice.
 */
export async function POST(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "tts", 30);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("bad_request", "Expected { text (1-1200 chars), speed? }", 400);
  if (!elevenConfigured()) return Response.json({ demo: true });

  try {
    const audio = await synthesize(parsed.data.text, { speed: parsed.data.speed, signal: req.signal });
    return new Response(audio, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
    });
  } catch (e) {
    if (e instanceof IntegrationError) return jsonError("upstream", e.message, e.status || 502, { service: "elevenlabs", kind: e.code });
    return jsonError("upstream", "ElevenLabs: unexpected error", 502, { service: "elevenlabs" });
  }
}
