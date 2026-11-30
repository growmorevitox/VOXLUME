"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "./api-client";

/** Shared 60s client cache so several widgets can ask for the same endpoint. */
const cache = new Map<string, { at: number; p: Promise<unknown> }>();
const TTL = 60_000;

async function load<T>(url: string, force = false): Promise<T> {
  const hit = cache.get(url);
  if (!force && hit && Date.now() - hit.at < TTL) return hit.p as Promise<T>;
  const p = fetch(url, { cache: "no-store" }).then(async (r) => {
    const j = (await r.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
    if (!r.ok) throw new ApiError(j?.error?.code ?? String(r.status), j?.error?.message ?? `Request failed (${r.status})`, r.status);
    return j as T;
  });
  cache.set(url, { at: Date.now(), p });
  p.catch(() => cache.delete(url));
  return p;
}

export function invalidateApi(prefix: string) {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
}

export function useApi<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch lifecycle
    setLoading(true);
    load<T>(url, nonce > 0)
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e: unknown) => alive && setError(e instanceof ApiError ? e : new ApiError("network", "Couldn't reach VOXLUME's server.", 0)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [url, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, reload };
}
