"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bot,
  Briefcase,
  Clock,
  Heart,
  PhoneCall,
  PhoneForwarded,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  Loader2,
  Save,
  ShieldAlert,
  ShieldBan,
} from "lucide-react";
import { DemoBadge, GlassPanel, LiveBadge } from "@/components/voxlume";
import { Switch } from "@/components/ui/switch";
import { relTime, useNow } from "@/lib/hooks";
import { apiPut } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";
import { useModes, useVoxlume } from "@/lib/store/voxlume-store";
import { formatDuration, istTime12 } from "@/lib/time";
import type { CallIntent, CallRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fieldHud, HudButton, SegTabs } from "../shared";

const INTENT_STYLE: Record<CallIntent, { cls: string; icon: React.ElementType }> = {
  "Brand Deal": { cls: "border-u-orange/40 bg-u-orange/10 text-u-peach", icon: Briefcase },
  Personal: { cls: "border-u-cyan/40 bg-u-cyan/10 text-u-cyan", icon: Heart },
  Spam: { cls: "border-white/15 bg-white/5 text-u-muted", icon: ShieldBan },
};

function IntentChip({ intent }: { intent: CallIntent }) {
  const { cls, icon: Icon } = INTENT_STYLE[intent];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px]", cls)}>
      <Icon className="size-3" />
      {intent}
    </span>
  );
}

export function Waveform({ active, bars = 40 }: { active: boolean; bars?: number }) {
  return (
    <div className="flex h-14 items-center justify-center gap-[3px]" aria-hidden>
      {Array.from({ length: bars }).map((_, i) => (
        <span
          key={i}
          className={cn("wave-bar w-[3px] rounded-full", active ? "bg-gradient-to-t from-u-orange to-u-cyan" : "bg-white/15")}
          style={{
            height: `${30 + ((i * 37) % 70)}%`,
            animationDelay: `${((i * 53) % 100) / 100}s`,
            animationDuration: `${0.7 + ((i * 17) % 50) / 100}s`,
            animationPlayState: active ? "running" : "paused",
          }}
        />
      ))}
    </div>
  );
}

type LiveStage = "idle" | "ringing" | "ai" | "collecting" | "ended";
const STAGES: Record<LiveStage, string> = {
  idle: "No active call",
  ringing: "Incoming call…",
  ai: "AI receptionist answered",
  collecting: "Collecting details",
  ended: "Call ended · summary saved",
};

interface LiveCallData {
  callId: string;
  status: "ringing" | "in-progress" | "ended";
  number?: string;
  startedAt: string;
  lines: { role: "ai" | "caller"; text: string }[];
}

/** Real provider: poll /api/calls/live every 2s while the tab is visible. */
function LiveCallLive() {
  const [live, setLive] = useState<LiveCallData | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/calls/live", { cache: "no-store" });
        if (r.ok && alive) setLive(((await r.json()) as { live: LiveCallData | null }).live);
      } catch {}
      if (alive) setNow(Date.now());
    };
    void tick();
    const t = setInterval(tick, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  const active = live?.status === "in-progress" || live?.status === "ringing";
  const secs = live ? Math.max(0, Math.round((now - Date.parse(live.startedAt)) / 1000)) : 0;
  return (
    <GlassPanel title="Live call" icon={<PhoneIncoming />} index={1} action={<LiveBadge />}>
      <div className="rounded-2xl border border-hud-line bg-black/20 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-grotesk text-sm font-bold text-white">{live?.number ?? "Standing by"}</p>
            <p className={cn("font-mono text-[11px]", active ? "text-u-cyan" : "text-u-muted")}>
              {!live ? "No active call" : live.status === "ringing" ? "Incoming call…" : live.status === "in-progress" ? "AI receptionist on the call" : "Call ended · summary in the log"}
            </p>
          </div>
          <span className="font-mono text-lg text-white tabular-nums">{active ? formatDuration(secs) : "0:00"}</span>
        </div>
        <Waveform active={active} />
        {live && live.lines.length > 0 && (
          <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
            {live.lines.slice(-8).map((l, i) => (
              <p key={i} className="text-white/80">
                <span className={cn("font-mono", l.role === "ai" ? "text-u-orange" : "text-u-cyan")}>{l.role === "ai" ? "AI:" : "Caller:"}</span> {l.text}
              </p>
            ))}
          </div>
        )}
      </div>
      <p className="mt-2 font-mono text-[10px] text-u-muted">Updated live from your call provider&apos;s webhooks.</p>
    </GlassPanel>
  );
}

function LiveCall() {
  return useModes().calls === "live" ? <LiveCallLive /> : <LiveCallDemo />;
}

function LiveCallDemo() {
  const [stage, setStage] = useState<LiveStage>("idle");
  const [secs, setSecs] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const active = stage === "ai" || stage === "collecting";
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const simulate = () => {
    timers.current.forEach(clearTimeout);
    setSecs(0);
    setStage("ringing");
    timers.current = [
      setTimeout(() => setStage("ai"), 1800),
      setTimeout(() => setStage("collecting"), 5000),
      setTimeout(() => setStage("ended"), 11000),
    ];
  };
  return (
    <GlassPanel title="Live call" icon={<PhoneIncoming />} index={1} action={<DemoBadge />}>
      <div className="rounded-2xl border border-hud-line bg-black/20 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-grotesk text-sm font-bold text-white">{stage === "idle" ? "Standing by" : "+91 98XXX 41220"}</p>
            <p className={cn("font-mono text-[11px]", active ? "text-u-cyan" : "text-u-muted")}>{STAGES[stage]}</p>
          </div>
          <span className="font-mono text-lg text-white tabular-nums">{formatDuration(secs)}</span>
        </div>
        <Waveform active={active || stage === "ringing"} />
        <AnimatePresence>
          {(stage === "ai" || stage === "collecting" || stage === "ended") && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="space-y-1.5 text-xs">
              <p className="text-white/80">
                <span className="font-mono text-u-orange">AI:</span> “Hi! You&apos;ve reached VOXLUME, an AI assistant for Beyond The
                Unknown. How can I help?”
              </p>
              {stage !== "ai" && (
                <p className="text-white/80">
                  <span className="font-mono text-u-cyan">Caller:</span> “Hi, calling from NovaGear about a sponsorship…”
                </p>
              )}
              {stage === "ended" && (
                <p className="mt-2 rounded-lg border border-u-success/30 bg-u-success/10 p-2 text-u-success">
                  Intent: Brand Deal · Name, company, budget and callback number collected.
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="mt-3 flex gap-2">
        <HudButton variant="gradient" onClick={simulate} disabled={stage !== "idle" && stage !== "ended"}>
          <PhoneIncoming /> Simulate incoming call
        </HudButton>
        {stage !== "idle" && stage !== "ended" && (
          <HudButton variant="danger" onClick={() => setStage("ended")}>
            <PhoneOff /> End
          </HudButton>
        )}
      </div>
      <p className="mt-2 font-mono text-[10px] text-u-muted">DEMO simulation — connect Vapi or ElevenLabs Agents for real calls.</p>
    </GlassPanel>
  );
}

const INFO_FIELDS = ["Name", "Company", "Purpose of call", "Budget", "Callback number", "Email"] as const;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const AI_DISCLOSURE = /\b(AI|artificial intelligence)\b/i;

interface ReceptionistCfg {
  greeting: string;
  from: string;
  to: string;
  days: string[];
  collect: string[];
  forward: boolean;
  forwardTo: string;
  forwardRule: "brand" | "all" | "personal";
}

function Receptionist() {
  const { toast, reportError } = useVoxlume();
  const modes = useModes();
  const { data } = useApi<{ cfg: ReceptionistCfg }>("/api/calls/receptionist");
  const [cfg, setCfg] = useState<ReceptionistCfg | null>(null);
  const [saving, setSaving] = useState(false);
  const current = cfg ?? data?.cfg ?? null;
  if (!current)
    return (
      <GlassPanel title="AI receptionist" icon={<Bot />} index={2}>
        <div className="h-48 animate-pulse rounded-2xl bg-white/5" />
      </GlassPanel>
    );
  const set = (p: Partial<ReceptionistCfg>) => setCfg({ ...current, ...p });
  const disclosed = AI_DISCLOSURE.test(current.greeting);
  const toggle = (k: "days" | "collect", v: string) => set({ [k]: current[k].includes(v) ? current[k].filter((x) => x !== v) : [...current[k], v] });
  const save = async () => {
    setSaving(true);
    try {
      const r = await apiPut<{ cfg: ReceptionistCfg; synced: boolean; demo: boolean }>("/api/calls/receptionist", current);
      setCfg(r.cfg);
      if (!disclosed) toast({ tone: "warning", title: "AI disclosure added", body: "The receptionist must always identify itself as an AI." });
      toast({
        tone: "success",
        title: "Receptionist saved",
        body: r.synced ? "Greeting and instructions synced to your call provider." : "Saved. Connect Vapi or ElevenLabs Agents to sync it to real calls.",
      });
    } catch (e) {
      reportError(e);
    }
    setSaving(false);
  };
  return (
    <GlassPanel title="AI receptionist" icon={<Bot />} index={2} action={modes.calls === "live" ? <LiveBadge /> : <DemoBadge />}>
      <label className="mb-1 block font-mono text-[10px] tracking-wider text-u-muted uppercase">Greeting</label>
      <textarea className={cn(fieldHud, "min-h-20")} value={current.greeting} onChange={(e) => set({ greeting: e.target.value })} aria-label="Greeting" />
      <p className={cn("mt-1 flex items-center gap-1 font-mono text-[10px]", disclosed ? "text-u-success" : "text-u-peach")}>
        <ShieldAlert className="size-3" /> {disclosed ? "Identifies itself as an AI ✓" : "Must mention it's an AI — will be added on save"}
      </p>

      <label className="mt-4 mb-1 block font-mono text-[10px] tracking-wider text-u-muted uppercase">Business hours (IST)</label>
      <div className="flex items-center gap-2">
        <input type="time" className={fieldHud} value={current.from} onChange={(e) => set({ from: e.target.value })} aria-label="From" />
        <span className="text-u-muted">→</span>
        <input type="time" className={fieldHud} value={current.to} onChange={(e) => set({ to: e.target.value })} aria-label="To" />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {DAYS.map((d) => (
          <button
            key={d}
            onClick={() => toggle("days", d)}
            aria-pressed={current.days.includes(d)}
            className={cn("rounded-full border px-2.5 py-1 font-mono text-[11px]", current.days.includes(d) ? "border-u-cyan/50 bg-u-cyan/15 text-u-cyan" : "border-hud-line text-u-muted")}
          >
            {d}
          </button>
        ))}
      </div>

      <label className="mt-4 mb-1 block font-mono text-[10px] tracking-wider text-u-muted uppercase">Information to collect</label>
      <div className="flex flex-wrap gap-1.5">
        {INFO_FIELDS.map((f) => (
          <button
            key={f}
            onClick={() => toggle("collect", f)}
            aria-pressed={current.collect.includes(f)}
            className={cn("rounded-full border px-2.5 py-1 font-grotesk text-xs", current.collect.includes(f) ? "border-u-orange/50 bg-u-orange/15 text-u-peach" : "border-hud-line text-u-muted")}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-hud-line bg-white/[0.03] p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-grotesk text-sm text-white">
            <PhoneForwarded className="size-4 text-u-cyan" /> Call forwarding
          </span>
          <Switch checked={current.forward} onCheckedChange={(v) => set({ forward: v })} aria-label="Call forwarding" />
        </div>
        {current.forward && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <input className={fieldHud} value={current.forwardTo} placeholder="+91XXXXXXXXXX" onChange={(e) => set({ forwardTo: e.target.value })} aria-label="Forward to number" />
            <select className={fieldHud} value={current.forwardRule} onChange={(e) => set({ forwardRule: e.target.value as ReceptionistCfg["forwardRule"] })} aria-label="Forwarding rule">
              <option value="brand">Brand deals, in hours</option>
              <option value="personal">Personal only</option>
              <option value="all">All non-spam, in hours</option>
            </select>
          </div>
        )}
      </div>
      <HudButton variant="gradient" className="mt-4" onClick={() => void save()} disabled={saving}>
        {saving ? <Loader2 className="animate-spin" /> : <Save />} Save receptionist
      </HudButton>
    </GlassPanel>
  );
}

export function CallsView() {
  const now = useNow();
  const { requestAction, toast, settings } = useVoxlume();
  const log = useApi<{ demo: boolean; calls: CallRecord[] }>("/api/calls");
  const calls = log.data?.calls ?? [];
  const [filter, setFilter] = useState<"all" | CallIntent>("all");
  const shown = calls.filter((c) => filter === "all" || c.intent === filter);

  const callBack = async (c: CallRecord) => {
    if (settings.paused) return toast({ tone: "warning", title: "VOXLUME is paused" });
    const o = await requestAction("start_call", { to: c.number, caller: c.caller });
    if (o?.status === "pending_approval") toast({ title: "Call needs approval", body: "Starting calls always requires your OK (bell)." });
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <GlassPanel
        title="Call log"
        icon={<PhoneCall />}
        action={log.data && !log.data.demo ? <LiveBadge /> : <DemoBadge />}
      >
        {log.error && <p role="alert" className="mb-3 rounded-xl border border-u-danger/40 bg-u-danger/10 p-3 text-sm text-red-200">{log.error.message}</p>}
        {!log.loading && !log.error && calls.length === 0 && <p className="mb-3 text-sm text-u-muted">No calls yet — they appear here after your receptionist answers one.</p>}
        <SegTabs
          id="call-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `All (${calls.length})` },
            { value: "Brand Deal", label: "Brand Deal" },
            { value: "Personal", label: "Personal" },
            { value: "Spam", label: "Spam" },
          ]}
        />
        <ul className="mt-4 space-y-2.5">
          <AnimatePresence mode="popLayout">
            {shown.map((c) => (
              <motion.li
                key={c.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                className="rounded-2xl border border-hud-line bg-white/[0.03] p-4"
              >
                <div className="flex flex-wrap items-start gap-3">
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-full",
                      c.missed ? "bg-u-danger/15 text-red-300" : "bg-u-cyan/10 text-u-cyan",
                    )}
                  >
                    {c.missed ? <PhoneMissed className="size-4" /> : <PhoneIncoming className="size-4" />}
                  </span>
                  <div className="min-w-[200px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-grotesk text-sm font-bold text-white">{c.caller}</p>
                      <IntentChip intent={c.intent} />
                    </div>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-[11px] text-u-muted">
                      <span>{c.number}</span>
                      <span>
                        {istTime12(c.startedAt)} {now && `· ${relTime(c.startedAt, now)}`}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="size-3" />
                        {c.missed ? "missed" : formatDuration(c.durationSec)}
                      </span>
                    </p>
                    <p className="mt-2 text-sm text-white/80">{c.summary}</p>
                  </div>
                  {c.intent !== "Spam" && (
                    <HudButton onClick={() => void callBack(c)} className="py-1.5 max-sm:ml-[52px]">
                      <PhoneCall /> Call back
                    </HudButton>
                  )}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </GlassPanel>
      <div className="space-y-5">
        <LiveCall />
        <Receptionist />
      </div>
    </div>
  );
}
