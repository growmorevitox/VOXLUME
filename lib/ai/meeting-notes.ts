import "server-only";
import { z } from "zod";
import { generateJSON, geminiConfigured } from "@/lib/integrations/gemini";

export const Notes = z.object({
  summary: z.string().max(2000),
  decisions: z.array(z.string().max(300)).max(20),
  actionItems: z.array(z.object({ title: z.string().max(200), owner: z.string().max(80).optional(), due: z.string().max(40).optional() })).max(30),
});
export type Notes = z.infer<typeof Notes>;

/** Fallback without Gemini: first sentences as summary, "will/need to/action" lines as tasks. */
function heuristic(transcript: string): Notes {
  const sentences = transcript.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter(Boolean);
  const actions = sentences
    .filter((s) => /\b(will|need to|let's|action item|todo|follow up|send|share)\b/i.test(s))
    .slice(0, 8)
    .map((s) => ({ title: s.replace(/^[^:]{1,40}:\s*/, "").slice(0, 180) }));
  return { summary: sentences.slice(0, 3).join(" ").slice(0, 600) || "No speech captured.", decisions: [], actionItems: actions };
}

/** Summary, decisions and action items from a meeting transcript (Gemini when configured). */
export async function analyzeTranscript(transcript: string, meetingTitle?: string): Promise<Notes & { brain: "gemini" | "heuristic" }> {
  const t = transcript.slice(0, 120_000); // keep the prompt bounded
  if (!t.trim()) return { summary: "No transcript was captured for this meeting.", decisions: [], actionItems: [], brain: "heuristic" };
  if (!geminiConfigured()) return { ...heuristic(t), brain: "heuristic" };
  const out = await generateJSON({
    system:
      "You turn meeting transcripts into crisp notes for a YouTube creator. Use only what was said. " +
      "summary: 2-4 sentences. decisions: concrete agreements. actionItems: specific tasks with owner (use 'You' for the creator when clear) and due (as said, e.g. 'Friday').",
    prompt: `${meetingTitle ? `Meeting: ${meetingTitle}\n` : ""}Transcript:\n${t}`,
    jsonSchema: (() => {
      const s = z.toJSONSchema(Notes) as Record<string, unknown>;
      delete s.$schema;
      return s;
    })(),
    parse: (v) => Notes.parse(v),
    temperature: 0.3,
  });
  return { ...out, brain: "gemini" };
}
