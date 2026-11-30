import "server-only";
import { IntegrationError } from "./errors";

// ELEVENLABS_BASE_URL is only for tests/proxies; leave unset in normal use.
const API = process.env.ELEVENLABS_BASE_URL?.trim() || "https://api.elevenlabs.io/v1";

/** Low-latency, multilingual (Hindi + English), supports voice_settings.speed. */
export const DEFAULT_TTS_MODEL = "eleven_flash_v2_5";
/** Batch speech-to-text model used by the STT fallback. */
export const DEFAULT_STT_MODEL = "scribe_v3";

export function elevenConfigured() {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_VOICE_ID?.trim());
}
export function elevenSttConfigured() {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim());
}

async function fail(res: Response): Promise<never> {
  const body = (await res.json().catch(() => null)) as { detail?: { status?: string; message?: string } | string } | null;
  const detail = typeof body?.detail === "string" ? body.detail : (body?.detail?.message ?? body?.detail?.status ?? "");
  const s = res.status;
  if (s === 401) throw new IntegrationError("ElevenLabs", 401, "auth", "ElevenLabs: invalid API key.");
  if (s === 402 || /paid|subscription|library voice|free.*(tier|users)/i.test(detail))
    throw new IntegrationError(
      "ElevenLabs",
      402,
      "scope",
      "ElevenLabs: this voice isn't available on your plan (Voice Library voices need a paid plan via API). Pick a default/premade voice ID or upgrade.",
    );
  if (s === 403) throw new IntegrationError("ElevenLabs", 403, "scope", `ElevenLabs: access denied. ${detail}`.trim());
  if (s === 404) throw new IntegrationError("ElevenLabs", 404, "upstream", "ElevenLabs: voice not found — check ELEVENLABS_VOICE_ID.");
  if (s === 429) throw new IntegrationError("ElevenLabs", 429, "rate", "ElevenLabs: rate limit or character quota exceeded.");
  throw new IntegrationError("ElevenLabs", s, "upstream", `ElevenLabs error ${s}${detail ? `: ${detail}` : ""}`);
}

/** Text-to-speech → MP3 byte stream (piped straight to the browser). */
export async function synthesize(text: string, opts: { speed?: number; signal?: AbortSignal } = {}) {
  const voice = encodeURIComponent(process.env.ELEVENLABS_VOICE_ID!.trim());
  let res: Response;
  try {
    res = await fetch(`${API}/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim(), "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text,
        model_id: process.env.ELEVENLABS_MODEL_ID?.trim() || DEFAULT_TTS_MODEL,
        voice_settings: { stability: 0.45, similarity_boost: 0.8, speed: Math.min(1.2, Math.max(0.7, opts.speed ?? 1)) },
      }),
      signal: opts.signal,
    });
  } catch {
    throw new IntegrationError("ElevenLabs", 0, "network", "ElevenLabs: network error — couldn't reach the service.");
  }
  if (!res.ok || !res.body) await fail(res);
  return res.body!;
}

/** Speech-to-text (fallback for browsers without Web Speech). */
export async function transcribe(audio: Blob, languageCode?: string) {
  const form = new FormData();
  form.append("model_id", DEFAULT_STT_MODEL);
  form.append("file", audio, "speech.webm");
  if (languageCode) form.append("language_code", languageCode);
  form.append("tag_audio_events", "false");
  let res: Response;
  try {
    res = await fetch(`${API}/speech-to-text`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY!.trim() },
      body: form,
    });
  } catch {
    throw new IntegrationError("ElevenLabs", 0, "network", "ElevenLabs: network error — couldn't reach the service.");
  }
  if (!res.ok) await fail(res);
  const j = (await res.json()) as { text?: string; language_code?: string };
  return { text: (j.text ?? "").trim(), language: j.language_code };
}
