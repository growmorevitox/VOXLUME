import "server-only";
import { topK, type MemoryLike } from "@/lib/memory/retrieve";

/**
 * Memory adapter. Phase 2: memories live in the browser (localStorage) and are
 * sent with each chat request; Phase 5 moves them to Supabase.
 */
export const memory = {
  relevant(all: MemoryLike[], query: string, k = 5) {
    return topK(all, query, k);
  },
};
