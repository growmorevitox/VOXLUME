"use client";

import type { ChatEvent, ChatRequest } from "./protocol";

/** POST /api/chat and dispatch each NDJSON event as it arrives. */
export async function streamChat(
  body: Partial<ChatRequest> & Pick<ChatRequest, "messages">,
  onEvent: (e: ChatEvent) => void,
  signal?: AbortSignal,
) {
  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    onEvent({ type: "error", code: "network", message: "Network error — couldn't reach VOXLUME's server." });
    onEvent({ type: "done" });
    return;
  }
  if (!res.ok || !res.body) {
    const j = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
    onEvent({ type: "error", code: j?.error?.code ?? String(res.status), message: j?.error?.message ?? `Request failed (${res.status})` });
    onEvent({ type: "done" });
    return;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as ChatEvent);
    }
  }
}
