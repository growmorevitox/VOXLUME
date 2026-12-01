/** Normalised integration errors (401 / 403 / 429 / network) with user-facing hints. */
export class IntegrationError extends Error {
  constructor(
    public service: string,
    public status: number,
    public code: "auth" | "scope" | "rate" | "network" | "upstream" | "setup",
    message: string,
  ) {
    super(message);
  }
}

/** The integration has no keys yet — the UI shows a "connect it in Settings" card. */
export const notConnected = (service: string, message: string) => new IntegrationError(service, 409, "setup", message);

export function toIntegrationError(service: string, err: unknown): IntegrationError {
  if (err instanceof IntegrationError) return err;
  const e = err as {
    status?: number;
    code?: number | string;
    message?: string;
    response?: { status?: number; data?: { error?: { errors?: { reason?: string }[]; message?: string } } };
  };
  const status =
    typeof e?.status === "number" ? e.status : typeof e?.response?.status === "number" ? e.response.status : typeof e?.code === "number" ? e.code : Number(e?.code) || 0;
  const msg = String(e?.response?.data?.error?.message ?? e?.message ?? err);
  const reason = e?.response?.data?.error?.errors?.[0]?.reason ?? "";

  // Google-specific reasons (googleapis / gaxios)
  if (reason === "accessNotConfigured" || /has not been used in project|is disabled/i.test(msg))
    return new IntegrationError(service, 403, "scope", `${service}: this API is not enabled in your Google Cloud project (403 accessNotConfigured). Enable it in APIs & Services → Library.`);
  if (reason === "insufficientPermissions" || /insufficient (authentication )?scopes?/i.test(msg))
    return new IntegrationError(service, 403, "scope", `${service}: missing OAuth permission — sign out and sign in again to grant it.`);
  if (reason === "quotaExceeded" || reason === "rateLimitExceeded" || reason === "userRateLimitExceeded")
    return new IntegrationError(service, 429, "rate", `${service}: API quota exceeded — YouTube quota resets daily at midnight Pacific time.`);
  if (reason === "forbidden" && /comment/i.test(msg))
    return new IntegrationError(service, 403, "scope", `${service}: comments are disabled or you can't reply to this comment.`);
  if (status === 401 || /API key not valid|invalid api key|unauthenticated/i.test(msg))
    return new IntegrationError(
      service,
      401,
      "auth",
      /youtube|google|calendar/i.test(service)
        ? `${service}: Google rejected the session (expired or revoked access) — sign out and sign in again.`
        : `${service}: invalid API credentials — check the key in Settings → API keys.`,
    );
  if (status === 403)
    return new IntegrationError(service, 403, "scope", `${service}: access denied — the API may be disabled or a permission/scope is missing.`);
  if (status === 429 || /quota|rate limit|RESOURCE_EXHAUSTED/i.test(msg))
    return new IntegrationError(service, 429, "rate", `${service}: rate limit or quota exceeded — wait a moment and retry.`);
  if (!status || /fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|network/i.test(msg))
    return new IntegrationError(service, 0, "network", `${service}: network error — couldn't reach the service.`);
  return new IntegrationError(service, status, "upstream", `${service}: ${msg.slice(0, 200)}`);
}
