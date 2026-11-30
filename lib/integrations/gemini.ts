import "server-only";
import { GoogleGenAI } from "@google/genai";
import { toIntegrationError } from "./errors";

/** Default when GEMINI_MODEL is unset: the current stable Flash model. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

let client: GoogleGenAI | null = null;

export function geminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function geminiModel() {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

export function gemini(): GoogleGenAI {
  if (!geminiConfigured()) throw new Error("GEMINI_API_KEY is not set");
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!.trim() });
  return client;
}

/** One-shot structured generation (JSON validated by the caller's Zod schema). */
export async function generateJSON<T>(opts: {
  system: string;
  prompt: string;
  jsonSchema: unknown;
  parse: (v: unknown) => T;
  temperature?: number;
}): Promise<T> {
  try {
    const res = await gemini().models.generateContent({
      model: geminiModel(),
      contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
      config: {
        systemInstruction: opts.system,
        responseMimeType: "application/json",
        responseJsonSchema: opts.jsonSchema,
        temperature: opts.temperature ?? 0.8,
      },
    });
    return opts.parse(JSON.parse(res.text ?? "{}"));
  } catch (e) {
    throw toIntegrationError("Gemini", e);
  }
}
