import { elevenSttConfigured, transcribe } from "@/lib/integrations/elevenlabs";
import { IntegrationError } from "@/lib/integrations/errors";
import { jsonError, limit, requireOwner } from "@/lib/server/http";

export const maxDuration = 60;
const MAX_BYTES = 10 * 1024 * 1024; // ~10 MB ≈ several minutes of opus

/**
 * POST multipart { audio: Blob, lang?: "en-IN" | "hi-IN" } → { text }.
 * Fallback for browsers without the Web Speech API. Needs ELEVENLABS_API_KEY.
 */
export async function POST(req: Request) {
  const denied = (await requireOwner(req)) ?? limit(req, "stt", 20);
  if (denied) return denied;
  if (!elevenSttConfigured())
    return jsonError("bad_request", "Speech-to-text fallback needs ELEVENLABS_API_KEY. Use Chrome/Edge for built-in voice input.", 501, { demo: true });

  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return jsonError("bad_request", "Missing audio", 400);
  if (audio.size > MAX_BYTES) return jsonError("bad_request", "Audio too long (max ~10 MB)", 413);
  if (audio.type && !/^audio\/|^video\/webm/.test(audio.type)) return jsonError("bad_request", "Unsupported audio type", 415);
  const lang = form?.get("lang") === "hi-IN" ? "hin" : undefined; // auto-detect handles Hinglish well

  try {
    return Response.json(await transcribe(audio, lang));
  } catch (e) {
    if (e instanceof IntegrationError) return jsonError("upstream", e.message, e.status || 502, { service: "elevenlabs", kind: e.code });
    return jsonError("upstream", "ElevenLabs: unexpected error", 502);
  }
}
