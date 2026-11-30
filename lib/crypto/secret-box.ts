import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * AES-256-GCM encryption for Google refresh tokens. The key is derived from
 * AUTH_SECRET with HKDF, so rotating AUTH_SECRET invalidates stored tokens
 * (the owner simply signs in again).
 * Format: v1.<iv b64url>.<tag b64url>.<ciphertext b64url>
 */
function key() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET must be set (32+ random chars) to encrypt tokens.");
  return Buffer.from(hkdfSync("sha256", secret, "voxlume/v1", "google-refresh-token", 32));
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function open(sealed: string): string | null {
  try {
    const [v, iv, tag, ct] = sealed.split(".");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null; // tampered, wrong key or corrupted
  }
}

/** For logs: never print tokens. */
export const maskToken = (t?: string | null) => (t ? `${t.slice(0, 4)}…${t.slice(-2)} (${t.length} chars)` : "none");
