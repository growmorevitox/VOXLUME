/** Shared (client-safe) shape of /api/health/<service> results. */
export interface HealthResult {
  service: "gemini" | "elevenlabs" | "google" | "supabase" | "recall" | "calls" | "market";
  status: "live" | "off" | "error";
  latencyMs: number;
  message: string;
  warnings: string[];
  checkedAt: string;
}
