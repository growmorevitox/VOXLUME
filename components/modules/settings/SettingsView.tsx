"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Activity,
  Brain,
  Calendar,
  Cpu,
  Database,
  KeyRound,
  LineChart,
  LogIn,
  Loader2,
  Mic2,
  PauseOctagon,
  Phone,
  PlayCircle,
  ScrollText,
  Video,
  Volume2,
} from "lucide-react";
import { GlassPanel, ModeBadge, StepChip } from "@/components/voxlume";
import { apiGet } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import { KeyEditor, type KeysResponse } from "./KeyEditor";
import type { HealthResult } from "@/lib/server/health-types";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useModes, useOwner, useVoxlume, type Modes } from "@/lib/store/voxlume-store";
import { connectGoogle, grantUploadScope, signOutAction } from "@/app/actions/auth";
import { UPLOAD_SCOPE } from "@/lib/google/scopes";
import { istDate, istTime } from "@/lib/time";
import { useVoice } from "@/lib/voice/voice-context";
import { cn } from "@/lib/utils";
import { HudButton } from "../shared";

const SERVICES: { id: keyof Modes; name: string; desc: string; icon: React.ElementType; help: string }[] = [
  { id: "gemini", name: "Gemini", desc: "AI brain · function calling", icon: Brain, help: "aistudio.google.com → Get API key" },
  { id: "elevenlabs", name: "ElevenLabs", desc: "Voice output & STT fallback", icon: Volume2, help: "elevenlabs.io → Profile → API keys; Voice ID from Voices" },
  { id: "google", name: "Google", desc: "YouTube · Calendar (OAuth)", icon: Calendar, help: "console.cloud.google.com → Credentials → OAuth client (Web)" },
  { id: "supabase", name: "Supabase", desc: "Database · persistent storage", icon: Database, help: "supabase.com → Project settings → API" },
  { id: "recall", name: "Recall.ai", desc: "Meeting note-taker bot", icon: Video, help: "recall.ai dashboard → API keys" },
  { id: "calls", name: "Calls", desc: "Vapi or ElevenLabs Agents + Twilio", icon: Phone, help: "dashboard.vapi.ai → API keys · Assistants · Phone numbers" },
  { id: "market", name: "Market Data", desc: "Quotes · OHLCV · news", icon: LineChart, help: "alphavantage.co or twelvedata.com → free API key" },
];

function ErrorBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-u-danger/50 bg-u-danger/15 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.16em] text-red-300">
      <span className="size-1.5 rounded-full bg-current" />
      ERROR
    </span>
  );
}

function Toggle({ label, desc, checked, onChange, danger }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void; danger?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-4 rounded-2xl border p-3.5", danger && checked ? "border-u-danger/50 bg-u-danger/10" : "border-hud-line bg-white/[0.03]")}>
      <div>
        <p className="font-grotesk text-sm font-bold text-white">{label}</p>
        <p className="text-xs text-u-muted">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

export function SettingsView() {
  const modes = useModes();
  const router = useRouter();
  const keysApi = useApi<KeysResponse>("/api/settings/keys");
  const [keysOverride, setKeysOverride] = useState<KeysResponse | null>(null);
  const keyData = keysOverride ?? keysApi.data;
  const voiceIdMasked = keyData?.keys.find((k) => k.key === "ELEVENLABS_VOICE_ID")?.preview || null;
  const [origin] = useState(() => (typeof window === "undefined" ? "" : window.location.origin));
  const { settings, updateSettings, actionLog, toast, setOrb } = useVoxlume();
  const voice = useVoice();
  const owner = useOwner();
  const uploadGranted = Boolean(owner?.scopes.includes(UPLOAD_SCOPE));
  const setAllowUploads = (v: boolean) => {
    updateSettings({ allowUploads: v });
    if (v && modes.google === "live" && !uploadGranted) {
      toast({ title: "Opening Google consent…", body: "Approve the YouTube upload permission." });
      void grantUploadScope();
    }
  };
  const [testing, setTesting] = useState<Set<string>>(new Set());
  const [health, setHealth] = useState<Partial<Record<keyof Modes, HealthResult>>>({});

  const test = async (id: keyof Modes | "all", name: string) => {
    setTesting((t) => new Set(t).add(id));
    try {
      const r = await apiGet<HealthResult | { results: HealthResult[] }>(`/api/health/${id}`);
      const list = "results" in r ? r.results : [r];
      setHealth((h) => ({ ...h, ...Object.fromEntries(list.map((x) => [x.service, x])) }));
      const errors = list.filter((x) => x.status === "error");
      if (id === "all")
        toast(errors.length ? { tone: "error", title: `${errors.length} integration error(s)`, body: errors.map((e) => e.service).join(", ") } : { tone: "success", title: "All integrations checked", body: "No errors found." });
      else {
        const x = list[0];
        toast({
          tone: x.status === "error" ? "error" : x.status === "live" ? "success" : "info",
          title: `${name}: ${x.status.toUpperCase()}`,
          body: x.message,
        });
      }
    } catch (e) {
      toast({ tone: "error", title: `${name}: test failed`, body: (e as Error).message });
    }
    setTesting((t) => {
      const n = new Set(t);
      n.delete(id);
      return n;
    });
  };
  const errors = Object.values(health).filter((h) => h?.status === "error") as HealthResult[];
  const onKeysSaved = async (id: keyof Modes, name: string, r: KeysResponse) => {
    setKeysOverride(r);
    router.refresh(); // re-read which integrations are connected
    toast({ tone: "success", title: `${name} keys saved`, body: "Encrypted on the server. Testing the connection…" });
    await test(id, name);
  };

  return (
    <div className="space-y-5">
      {/* Pause */}
      <GlassPanel className={cn(settings.paused && "border-u-danger/60")}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <PauseOctagon className={cn("size-8", settings.paused ? "text-red-400" : "text-u-muted")} />
            <div>
              <p className="font-display text-lg text-white">Pause VOXLUME</p>
              <p className="text-xs text-u-muted">Blocks all tool execution and external actions until resumed.</p>
            </div>
          </div>
          <HudButton
            variant={settings.paused ? "gradient" : "danger"}
            onClick={() => {
              updateSettings({ paused: !settings.paused });
              setOrb("idle");
              toast({ tone: settings.paused ? "success" : "warning", title: settings.paused ? "VOXLUME resumed" : "VOXLUME paused", body: settings.paused ? undefined : "No tools or external actions will run." });
            }}
          >
            {settings.paused ? "Resume VOXLUME" : "Pause VOXLUME"}
          </HudButton>
        </div>
      </GlassPanel>

      {owner && (
        <GlassPanel title="Account & Google" icon={<Calendar />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-grotesk text-sm font-bold text-white">{owner.admin ? "Admin (username + password)" : owner.name}</p>
              <p className="font-mono text-xs text-u-muted">
                {owner.google ? `Google: ${owner.email}` : modes.google === "live" ? "Google not connected yet" : "Google keys not added yet (see the Google card below)"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {modes.google === "live" && !owner.google && (
                <form action={connectGoogle}>
                  <HudButton variant="gradient">
                    <LogIn /> Connect Google
                  </HudButton>
                </form>
              )}
              <form action={signOutAction}>
                <HudButton>Sign out</HudButton>
              </form>
            </div>
          </div>
          {owner.google && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {owner.scopes
                .filter((s) => s.startsWith("https://"))
                .map((s) => (
                  <span key={s} className="rounded-full border border-u-success/40 bg-u-success/10 px-2 py-0.5 font-mono text-[10px] text-u-success">
                    {s.replace("https://www.googleapis.com/auth/", "")}
                  </span>
                ))}
            </div>
          )}
          {modes.google === "live" && !owner.google && (
            <p className="mt-3 text-xs text-u-muted">
              Connect the Google account that owns your YouTube channel. The OAuth redirect URI must be{" "}
              <code className="text-u-cyan">{origin}/api/auth/callback/google</code>.
            </p>
          )}
        </GlassPanel>
      )}

      {/* integrations */}
      <section>
        <div className="mb-3 flex items-center justify-between px-1">
          <h2 id="keys" className="scroll-mt-20 font-mono text-[11px] tracking-[0.22em] text-u-muted uppercase">Integrations · API keys</h2>
          <HudButton className="py-1 text-xs" onClick={() => void test("all", "All")} disabled={testing.has("all")}>
            {testing.has("all") ? <Loader2 className="animate-spin" /> : <Activity />} Test all
          </HudButton>
        </div>
        {keyData?.storage === "none" && (
          <p role="alert" className="mb-3 rounded-2xl border border-u-orange/40 bg-u-orange/10 p-3 text-sm text-u-peach">
            Saving keys from this page needs a private Vercel Blob store connected to this project (it holds the encrypted keys). Until then, keys can only be set as
            Vercel environment variables.
          </p>
        )}
        <p className="mb-3 px-1 text-xs text-u-muted">
          Paste a key and press <b className="text-white">Save &amp; test</b>. Keys are encrypted (AES-256-GCM) on the server and never shown again — only a masked preview.
          Keys marked <span className="text-u-cyan">ENV</span> come from Vercel and are changed there.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {SERVICES.map((s, i) => (
            <GlassPanel key={s.id} index={i} className="flex flex-col">
              <div className="flex items-start justify-between">
                <span className="grid size-9 place-items-center rounded-xl bg-white/5 text-u-cyan">
                  <s.icon className="size-4.5" />
                </span>
                {health[s.id]?.status === "error" ? <ErrorBadge /> : <ModeBadge mode={health[s.id]?.status === "off" ? "off" : health[s.id]?.status === "live" ? "live" : modes[s.id]} />}
              </div>
              <p className="mt-3 font-grotesk text-base font-bold text-white">{s.name}</p>
              <p className="text-xs text-u-muted">{s.desc}</p>
              <p className="mt-1 font-mono text-[10px] text-white/35">{s.help}</p>
              {keyData ? (
                <KeyEditor
                  keys={keyData.keys.filter((k) => k.service === s.id)}
                  storage={keyData.storage}
                  onSaved={(r) => onKeysSaved(s.id, s.name, r)}
                  onError={(e) => toast({ tone: "error", title: `${s.name}: couldn't save`, body: (e as Error).message })}
                />
              ) : (
                <div className="mt-3 h-20 animate-pulse rounded-xl bg-white/5" />
              )}
              {health[s.id] && (
                <div
                  className={cn(
                    "mt-3 rounded-xl border p-2.5 text-[11px] leading-snug",
                    health[s.id]!.status === "error" ? "border-u-danger/40 bg-u-danger/10 text-red-200" : "border-hud-line bg-white/[0.03] text-white/80",
                  )}
                >
                  <p>{health[s.id]!.message}</p>
                  {health[s.id]!.warnings.map((w) => (
                    <p key={w} className="mt-1 text-u-peach">
                      ⚠ {w}
                    </p>
                  ))}
                  {health[s.id]!.status !== "off" && <p className="mt-1 font-mono text-[10px] text-u-muted">{health[s.id]!.latencyMs} ms</p>}
                </div>
              )}
              <div className="mt-auto pt-4">
                <HudButton className="w-full py-1.5 text-xs" onClick={() => void test(s.id, s.name)} disabled={testing.has(s.id) || testing.has("all")}>
                  {testing.has(s.id) ? <Loader2 className="animate-spin" /> : <Activity />} Test connection
                </HudButton>
              </div>
            </GlassPanel>
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <GlassPanel title="Voice" icon={<Mic2 />}>
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl border border-hud-line bg-white/[0.03] p-3.5 font-mono text-xs">
              <span className="text-u-muted">ELEVENLABS_VOICE_ID</span>
              <span className="text-white">{voiceIdMasked ?? "not set · browser voice"}</span>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-hud-line bg-white/[0.03] p-3.5">
              <span className="font-mono text-xs text-u-muted">Voice input language</span>
              <select
                value={settings.voiceLang}
                onChange={(e) => updateSettings({ voiceLang: e.target.value as "en-IN" | "hi-IN" })}
                className="rounded-lg border border-hud-line bg-[#0b1120] px-2 py-1 font-mono text-xs text-white"
                aria-label="Voice input language"
              >
                <option value="en-IN">English (India) · Hinglish</option>
                <option value="hi-IN">हिन्दी (Hindi)</option>
              </select>
            </div>
            <div>
              <div className="mb-2 flex justify-between font-mono text-xs">
                <span className="text-u-muted">Speech speed</span>
                <span className="text-white">{settings.speechRate.toFixed(2)}×</span>
              </div>
              <Slider
                min={0.7}
                max={1.2}
                step={0.05}
                value={[settings.speechRate]}
                onValueChange={(v) => updateSettings({ speechRate: Array.isArray(v) ? v[0] : (v as number) })}
                aria-label="Speech speed"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <HudButton
                variant="gradient"
                onClick={() => {
                  voice.unlock();
                  if (voice.speaking) return voice.stopSpeaking();
                  voice.say("Namaste! Main VOXLUME hoon. Voice test successful — aapki awaaz ka assistant ready hai.");
                }}
              >
                <PlayCircle /> {voice.speaking ? "Stop" : "Test voice"}
              </HudButton>
              <span className="font-mono text-[10px] text-u-muted">
                {modes.elevenlabs === "live" ? "ElevenLabs · streamed MP3" : "Browser voice · add ElevenLabs keys for the real voice"}
              </span>
            </div>
          </div>
        </GlassPanel>

        <GlassPanel title="Behaviour" icon={<Cpu />} index={1}>
          <div className="space-y-2.5">
            <Toggle
              label="Allow Uploads"
              desc={
                modes.google === "live"
                  ? uploadGranted
                    ? "youtube.upload granted ✓ — each upload still needs your approval."
                    : "Turning this on asks Google for the youtube.upload permission."
                  : "Connect Google first. Each upload always needs your approval."
              }
              checked={settings.allowUploads}
              onChange={setAllowUploads}
            />
            <Toggle label="Auto-speak replies" desc="Read VOXLUME's answers aloud." checked={settings.autoSpeak} onChange={(v) => updateSettings({ autoSpeak: v })} />
            <Toggle label="Wake word — “Hey Voxlume”" desc="Listens only in this open tab, never in the background." checked={settings.wakeWord} onChange={(v) => updateSettings({ wakeWord: v })} />
            <Toggle label="Long-term memory" desc="Inject relevant memories into conversations." checked={settings.longTermMemory} onChange={(v) => updateSettings({ longTermMemory: v })} />
          </div>
        </GlassPanel>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <GlassPanel title="Action log" icon={<ScrollText />} className="min-w-0">
          {actionLog.length === 0 ? (
            <p className="text-sm text-u-muted">No actions yet. Approved or executed tools show up here.</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {actionLog.map((e) => (
                <motion.li key={e.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1 rounded-xl border border-hud-line bg-white/[0.03] p-2.5">
                  <StepChip name={e.tool} status={e.ok ? "done" : "error"} />
                  <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-u-muted">{JSON.stringify(e.input)}</code>
                  <span className="shrink-0 font-mono text-[10px] text-u-muted">
                    {istDate(e.createdAt)} {istTime(e.createdAt)}
                  </span>
                </motion.li>
              ))}
            </ul>
          )}
        </GlassPanel>
        <GlassPanel title="Security" icon={<KeyRound />} index={1}>
          <ul className="space-y-2 text-xs text-white/80">
            <li>• Secret keys stay on the server — the browser only sees “set / not set”.</li>
            <li>• Tokens are masked in logs; Google refresh tokens are AES-encrypted.</li>
            <li>• Sensitive actions (posting, uploading, inviting guests, calls, bots) need your approval.</li>
            <li>• Errors from integrations appear here with fixes (401 / 403 / 429).</li>
          </ul>
          {errors.length === 0 ? (
            <p className="mt-3 rounded-xl border border-hud-line bg-white/[0.03] p-2.5 font-mono text-[11px] text-u-success">
              {Object.keys(health).length ? "No integration errors in the last test." : "Run “Test all” to check every integration."}
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {errors.map((e) => (
                <li key={e.service} className="rounded-xl border border-u-danger/40 bg-u-danger/10 p-2.5 text-[11px] text-red-200">
                  <b className="font-mono uppercase">{e.service}</b> — {e.message}
                </li>
              ))}
            </ul>
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
