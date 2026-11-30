import "server-only";
import type { ToolContext } from "@/lib/tools/types";
import { supabaseConfigured } from "./repo";

export const uiContext = (via: ToolContext["via"] = "ui"): ToolContext => ({
  now: new Date(),
  memories: [],
  openTasks: [],
  memoryIds: [],
  persist: supabaseConfigured(),
  effects: [],
  via,
});
