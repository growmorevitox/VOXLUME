"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Ear, Mic, MicOff, SendHorizontal, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { ApprovalCard, Caption, GlassPanel, StepChip, VoxlumeCore } from "@/components/voxlume";
import type { StepStatus } from "@/components/voxlume";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ApiError, describeError } from "@/lib/api-client";
import { streamChat } from "@/lib/chat/client";
import type { ChatEvent, ChatRequest } from "@/lib/chat/protocol";
import { useModes, useVoxlume } from "@/lib/store/voxlume-store";
import { useVoice } from "@/lib/voice/voice-context";
import { istTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { TodayCards } from "./TodayCards";

interface Msg {
  id: string;
  role: "user" | "voxlume";
  text: string;
  at: string;
  steps?: { id: string; name: string; status: StepStatus }[];
  typing?: boolean;
  approvalIds?: string[];
  suggests?: { key: string; value: string }[];
  error?: string;
  hidden?: boolean; // synthetic turns (approval follow-ups) aren't shown as user bubbles
}

const QUICK_ACTIONS = ["Aaj ka briefing", "Channel analytics", "Next meeting", "Watchlist update", "Video idea do"] as const;
const STATE_LABEL = { idle: "STANDBY", listening: "LISTENING", thinking: "PROCESSING", speaking: "SPEAKING" } as const;
const lastSentence = (t: string) => {
  const parts = t.replace(/\s*\(Demo data\)\s*$/, "").trim().split(/(?<=[.!?।])\s+/);
  const last = parts.at(-1) ?? t;
  return last.length < 24 && parts.length > 1 ? `${parts.at(-2)} ${last}` : last;
};

function SuggestChip({ s }: { s: { key: string; value: string } }) {
  const { suggestions, acceptSuggestion, dismissSuggestion } = useVoxlume();
  const match = suggestions.find((x) => x.key === s.key && x.value === s.value);
  if (!match)
    return <p className="mt-1.5 font-mono text-[10px] text-u-muted">Memory suggestion handled ✓</p>;
  return (
    <div className="mt-2 max-w-[92%] rounded-2xl border border-u-orange/40 bg-u-orange/[0.07] p-3">
      <p className="font-mono text-[10px] tracking-wider text-u-peach uppercase">Save this? · {s.key}</p>
      <p className="mt-1 text-sm text-white/90">{s.value}</p>
      <div className="mt-2 flex gap-2">
        <button onClick={() => acceptSuggestion(match.id)} className="flex items-center gap-1 rounded-full bg-signature px-3 py-1 font-grotesk text-xs font-bold text-ink">
          <Check className="size-3.5" /> Save
        </button>
        <button onClick={() => dismissSuggestion(match.id)} className="flex items-center gap-1 rounded-full border border-hud-line px-3 py-1 font-grotesk text-xs text-u-muted hover:text-white">
          <X className="size-3.5" /> Not now
        </button>
      </div>
    </div>
  );
}

export function CoreView() {
  const store = useVoxlume();
  const { orb, setOrb, settings, updateSettings, toast, approvals, decisions } = store;
  const modes = useModes();
  const voice = useVoice();
  const voiceRef = useRef(voice);
  const params = useSearchParams();
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: "hello",
      role: "voxlume",
      text: modes.gemini === "live" ? "Namaste — VOXLUME online. Briefing, analytics, meetings, ya watchlist? Bas bolo ya type karo." : "Namaste — VOXLUME is locked to you. To switch on my brain, open Settings → API keys and add your Gemini key.",
      at: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState("");
  const [caption, setCaption] = useState<{ who: "user" | "voxlume"; text: string } | undefined>();
  const [brain, setBrain] = useState<string>(modes.gemini === "live" ? "GEMINI" : "NO AI KEY");
  const busy = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const msgsRef = useRef(msgs);
  const storeRef = useRef(store);
  const myApprovals = useRef(new Set<string>());
  const handledDecisions = useRef(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    msgsRef.current = msgs;
    storeRef.current = store;
    voiceRef.current = voice;
  });
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  const patchMsg = (id: string, fn: (m: Msg) => Msg) => setMsgs((m) => m.map((x) => (x.id === id ? fn(x) : x)));

  const runTurn = useCallback(async (opts: { text?: string; event?: ChatRequest["event"] }) => {
    const st = storeRef.current;
    if (busy.current) return false;
    busy.current = true;
    const v = voiceRef.current;
    v.unlock();
    v.stopSpeaking();
    v.setBusy(true);
    const speak = st.settings.autoSpeak;
    const speech = v.stream();
    const history = [...msgsRef.current];
    if (opts.text) {
      const um: Msg = { id: crypto.randomUUID(), role: "user", text: opts.text, at: new Date().toISOString() };
      history.push(um);
      setMsgs((m) => [...m, um]);
      setCaption({ who: "user", text: opts.text });
    }
    const rid = crypto.randomUUID();
    setMsgs((m) => [...m, { id: rid, role: "voxlume", text: "", at: new Date().toISOString(), typing: true, steps: [] }]);
    setOrb("thinking");

    // Conversation history for the model (must start with a user turn).
    const wire = history
      .filter((m) => m.text.trim() && !m.error)
      .map((m) => ({ role: m.role === "user" ? ("user" as const) : ("model" as const), text: m.text.slice(0, 8000) }))
      .slice(-20);
    while (wire.length && wire[0].role === "model") wire.shift();
    if (!wire.length) wire.push({ role: "user", text: "(continue)" });

    let full = "";
    abort.current = new AbortController();
    await streamChat(
      {
        messages: wire,
        event: opts.event,
        memories: st.settings.longTermMemory ? st.memories : [],
        openTasks: st.tasks.filter((t) => !t.done).map((t) => ({ title: t.title, dueAt: t.dueAt })),
        paused: st.settings.paused,
        longTermMemory: st.settings.longTermMemory,
      },
      (e: ChatEvent) => {
        const s = storeRef.current;
        switch (e.type) {
          case "meta":
            setBrain(e.brain === "gemini" ? (e.model ?? "GEMINI").toUpperCase() : "NO AI KEY");
            break;
          case "step":
            patchMsg(rid, (m) => {
              const steps = [...(m.steps ?? [])];
              const i = steps.findIndex((x) => x.id === e.id);
              const status: StepStatus = e.status === "blocked" ? "error" : e.status;
              if (i >= 0) steps[i] = { ...steps[i], status };
              else steps.push({ id: e.id, name: e.name, status });
              return { ...m, steps };
            });
            break;
          case "text":
            full += e.delta;
            if (speak) speech.push(e.delta); // orb switches to "speaking" when audio actually starts
            else setOrb("speaking");
            patchMsg(rid, (m) => ({ ...m, text: full }));
            setCaption({ who: "voxlume", text: lastSentence(full) });
            break;
          case "approval":
            myApprovals.current.add(e.approval.id);
            s.ingestApproval(e.approval);
            patchMsg(rid, (m) => ({ ...m, approvalIds: [...(m.approvalIds ?? []), e.approval.id] }));
            break;
          case "effect":
            s.applyEffects([e.effect]);
            if (e.effect.kind === "memory.suggest") {
              const ef = e.effect;
              patchMsg(rid, (m) => ({ ...m, suggests: [...(m.suggests ?? []), { key: ef.key, value: ef.value }] }));
            }
            break;
          case "log":
            s.ingestLog(e.entry);
            break;
          case "error":
            patchMsg(rid, (m) => ({ ...m, error: e.message }));
            s.toast({ tone: "error", ...describeError(new ApiError(e.code, e.message, 0)) });
            break;
          case "done":
            patchMsg(rid, (m) => ({ ...m, typing: false }));
            break;
        }
      },
      abort.current.signal,
    );
    patchMsg(rid, (m) => ({ ...m, typing: false }));
    const queued = speak && speech.flush();
    if (!queued) setTimeout(() => setOrb("idle"), 120); // otherwise the voice engine drives the orb
    busy.current = false;
    v.setBusy(false);
    return true;
  }, [setOrb]);

  const ask = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy.current) return;
      if (settings.paused) {
        toast({ tone: "warning", title: "VOXLUME is paused", body: "Resume in Settings to run commands." });
        return;
      }
      setInput("");
      await runTurn({ text: q });
    },
    [settings.paused, toast, runTurn],
  );

  // When the owner approves/rejects an action VOXLUME proposed here, let VOXLUME follow up.
  useEffect(() => {
    const fresh = decisions.slice(handledDecisions.current);
    handledDecisions.current = decisions.length;
    const mine = fresh.filter((d) => myApprovals.current.has(d.approvalId));
    if (!mine.length) return;
    void (async () => {
      for (const d of mine) {
        while (busy.current) await new Promise((r) => setTimeout(r, 200));
        await runTurn({ event: { type: "approval", tool: d.tool, status: d.status, result: d.result } });
      }
    })();
  }, [decisions, runTurn]);

  const toggleMic = useCallback(async () => {
    const v = voiceRef.current;
    if (v.listening) return v.finishListening();
    if (busy.current) return;
    v.unlock();
    const text = await v.listen();
    if (text) await ask(text);
  }, [ask]);

  // Wake-word commands ("Hey Voxlume, …") land here while Core is open.
  const askRef = useRef(ask);
  useEffect(() => {
    askRef.current = ask;
  });
  useEffect(() => {
    voice.onCommand((t) => void askRef.current(t));
    return () => voice.onCommand(null);
  }, [voice]);

  // Command forwarded from another page (wake word heard elsewhere).
  const cmdParam = params.get("cmd");
  const handledCmd = useRef<string | null>(null);
  useEffect(() => {
    if (!cmdParam || handledCmd.current === cmdParam) return;
    handledCmd.current = cmdParam;
    void askRef.current(cmdParam);
  }, [cmdParam]);

  // mobile orb button → /core?listen=1
  const listenParam = params.get("listen");
  useEffect(() => {
     
    if (listenParam === "1") void toggleMic();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per param change
  }, [listenParam]);

  const shownState = settings.paused ? "idle" : orb;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[360px_minmax(0,1fr)_320px]">
      {/* Transcript (left on xl, below orb otherwise) */}
      <GlassPanel
        title="Conversation"
        icon={<Sparkles />}
        className="order-2 flex max-h-[560px] flex-col xl:order-1 xl:max-h-[calc(100dvh-120px)]"
        action={
          <span className="font-mono text-[10px] text-u-muted">
            {brain}
          </span>
        }
      >
        <div ref={scroller} className="-mr-2 flex-1 space-y-3 overflow-y-auto pr-2">
          {msgs.map((m) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn("flex flex-col", m.role === "user" ? "items-end" : "items-start")}
            >
              {m.steps && m.steps.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  {m.steps.map((s) => (
                    <StepChip key={s.id} name={s.name} status={s.status} />
                  ))}
                </div>
              )}
              {(m.text || (!m.typing && !m.error && !m.approvalIds?.length)) && (
                <div
                  className={cn(
                    "max-w-[92%] rounded-2xl px-3.5 py-2.5 font-grotesk text-sm leading-relaxed",
                    m.role === "user"
                      ? "rounded-br-md border border-u-cyan/30 bg-u-cyan/10 text-white"
                      : "rounded-bl-md border border-hud-line bg-white/[0.04] text-white/90",
                  )}
                >
                  <span className={cn(m.typing && "caret")}>{m.text}</span>
                </div>
              )}
              {m.error && (
                <p className="mt-1.5 max-w-[92%] rounded-xl border border-u-danger/40 bg-u-danger/10 px-3 py-2 text-xs text-red-200">{m.error}</p>
              )}
              {m.approvalIds?.map((id) => {
                const a = approvals.find((x) => x.id === id);
                return a ? (
                  <div key={id} className="mt-2 w-full max-w-[92%]">
                    <ApprovalCard approval={a} />
                  </div>
                ) : null;
              })}
              {m.suggests?.map((sg) => <SuggestChip key={sg.key + sg.value} s={sg} />)}
              <span className="mt-1 font-mono text-[10px] text-u-muted/70" suppressHydrationWarning>
                {istTime(m.at)}
              </span>
            </motion.div>
          ))}
        </div>
      </GlassPanel>

      {/* Orb stage */}
      <section className="order-1 flex flex-col items-center xl:order-2">
        <div className="relative mt-2 grid place-items-center">
          <div className="pointer-events-none absolute inset-[-12%] rounded-full bg-[radial-gradient(circle,rgba(255,122,26,.12),transparent_60%)]" />
          <VoxlumeCore state={shownState} size="min(78vw, 400px)" getLevel={voice.getLevel} />
        </div>
        <p className="mt-1 font-mono text-[11px] tracking-[0.35em] text-u-muted">
          <span className={cn(shownState !== "idle" && "text-u-cyan")}>●</span> {settings.paused ? "PAUSED" : STATE_LABEL[shownState]}
        </p>
        <Caption
          who={voice.listening ? "user" : (caption?.who ?? "voxlume")}
          text={voice.listening ? voice.interim || "Listening…" : caption?.text}
          className="mt-3 px-2"
        />

        {/* controls */}
        <div className="mt-3 flex items-center gap-4">
          <button
            onClick={() => {
              if (settings.autoSpeak) voice.stopSpeaking();
              updateSettings({ autoSpeak: !settings.autoSpeak });
            }}
            className="grid size-11 place-items-center rounded-full border border-hud-line bg-glass text-white/80 backdrop-blur hover:text-white"
            aria-label={settings.autoSpeak ? "Mute voice replies" : "Unmute voice replies"}
            aria-pressed={!settings.autoSpeak}
          >
            {settings.autoSpeak ? <Volume2 className="size-4" /> : <VolumeX className="size-4 text-u-orange" />}
          </button>
          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={() => void toggleMic()}
            aria-label={voice.listening ? "Stop listening" : "Start listening"}
            aria-pressed={voice.listening}
            className={cn(
              "relative grid size-16 place-items-center rounded-full text-ink shadow-[0_0_40px_rgba(255,122,26,.45)]",
              voice.listening ? "bg-u-cyan shadow-[0_0_50px_rgba(60,200,255,.6)]" : "bg-signature",
            )}
          >
            {voice.listening && <span className="absolute inset-0 animate-ping rounded-full bg-u-cyan/40" />}
            {voice.listening ? <MicOff className="relative size-6" /> : <Mic className="relative size-6" />}
          </motion.button>
          <label
            className={cn(
              "flex h-11 items-center gap-2 rounded-full border px-3 backdrop-blur",
              settings.wakeWord ? "border-u-cyan/50 bg-u-cyan/10" : "border-hud-line bg-glass",
            )}
          >
            <Ear className={cn("size-4", settings.wakeWord ? "text-u-cyan" : "text-u-muted")} />
            <span className="hidden font-mono text-[10px] tracking-wider text-white/80 sm:inline">HEY VOXLUME</span>
            <Switch
              checked={settings.wakeWord}
              onCheckedChange={(v) => {
                updateSettings({ wakeWord: v });
                toast({
                  title: v ? "Wake word armed" : "Wake word off",
                  body: v ? "Say “Hey Voxlume” while this tab is open. The mic badge shows when it's listening." : "VOXLUME is not listening.",
                });
              }}
              aria-label="Hey Voxlume wake word"
            />
          </label>
        </div>
        {voice.speaking && (
          <button onClick={() => voice.stopSpeaking()} className="mt-2 font-mono text-[10px] tracking-wider text-u-peach hover:text-white">
            ■ STOP SPEAKING
          </button>
        )}
        {!voice.canListen && (
          <p className="mt-2 font-mono text-[10px] text-u-muted">Voice input isn&apos;t supported in this browser — type instead.</p>
        )}
        <AnimatePresence>
          {settings.wakeWord && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-2 flex items-center gap-1.5 font-mono text-[10px] tracking-wider text-u-cyan"
            >
              <span className={cn("size-1.5 rounded-full", voice.wakeActive ? "animate-pulse bg-u-cyan" : "bg-u-muted")} />
              {voice.wakeActive ? "LISTENING FOR “HEY VOXLUME” · THIS TAB ONLY" : "WAKE WORD ON · PAUSED WHILE VOXLUME IS BUSY"}
            </motion.p>
          )}
        </AnimatePresence>

        {/* text command */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(input);
          }}
          className="mt-5 flex w-full max-w-xl items-center gap-2 rounded-full border-[1.5px] border-hud-line bg-glass p-1.5 pl-4 backdrop-blur-xl focus-within:border-u-cyan/50"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a command… (Hinglish chalega)"
            className="h-9 border-0 bg-transparent px-0 font-grotesk shadow-none focus-visible:ring-0 dark:bg-transparent"
            aria-label="Command"
          />
          <button
            type="submit"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-signature text-ink disabled:opacity-40"
            disabled={!input.trim()}
            aria-label="Send"
          >
            <SendHorizontal className="size-4" />
          </button>
        </form>
        <div className="mt-3 flex max-w-xl flex-wrap justify-center gap-2">
          {QUICK_ACTIONS.map((q) => (
            <button
              key={q}
              onClick={() => void ask(q)}
              className="rounded-full border border-hud-line bg-white/[0.04] px-3 py-1.5 font-grotesk text-xs text-white/85 transition hover:border-u-orange/50 hover:bg-u-orange/10 hover:text-white"
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* Today */}
      <aside className="order-3">
        <TodayCards />
      </aside>
    </div>
  );
}
