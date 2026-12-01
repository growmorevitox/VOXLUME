import "server-only";
import { toIntegrationError } from "@/lib/integrations/errors";
import { jsonError } from "./http";

/** Turn any adapter error into a typed JSON error (401/403/429/network …). */
export function integrationErrorResponse(service: string, e: unknown) {
  const err = toIntegrationError(service, e);
  const status = err.status >= 400 ? err.status : err.code === "network" ? 502 : 500;
  const code =
    err.code === "setup" ? "not_connected" : err.code === "auth" ? "unauthorized" : err.code === "rate" ? "rate_limited" : err.code === "scope" ? "forbidden" : err.code;
  return jsonError(code as "upstream", err.message, status, { service, kind: err.code });
}
