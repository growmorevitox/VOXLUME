import "server-only";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { get, put } from "@vercel/blob";
import { open, seal } from "@/lib/crypto/secret-box";

/**
 * Keys the owner can manage from Settings → API keys.
 *
 * Stored AES-256-GCM encrypted (key derived from AUTH_SECRET) in a PRIVATE Vercel
 * Blob store (BLOB_READ_WRITE_TOKEN), or in .voxlume/secrets.enc during local
 * development. Values set as real environment variables (Vercel → Settings →
 * Environment Variables / .env.local) always win and are read-only in the UI.
 * Auth secrets (AUTH_SECRET, ADMIN_*) are deliberately NOT editable here.
 */
export interface KeySpec {
  key: string;
  service: "gemini" | "elevenlabs" | "google" | "supabase" | "recall" | "calls" | "market";
  label: string;
  secret: boolean;
  options?: string[];
  placeholder?: string;
}

export const KEY_SPECS: KeySpec[] = [
  { key: "GEMINI_API_KEY", service: "gemini", label: "API key", secret: true, placeholder: "AIza…" },
  { key: "GEMINI_MODEL", service: "gemini", label: "Model (optional)", secret: false, placeholder: "gemini-3.8-flash" },
  { key: "ELEVENLABS_API_KEY", service: "elevenlabs", label: "API key", secret: true },
  { key: "ELEVENLABS_VOICE_ID", service: "elevenlabs", label: "Voice ID", secret: false },
  { key: "ELEVENLABS_MODEL_ID", service: "elevenlabs", label: "TTS model (optional)", secret: false, placeholder: "eleven_flash_v2_5" },
  { key: "GOOGLE_CLIENT_ID", service: "google", label: "OAuth client ID", secret: false, placeholder: "….apps.googleusercontent.com" },
  { key: "GOOGLE_CLIENT_SECRET", service: "google", label: "OAuth client secret", secret: true },
  { key: "ALLOWED_EMAIL", service: "google", label: "Your Google email (only this account can sign in)", secret: false, placeholder: "you@gmail.com" },
  { key: "SUPABASE_URL", service: "supabase", label: "Project URL", secret: false, placeholder: "https://xxxx.supabase.co" },
  { key: "SUPABASE_SERVICE_ROLE_KEY", service: "supabase", label: "service_role key", secret: true },
  { key: "RECALL_API_KEY", service: "recall", label: "API key", secret: true },
  { key: "RECALL_REGION", service: "recall", label: "Region", secret: false, options: ["us-west-2", "us-east-1", "eu-central-1", "ap-northeast-1"] },
  { key: "RECALL_WEBHOOK_SECRET", service: "recall", label: "Webhook secret (whsec_…)", secret: true },
  { key: "CALLS_PROVIDER", service: "calls", label: "Provider", secret: false, options: ["vapi", "elevenlabs"] },
  { key: "VAPI_API_KEY", service: "calls", label: "Vapi private key", secret: true },
  { key: "VAPI_ASSISTANT_ID", service: "calls", label: "Vapi assistant ID", secret: false },
  { key: "VAPI_PHONE_NUMBER_ID", service: "calls", label: "Vapi phone number ID", secret: false },
  { key: "ELEVENLABS_AGENT_ID", service: "calls", label: "ElevenLabs agent ID", secret: false },
  { key: "ELEVENLABS_AGENT_PHONE_NUMBER_ID", service: "calls", label: "ElevenLabs agent phone ID", secret: false },
  { key: "CALLS_WEBHOOK_SECRET", service: "calls", label: "Webhook secret", secret: true },
  { key: "MARKET_PROVIDER", service: "market", label: "Provider", secret: false, options: ["alphavantage", "twelvedata"] },
  { key: "MARKET_API_KEY", service: "market", label: "API key", secret: true },
  { key: "MARKET_OUTPUTSIZE", service: "market", label: "History (Alpha Vantage)", secret: false, options: ["compact", "full"] },
];
const EDITABLE = new Set(KEY_SPECS.map((k) => k.key));
const PURPOSE = "runtime-config";
const BLOB_PATH = "voxlume/config.enc";
const FILE_PATH = join(process.cwd(), ".voxlume", "secrets.enc");
const TTL = 15_000;

/** Process-wide state (shared even if several route bundles load this module). */
interface CfgState {
  realEnv: Set<string>;
  applied: Map<string, string>;
  data: Record<string, string>;
  at: number;
  version: number;
  loading?: Promise<void>;
}
const g = globalThis as unknown as { __vxCfg?: CfgState };
const st: CfgState = (g.__vxCfg ??= {
  // Keys present as REAL env vars at boot — these always win and are never overwritten.
  realEnv: new Set(KEY_SPECS.map((k) => k.key).filter((k) => Boolean(process.env[k]?.trim()))),
  applied: new Map<string, string>(),
  data: {} as Record<string, string>,
  at: 0,
  version: 0,
});

export const storageBackend = () => (process.env.BLOB_READ_WRITE_TOKEN ? "blob" : process.env.VERCEL ? "none" : "file");

async function readStore(): Promise<Record<string, string>> {
  let sealed: string | null = null;
  if (storageBackend() === "blob") {
    const r = await get(BLOB_PATH, { access: "private", useCache: false }).catch(() => null);
    if (r?.stream) sealed = await new Response(r.stream).text();
  } else if (storageBackend() === "file" && existsSync(FILE_PATH)) {
    sealed = readFileSync(FILE_PATH, "utf8");
  }
  if (!sealed) return {};
  const plain = open(sealed.trim(), PURPOSE);
  if (!plain) throw new Error("Stored keys could not be decrypted (AUTH_SECRET changed?). Re-enter them in Settings.");
  return JSON.parse(plain) as Record<string, string>;
}

async function writeStore(data: Record<string, string>) {
  const sealed = seal(JSON.stringify(data), PURPOSE);
  if (storageBackend() === "blob") {
    await put(BLOB_PATH, sealed, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "text/plain" });
  } else if (storageBackend() === "file") {
    mkdirSync(join(process.cwd(), ".voxlume"), { recursive: true });
    writeFileSync(FILE_PATH, sealed, { mode: 0o600 });
  } else {
    throw new Error("No secure storage connected. Connect a Vercel Blob store to this project (Storage → Blob), then redeploy.");
  }
}

/** Mirror stored keys into process.env (never touching real env vars). */
function apply(data: Record<string, string>) {
  for (const [k, prev] of st.applied) {
    if (!(k in data) && process.env[k] === prev) delete process.env[k];
  }
  st.applied.clear();
  for (const [k, v] of Object.entries(data)) {
    if (!EDITABLE.has(k) || st.realEnv.has(k) || !v) continue;
    process.env[k] = v;
    st.applied.set(k, v);
  }
  st.data = data;
  st.version++;
}

/** Load keys saved in Settings (cached ~15s). Call at the top of every server entry point. */
export async function loadRuntimeConfig(force = false) {
  if (!force && Date.now() - st.at < TTL) return;
  if (!process.env.AUTH_SECRET?.trim()) return; // can't decrypt without it
  st.loading ??= readStore()
    .then((d) => {
      apply(d);
      st.at = Date.now();
    })
    .catch((e) => {
      st.at = Date.now(); // don't hammer storage on errors
      console.warn("[voxlume] runtime config load failed:", (e as Error).message);
    })
    .finally(() => {
      st.loading = undefined;
    });
  await st.loading;
}

export const configVersion = () => st.version;

/** Save / clear keys from Settings. `null` or "" removes a key. */
export async function saveRuntimeConfig(patch: Record<string, string | null>) {
  await loadRuntimeConfig(true);
  const next = { ...st.data };
  for (const [k, v] of Object.entries(patch)) {
    if (!EDITABLE.has(k)) throw new Error(`${k} can't be edited here.`);
    if (st.realEnv.has(k)) throw new Error(`${k} is set in the hosting environment and can't be changed here.`);
    const val = (v ?? "").trim();
    if (val.length > 2000) throw new Error(`${k} is too long.`);
    if (val) next[k] = val;
    else delete next[k];
  }
  await writeStore(next);
  apply(next);
  st.at = Date.now();
}

const mask = (v: string, secret: boolean) => (!secret ? v : v.length <= 8 ? "••••" : `${v.slice(0, 3)}••••${v.slice(-4)}`);

/** What the Settings UI may see: never full secret values. */
export function describeKeys() {
  return KEY_SPECS.map((s) => {
    const v = process.env[s.key]?.trim() ?? "";
    const source = st.realEnv.has(s.key) ? "env" : st.applied.has(s.key) ? "app" : "none";
    return { ...s, source, preview: v ? mask(v, s.secret) : "" };
  });
}
