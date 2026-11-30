"use client";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Friendly copy for the common failure classes. */
export function describeError(e: unknown): { title: string; body: string } {
  if (e instanceof ApiError) {
    const titles: Record<string, string> = {
      rate_limited: "Slow down a little",
      paused: "VOXLUME is paused",
      unauthorized: "Not signed in",
      forbidden: "Not allowed",
      auth: "Invalid API key",
      scope: "Missing permission",
      rate: "Rate limit reached",
      network: "Network problem",
    };
    return { title: titles[e.code] ?? "Something went wrong", body: e.message };
  }
  return { title: "Network problem", body: "Couldn't reach VOXLUME's server." };
}

export async function apiPost<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("network", "Couldn't reach VOXLUME's server.", 0);
  }
  const j = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok) throw new ApiError(j?.error?.code ?? String(res.status), j?.error?.message ?? `Request failed (${res.status})`, res.status);
  return j as T;
}

export async function apiGet<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new ApiError(String(res.status), `Request failed (${res.status})`, res.status);
  return (await res.json()) as T;
}

export async function apiPut<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ApiError("network", "Couldn't reach VOXLUME's server.", 0);
  }
  const j = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok) throw new ApiError(j?.error?.code ?? String(res.status), j?.error?.message ?? `Request failed (${res.status})`, res.status);
  return j as T;
}
