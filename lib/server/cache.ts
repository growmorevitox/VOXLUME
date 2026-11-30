import "server-only";

/** Tiny per-process TTL cache (e.g. YouTube Analytics: 10 min to save quota). */
const store = new Map<string, { exp: number; value: Promise<unknown> }>();

export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.exp > now) return hit.value as Promise<T>;
  const value = fn().catch((e) => {
    store.delete(key); // never cache failures
    throw e;
  });
  store.set(key, { exp: now + ttlMs, value });
  if (store.size > 300) for (const [k, v] of store) if (v.exp <= now) store.delete(k);
  return value;
}

export function invalidate(prefix: string) {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}
