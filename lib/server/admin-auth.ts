import { createHmac, hkdfSync, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Admin (username + password) login — works even before Google is set up.
 * - ADMIN_USERNAME + ADMIN_PASSWORD_HASH live ONLY in environment variables.
 * - Hash format: scrypt$<salt base64url>$<hash base64url> (N=16384, r=8, p=1, 64 bytes).
 * - Session: httpOnly cookie "vx_admin" = base64url(payload).HMAC-SHA256, key derived from AUTH_SECRET.
 */
export const ADMIN_COOKIE = "vx_admin";
export const ADMIN_TTL_S = 7 * 24 * 3600;

const eq = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

export function adminConfigured() {
  return Boolean(process.env.ADMIN_USERNAME?.trim() && process.env.ADMIN_PASSWORD_HASH?.trim() && process.env.AUTH_SECRET?.trim());
}

export function hashPassword(password: string, salt: Buffer) {
  return `scrypt$${salt.toString("base64url")}$${scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("base64url")}`;
}

export function checkCredentials(username: string, password: string): boolean {
  if (!adminConfigured()) return false;
  const [algo, salt, hash] = process.env.ADMIN_PASSWORD_HASH!.trim().split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const userOk = eq(Buffer.from(username.trim().toLowerCase()), Buffer.from(process.env.ADMIN_USERNAME!.trim().toLowerCase()));
  // Always run scrypt so timing doesn't reveal whether the username was right.
  const derived = scryptSync(password, Buffer.from(salt, "base64url"), 64, { N: 16384, r: 8, p: 1 });
  return eq(derived, Buffer.from(hash, "base64url")) && userOk;
}

function key() {
  return Buffer.from(hkdfSync("sha256", process.env.AUTH_SECRET!.trim(), "voxlume/v1", "admin-session", 32));
}

export function createAdminToken(now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ sub: "admin", exp: Math.floor(now / 1000) + ADMIN_TTL_S })).toString("base64url");
  return `${payload}.${createHmac("sha256", key()).update(payload).digest("base64url")}`;
}

export function verifyAdminToken(token: string | undefined | null): boolean {
  if (!token || !process.env.AUTH_SECRET?.trim()) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = createHmac("sha256", key()).update(payload).digest("base64url");
  if (!eq(Buffer.from(sig), Buffer.from(expected))) return false;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString()) as { sub?: string; exp?: number };
    return p.sub === "admin" && typeof p.exp === "number" && p.exp > Date.now() / 1000;
  } catch {
    return false;
  }
}
