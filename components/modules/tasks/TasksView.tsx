"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, Check, ListChecks, Loader2, MessageSquare, Pencil, Play, Plus, Radio, Square, Trash2, Users, X } from "lucide-react";
import { DemoBadge, GlassPanel, LiveBadge, VoxlumeCore } from "@/components/voxlume";
import { relTime, useNow } from "@/lib/hooks";
import { apiPost } from "@/lib/api-client";
import { useModes, useVoxlume } from "@/lib/store/voxlume-store";
import { useVoice } from "@/lib/voice/voice-context";
import type { Task, TaskSource } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fieldHud, HudButton, SegTabs } from "../shared";

const SRC: Record<TaskSource, { label: string; icon: React.ElementType; cls: string }> = {
  meeting: { label: "Meeting", icon: Users, cls: "text-u-cyan border-u-cyan/40 bg-u-cyan/10" },
  conversation: { label: "Chat", icon: MessageSquare, cls: "text-u-peach border-u-orange/40 bg-u-orange/10" },
  manual: { label: "Manual", icon: Pencil, cls: "text-u-muted border-hud-line bg-white/5" },
};

function TaskRow({ t, now }: { t: Task; now: Date | null }) {
  const { updateTask, removeTask } = useVoxlume();
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(t.title);
  const S = SRC[t.source];
  const overdue = !t.done && t.dueAt && now && new Date(t.dueAt) < now;
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="group flex items-start gap-3 rounded-2xl border border-hud-line bg-white/[0.03] p-3.5"
    >
      <button
        onClick={() => updateTask(t.id, { done: !t.done })}
        aria-label={t.done ? "Mark as not done" : "Mark as done"}
        className={cn(
          "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-[1.5px] transition",
          t.done ? "border-u-success bg-u-success text-ink" : "border-u-muted/60 hover:border-u-cyan",
        )}
      >
        {t.done && <Check className="size-3.5" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        {edit ? (
          <div className="flex gap-1.5">
            <input className={fieldHud} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus aria-label="Task title" />
            <button
              onClick={() => {
                updateTask(t.id, { title: title.trim() || t.title });
                setEdit(false);
              }}
              className="grid size-9 shrink-0 place-items-center rounded-xl bg-u-success/20 text-u-success"
              aria-label="Save"
            >
              <Check className="size-4" />
            </button>
            <button onClick={() => setEdit(false)} className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/5 text-u-muted" aria-label="Cancel">
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <p className={cn("font-grotesk text-sm", t.done ? "text-u-muted line-through" : "text-white")}>{t.title}</p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[10px]">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5", S.cls)}>
            <S.icon className="size-3" /> {S.label}
          </span>
          {t.dueAt && now && (
            <span className={cn("flex items-center gap-1", overdue ? "text-red-400" : "text-u-muted")}>
              <CalendarClock className="size-3" /> due {relTime(t.dueAt, now)}
            </span>
          )}
        </div>
      </div>
      <div className="flex gap-1 opacity-60 group-hover:opacity-100">
        <button onClick={() => setEdit(true)} className="rounded p-1 text-u-muted hover:text-white" aria-label="Edit task">
          <Pencil className="size-3.5" />
        </button>
        <button onClick={() => removeTask(t.id)} className="rounded p-1 text-u-muted hover:text-red-400" aria-label="Delete task">
          <Trash2 className="size-3.5" />
        </button>
      </div>
    </motion.li>
  );
}

interface BriefingResult {
  notConnected: string[];
  brain: "gemini" | "template";
  spoken: string;
  sections: { id: string; title: string; lines: string[] }[];
}

function Briefing() {
  const { tasks, settings, toast, reportError } = useVoxlume();
  const voice = useVoice();
  const [b, setB] = useState<BriefingResult | null>(null);
  const [loading, setLoading] = useState(false);
  const speaking = voice.speaking;

  const generate = async () => {
    if (settings.paused) {
      toast({ tone: "warning", title: "VOXLUME is paused" });
      return null;
    }
    setLoading(true);
    try {
      const r = await apiPost<BriefingResult>("/api/briefing", {
        openTasks: tasks.filter((t) => !t.done).map((t) => ({ title: t.title, dueAt: t.dueAt })),
        paused: settings.paused,
      });
      setB(r);
      return r;
    } catch (e) {
      reportError(e);
      return null;
    } finally {
      setLoading(false);
    }
  };
  const play = async () => {
    voice.unlock();
    if (speaking) return voice.stopSpeaking();
    const brief = b ?? (await generate());
    if (brief) voice.say(brief.spoken);
  };

  return (
    <GlassPanel title="Daily briefing" icon={<Radio />} index={1} action={b ? (b.notConnected.length ? <DemoBadge label={`${b.notConnected.length} NOT CONNECTED`} /> : <LiveBadge />) : null}>
      <div className="flex items-center gap-4">
        <VoxlumeCore state={speaking ? "speaking" : loading ? "thinking" : "idle"} size={84} getLevel={voice.getLevel} />
        <div className="flex-1">
          <p className="text-sm text-white/85">Calendar, YouTube, calls, watchlist and tasks in one spoken summary.</p>
          <div className="mt-2 flex gap-2">
            <HudButton variant="gradient" onClick={() => void generate()} disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : <ListChecks />} Generate
            </HudButton>
            <HudButton onClick={() => void play()} disabled={loading}>
              {speaking ? <Square /> : <Play />} {speaking ? "Stop" : "Play"}
            </HudButton>
          </div>
        </div>
      </div>
      <AnimatePresence>
        {b && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-4 space-y-3 overflow-hidden">
            <p className="rounded-xl border border-hud-line bg-white/[0.03] p-3 font-grotesk text-sm leading-relaxed text-white/90">{b.spoken}</p>
            {b.sections.map((s) => (
              <div key={s.id}>
                <p className="mb-1 font-mono text-[10px] tracking-wider text-u-orange uppercase">{s.title}</p>
                <ul className="space-y-0.5 text-sm text-white/85">
                  {s.lines.length ? s.lines.map((l, i) => <li key={i}>• {l}</li>) : <li className="text-u-muted">Nothing here</li>}
                </ul>
              </div>
            ))}
            <p className="font-mono text-[10px] text-u-muted">
              Written by {b.brain === "gemini" ? "Gemini" : "a template (add GEMINI_API_KEY for AI phrasing)"} · spoken with ElevenLabs when configured.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassPanel>
  );
}

export function TasksView() {
  const { tasks, addTask } = useVoxlume();
  const dbLive = useModes().supabase === "live";
  const now = useNow();
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const shown = useMemo(
    () =>
      tasks
        .filter((t) => (filter === "all" ? true : filter === "done" ? t.done : !t.done))
        .sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9")),
    [tasks, filter],
  );
  const openCount = tasks.filter((t) => !t.done).length;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <GlassPanel title={`Tasks · ${openCount} open`} icon={<ListChecks />} action={dbLive ? <LiveBadge /> : <DemoBadge label="LOCAL" />}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            addTask({ title: title.trim(), dueAt: due ? new Date(due).toISOString() : undefined, source: "manual" });
            setTitle("");
            setDue("");
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input className={fieldHud} placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="New task" />
          <input type="datetime-local" className={cn(fieldHud, "sm:w-56")} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
          <HudButton type="submit" variant="gradient" disabled={!title.trim()} className="shrink-0">
            <Plus /> Add
          </HudButton>
        </form>
        <SegTabs
          id="task-filter"
          className="mt-4"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "open", label: "Open" },
            { value: "done", label: "Done" },
            { value: "all", label: "All" },
          ]}
        />
        <ul className="mt-3 space-y-2">
          <AnimatePresence mode="popLayout">
            {shown.map((t) => (
              <TaskRow key={t.id} t={t} now={now} />
            ))}
          </AnimatePresence>
        </ul>
        {shown.length === 0 && <p className="mt-4 text-sm text-u-muted">All clear here ✨</p>}
      </GlassPanel>
      <Briefing />
    </div>
  );
}
