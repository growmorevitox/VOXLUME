/**
 * Lightweight top-k memory relevance: token overlap (with light stemming)
 * plus a category/key boost and a small recency bonus. No embeddings needed;
 * Phase 5 can swap in pgvector without changing callers.
 */
export interface MemoryLike {
  id: string;
  key: string;
  value: string;
  createdAt?: string;
}

const STOP = new Set("a an the is are was to of in on for and or my me i you your it this that with be ka ki ke hai ko se kya".split(" "));
const tokens = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => t.replace(/(ing|ed|es|s)$/, ""));

/** Core identity memories are always useful context. */
const ALWAYS = /^(name|channel|niche|voice)$/i;

export function topK<T extends MemoryLike>(memories: T[], query: string, k = 5): T[] {
  const q = new Set(tokens(query));
  const now = Date.now();
  return memories
    .map((m) => {
      const mt = tokens(`${m.key} ${m.value}`);
      const overlap = mt.filter((t) => q.has(t)).length;
      const keyHit = tokens(m.key).some((t) => q.has(t)) ? 1.5 : 0;
      const always = ALWAYS.test(m.key) ? 0.75 : 0;
      const ageDays = m.createdAt ? (now - new Date(m.createdAt).getTime()) / 86_400_000 : 30;
      const recency = Math.max(0, 0.3 - ageDays / 200);
      return { m, score: overlap / Math.sqrt(mt.length || 1) + keyHit + always + recency };
    })
    .filter((x) => x.score > 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((x) => x.m);
}
