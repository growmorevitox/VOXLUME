"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Brain,
  Calendar,
  Cpu,
  Database,
  KeyRound,
  LineChart,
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
import type { HealthResult } from "@/lib/server/health-types";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useModes, useOwner, useVoxlume, type Modes } from "@/lib/store/voxlume-store";
import { grantUploadScope, signOutAction } from "@/app/actions/auth";
import { UPLOAD_SCOPE } from "@/lib/google/scopes";
import { istDate, istTime } from "@/lib/time";
import { useVoice } from "@/lib/voice/voice-context";
import { cn } from "@/lib/utils";
import { HudButton } from "../shared";

const SERVICES: { id: keyof Modes; name: string; desc: string; icon: React.ElementType; keys: string[] }[] = [
  { id: "gemini", name: "Gemini", desc: "AI brain · function calling", icon: Brain, keys: ["GEMINI_API_KEY", "GEMINI_MODEL"] },
  { id: "elevenlabs", name: "ElevenLabs", desc: "Voice output & STT fallback", icon: Volume2, keys: ["ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID", "ELEVENLABS_MODEL_ID"] },
  { id: "google", name: "Google", desc: "Sign-in · YouTube · Calendar", icon: Calendar, keys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "AUTH_SECRET", "ALLOWED_EMAIL"] },
  { id: "supabase", name: "Supabase", desc: "Database · persistent storage", icon: Database, keys: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] },
  { id: "recall", name: "Recall.ai", desc: "Meeting note-taker bot", icon: Video, keys: ["RECALL_API_KEY", "RECALL_REGION", "RECALL_WEBHOOK_SECRET"] },
  { id: "calls", name: "Calls", desc: "Vapi or ElevenLabs Agents + Twilio", icon: Phone, keys: ["CALLS_PROVIDER", "VAPI_API_KEY", "VAPI_ASSISTANT_ID", "VAPI_PHONE_NUMBER_ID", "CALLS_WEBHOOK_SECRET"] },
  { id: "market", name: "Market Data", desc: "Quotes · OHLCV · news", icon: LineChart, keys: ["MARKET_PROVIDER", "MARKET_API_KEY"] },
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

export function SettingsView({ env, voiceIdMasked }: { env: Record<string, boolean>; voiceIdMasked: string | null }) {
  const modes = useModes();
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
        <GlassPanel title="Google account" icon={<Calendar />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-grotesk text-sm font-bold text-white">{owner.name}</p>
              <p className="font-mono text-xs text-u-muted">{owner.email}</p>
            </div>
            <form action={signOutAction}>
              <HudButton>Sign out</HudButton>
            </form>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {owner.scopes
              .filter((s) => s.startsWith("https://"))
              .map((s) => (
                <span key={s} className="rounded-full border border-u-success/40 bg-u-success/10 px-2 py-0.5 font-mono text-[10px] text-u-success">
                  {s.replace("https://www.googleapis.com/auth/", "")}
                </span>
              ))}
          </div>
        </GlassPanel>
      )}

      {/* integrations */}
      <section>
        <div className="mb-3 flex items-center justify-between px-1">
          <h2 className="font-mono text-[11px] tracking-[0.22em] text-u-muted uppercase">Integrations</h2>
          <HudButton className="py-1 text-xs" onClick={() => void test("all", "All")} disabled={testing.has("all")}>
            {testing.has("all") ? <Loader2 className="animate-spin" /> : <Activity />} Test all
          </HudButton>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {SERVICES.map((s, i) => (
            <GlassPanel key={s.id} index={i} className="flex flex-col">
              <div className="flex items-start justify-between">
                <span className="grid size-9 place-items-center rounded-xl bg-white/5 text-u-cyan">
                  <s.icon className="size-4.5" />
                </span>
                {health[s.id]?.status === "error" ? <ErrorBadge /> : <ModeBadge mode={health[s.id]?.status === "demo" ? "demo" : health[s.id]?.status === "live" ? "live" : modes[s.id]} />}
              </div>
              <p className="mt-3 font-grotesk text-base font-bold text-white">{s.name}</p>
              <p className="text-xs text-u-muted">{s.desc}</p>
              <ul className="mt-3 space-y-1 font-mono text-[10px]">
                {s.keys.map((k) => (
                  <li key={k} className="flex items-center justify-between gap-2">
                    <span className="truncate text-u-muted">{k}</span>
                    <span className={env[k] ? "text-u-success" : "text-white/30"}>{env[k] ? "set ••••" : "—"}</span>
                  </li>
                ))}
              </ul>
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
                  {health[s.id]!.status !== "demo" && <p className="mt-1 font-mono text-[10px] text-u-muted">{health[s.id]!.latencyMs} ms</p>}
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
              <span className="text-white">{voiceIdMasked ?? "not set · browser demo voice"}</span>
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
                {modes.elevenlabs === "live" ? "ElevenLabs · streamed MP3" : "Browser voice (DEMO) · add ElevenLabs keys for the real voice"}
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
                  : "DEMO: uploads are simulated. Each upload still needs approval."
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
