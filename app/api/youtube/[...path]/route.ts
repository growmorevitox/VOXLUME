import { z } from "zod";
import { toIntegrationError } from "@/lib/integrations/errors";
import { generateJSON, geminiConfigured } from "@/lib/integrations/gemini";
import { youtube } from "@/lib/integrations/youtube";
import { jsonError, limit, requireOwner } from "@/lib/server/http";
import { integrationErrorResponse } from "@/lib/server/integration-response";

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const denied = (await requireOwner(req)) ?? limit(req, "youtube", 60);
  if (denied) return denied;
  const route = (await params).path.join("/");
  const q = new URL(req.url).searchParams;
  try {
    if (route === "overview") {
      const days = Math.min(365, Math.max(7, Number(q.get("days")) || 180));
      const [c, d, y] = await Promise.all([youtube.channelStats(), youtube.daily(days), youtube.yearWatchHours()]);
      return Response.json({ demo: c.demo, channel: c.channel, daily: d.daily, yearWatchHours: y.hours });
    }
    if (route === "videos") {
      const n = Math.min(20, Math.max(1, Number(q.get("limit")) || 8));
      return Response.json(await youtube.recentVideos(n));
    }
    if (route === "comments") {
      const videoId = q.get("videoId") ?? undefined;
      if (videoId && !/^[\w-]{6,20}$/.test(videoId)) return jsonError("bad_request", "Bad videoId", 400);
      return Response.json(await youtube.comments(videoId));
    }
    return jsonError("not_found", `Unknown endpoint: /api/youtube/${route}`, 404);
  } catch (e) {
    return integrationErrorResponse("YouTube", e);
  }
}

/**
 * /api/youtube/* — AI endpoints (need Gemini):
 *   POST ai/ideas    { topic? }
 *   POST ai/script   { idea, length }
 *   POST ai/reply    { author, text, videoTitle }
 * GET endpoints (real data via googleapis; 409 not_connected until Google is set up):
 *   overview?days=180  { channel, daily[], yearWatchHours }
 *   videos?limit=8     { videos[], scheduled[] }
 *   comments?videoId=  { comments[] }
 * Writes (post reply, upload) go through the approval system (/api/approvals).
 */
/** Channel-aware system prompt (uses the connected channel's real name and description). */
async function systemPrompt() {
  const c = await youtube.channelStats().catch(() => null);
  const about = c ? `the YouTube channel "${c.channel.title}"${c.channel.description ? ` (${c.channel.description.slice(0, 300)})` : ""}` : "a YouTube creator";
  return `You are VOXLUME, assistant to ${about}. Be specific and original; avoid clickbait lies. Hinglish is fine where natural.`;
}
const NEEDS_GEMINI = () => jsonError("not_connected", "Gemini isn't connected — add your Gemini API key in Settings → Gemini.", 409, { service: "gemini" });

const Ideas = z.object({ ideas: z.array(z.object({ title: z.string(), angle: z.string(), score: z.number().min(0).max(100) })).min(1).max(8) });
const Script = z.object({
  hooks: z.array(z.string()).min(1).max(5),
  titles: z.array(z.string()).min(1).max(5),
  outline: z.array(z.string()).min(1).max(12),
  description: z.string(),
  tags: z.array(z.string()).max(20),
  thumbnailText: z.array(z.string()).min(1).max(5),
});
const Reply = z.object({ reply: z.string().min(1).max(600) });
const js = (s: z.ZodType) => {
  const schema = z.toJSONSchema(s) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
};

export async function POST(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const denied = (await requireOwner(req)) ?? limit(req, "youtube-ai", 20);
  if (denied) return denied;
  const route = (await params).path.join("/");
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  try {
    if (route === "ai/ideas") {
      const { topic } = z.object({ topic: z.string().max(200).optional() }).parse(body);
      if (!geminiConfigured()) return NEEDS_GEMINI();
      const { videos } = await youtube.recentVideos(8);
      const top = videos.map((v) => `${v.title} — ${v.views} views`).join("\n");
      const out = await generateJSON({
        system: await systemPrompt(),
        prompt: `Top recent videos:\n${top}\n\nGenerate 5 new video ideas${topic ? ` about: ${topic}` : " that build on what's working"}. ` +
          "Each: title (<70 chars), one-line angle, and an estimated potential score 0-100.",
        jsonSchema: js(Ideas),
        parse: (v) => Ideas.parse(v),
      });
      return Response.json({ demo: false, ...out });
    }
    if (route === "ai/script") {
      const { idea, length } = z.object({ idea: z.string().min(3).max(300), length: z.enum(["1", "10", "18"]) }).parse(body);
      if (!geminiConfigured()) return NEEDS_GEMINI();
      const out = await generateJSON({
        system: await systemPrompt(),
        prompt: `Write a script package for: "${idea}". Target length: ${length === "1" ? "a ≤60s YouTube Short" : `~${length} minutes`}.\n` +
          "Return: 3 hooks (first 10 seconds), 3 titles (<70 chars), a detailed outline (6-10 beats), a description with chapter timestamps, 8-12 tags, 3 thumbnail texts (≤3 words each).",
        jsonSchema: js(Script),
        parse: (v) => Script.parse(v),
      });
      return Response.json({ demo: false, ...out });
    }
    if (route === "ai/reply") {
      const b = z.object({ author: z.string().max(100), text: z.string().max(2000), videoTitle: z.string().max(200) }).parse(body);
      if (!geminiConfigured()) return NEEDS_GEMINI();
      const out = await generateJSON({
        system: await systemPrompt(),
        prompt: `Draft a short, warm reply (1-2 sentences) from the creator to this comment on "${b.videoTitle}". Match the commenter's language.\n${b.author}: ${b.text}`,
        jsonSchema: js(Reply),
        parse: (v) => Reply.parse(v),
        temperature: 0.7,
      });
      return Response.json({ demo: false, ...out });
    }
    return jsonError("not_found", `Unknown endpoint: /api/youtube/${route}`, 404);
  } catch (e) {
    if (e instanceof z.ZodError) return jsonError("bad_request", e.issues.map((i) => i.message).join("; "), 400);
    const err = toIntegrationError("Gemini", e);
    return jsonError("upstream", err.message, err.status || 502, { service: "gemini", kind: err.code });
  }
}
