import "server-only";
import { z } from "zod";
import { generateJSON, geminiConfigured } from "@/lib/integrations/gemini";
import type { CallIntent } from "@/lib/types";

const Out = z.object({ intent: z.enum(["Brand Deal", "Personal", "Spam"]), summary: z.string().max(500), caller: z.string().max(80).optional() });

export function heuristicIntent(text: string): CallIntent {
  const t = text.toLowerCase();
  if (/(sponsor|brand|collab|integration|campaign|rate card|media kit|agency|partnership|paid promotion)/.test(t)) return "Brand Deal";
  if (/(loan|offer|lottery|verify your|kyc|insurance|credit card|investment scheme|robocall|press 1|prize)/.test(t)) return "Spam";
  return "Personal";
}

/** Classify a finished call (Gemini when configured, keywords otherwise). */
export async function classifyCall(transcript: string, providerSummary?: string): Promise<{ intent: CallIntent; summary: string; caller?: string }> {
  const basis = `${providerSummary ?? ""}\n${transcript}`.trim();
  if (!basis) return { intent: "Spam", summary: "Silent or very short call." };
  if (!geminiConfigured()) return { intent: heuristicIntent(basis), summary: (providerSummary || transcript).slice(0, 300) };
  return generateJSON({
    system:
      "Classify a phone call answered by an AI receptionist for a YouTube creator. intent: 'Brand Deal' (sponsorships, collaborations, agencies), " +
      "'Personal' (friends, family, team, genuine people) or 'Spam' (sales, scams, robocalls). summary: 1-2 factual sentences incl. what the caller wants " +
      "and any details collected (name, company, budget, callback number). caller: the caller's name/company if stated.",
    prompt: basis.slice(0, 20_000),
    jsonSchema: { type: "object", properties: { intent: { type: "string", enum: ["Brand Deal", "Personal", "Spam"] }, summary: { type: "string" }, caller: { type: "string" } }, required: ["intent", "summary"] },
    parse: (v) => Out.parse(v),
    temperature: 0.2,
  });
}
