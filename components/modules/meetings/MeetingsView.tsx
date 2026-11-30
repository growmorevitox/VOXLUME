"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bot,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  ListPlus,
  Loader2,
  MapPin,
  Radio,
  Users,
  Video,
} from "lucide-react";
import { ScreenCard } from "@/components/voxlume";
import { relTime, useNow } from "@/lib/hooks";
import { demoMeetingNotes } from "@/lib/integrations/mocks/calendar";
import { invalidateApi, useApi } from "@/lib/use-api";
import { useModes, useVoxlume } from "@/lib/store/voxlume-store";
import { isSameIstDay, istDay, istTime12 } from "@/lib/time";
import type { CalendarEvent, MeetingNotes, MeetingRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fieldPaper, PaperButton, SectionTitle } from "../shared";

/** Bot display name — must clearly identify itself as an AI note-taker. */
export const BOT_NAME = "VOXLUME (AI Note-taker)";

type BotStatus = MeetingNotes["botStatus"];
const STATUS_LABEL: Record<BotStatus, string> = { idle: "Not sent", joining: "Joining…", in_call: "In call · recording", done: "Done" };

function BotStatusPill({ status }: { status: BotStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider uppercase",
        status === "idle" && "bg-slate-100 text-slate-500",
        status === "joining" && "bg-sky-50 text-sky-600",
        status === "in_call" && "bg-red-50 text-red-600",
        status === "done" && "bg-emerald-50 text-emerald-700",
      )}
    >
      {status === "joining" && <Loader2 className="size-3 animate-spin" />}
      {status === "in_call" && <Radio className="size-3 animate-pulse" />}
      {status === "done" && <CheckCircle2 className="size-3" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

export function MeetingsView() {
  const modes = useModes();
  const now = useNow(60_000);
  const { approvals, requestAction, addTask, toast, settings } = useVoxlume();
  const cal = useApi<{ demo: boolean; events: CalendarEvent[] }>("/api/calendar?range=week");
  const events = cal.data?.events ?? [];
  const isDemo = cal.data?.demo ?? modes.google === "demo";
  const [pickedId, setSelectedId] = useState<string | null>(null);
  const defaultId = (events.find((e) => e.meetUrl && now && new Date(e.end) > now) ?? events[0])?.id ?? null;
  const selectedId = pickedId ?? defaultId;
  const [bots, setBots] = useState<Record<string, BotStatus>>({ [demoMeetingNotes.eventId]: "done" });
  const [notes, setNotes] = useState<Record<string, MeetingNotes>>({ [demoMeetingNotes.eventId]: demoMeetingNotes });
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const started = useRef(new Set<string>());

  const selected = events.find((e) => e.id === selectedId);
  const today = events.filter((e) => isSameIstDay(e.start, new Date()));
  const upcoming = events.filter((e) => !isSameIstDay(e.start, new Date()));

  const recallLive = modes.recall === "live";

  // DEMO: when a send_notetaker approval is approved → simulate the bot lifecycle.
  useEffect(() => {
    if (recallLive) return;
    for (const a of approvals) {
      const evId = a.payload.eventId as string | undefined;
      if (a.tool !== "send_notetaker" || a.status !== "approved" || !evId || started.current.has(a.id)) continue;
      started.current.add(a.id);
      setBots((b) => ({ ...b, [evId]: "joining" }));
      setTimeout(() => setBots((b) => ({ ...b, [evId]: "in_call" })), 2500);
      setTimeout(() => {
        setBots((b) => ({ ...b, [evId]: "done" }));
        setNotes((n) => ({ ...n, [evId]: { ...demoMeetingNotes, eventId: evId } }));
        toast({ tone: "success", title: "Meeting notes ready", body: "Summary, decisions and action items extracted." });
      }, 7000);
    }
  }, [approvals, toast, recallLive]);

  // LIVE (Recall.ai): status + notes come from the server (webhooks, polling fallback).
  const approvedFor = approvals.filter((a) => a.tool === "send_notetaker" && a.status === "approved").map((a) => String(a.payload.eventId ?? ""));
  const watchKey = selected && recallLive ? `${selected.id}|${approvedFor.includes(selected.id)}` : "";
  useEffect(() => {
    if (!watchKey) return;
    const evId = watchKey.split("|")[0];
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const r = await fetch(`/api/meetings/bot?eventId=${encodeURIComponent(evId)}`, { cache: "no-store" });
        const j = (await r.json()) as { meeting: MeetingRecord | null };
        if (!alive) return;
        const m = j.meeting;
        if (m) {
          setBots((b) => {
            if (b[evId] !== "done" && m.status === "done" && m.summary) toast({ tone: "success", title: "Meeting notes ready", body: "Summary, decisions and action items extracted." });
            return { ...b, [evId]: m.status === "failed" ? "idle" : m.status };
          });
          if (m.status === "failed") toast({ tone: "error", title: "Note-taker couldn't join", body: "Check that the Meet allows the bot in (admit it from the waiting room)." });
          if (m.summary) setNotes((n) => ({ ...n, [evId]: { eventId: evId, botStatus: "done", summary: m.summary, decisions: m.decisions, actionItems: m.actionItems } }));
          if (m.status === "done" && m.summary) return; // finished
        }
        if (m || watchKey.endsWith("true")) timer = setTimeout(poll, 4000);
      } catch {
        if (alive) timer = setTimeout(poll, 8000);
      }
    };
    void poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [watchKey, toast]);

  const pendingBot = Boolean(selected) && approvals.some((a) => a.tool === "send_notetaker" && a.status === "pending" && a.payload.eventId === selected?.id);
  const status: BotStatus = (selected && (isDemo || selected.id !== demoMeetingNotes.eventId) && bots[selected.id]) || "idle";
  const note = selected ? notes[selected.id] : undefined;

  const sendBot = async () => {
    if (!selected) return;
    if (settings.paused) return toast({ tone: "warning", title: "VOXLUME is paused" });
    const o = await requestAction("send_notetaker", { eventId: selected.id, meetUrl: selected.meetUrl });
    if (o?.status === "pending_approval") toast({ title: "Approval requested", body: "Approve from the bell — the bot joins only after that." });
  };

  const eventRow = (e: CalendarEvent) => {
    const active = e.id === selectedId;
    const live = now && new Date(e.start) <= now && new Date(e.end) > now;
    const past = now && new Date(e.end) <= now;
    return (
      <button
        key={e.id}
        onClick={() => setSelectedId(e.id)}
        className={cn(
          "flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition",
          active ? "border-u-blue/40 bg-blue-50/60 ring-2 ring-u-blue/15" : "border-paper-line bg-white hover:border-slate-300",
          past && !active && "opacity-60",
        )}
      >
        <div className="w-16 shrink-0 font-mono text-[11px] text-slate-500">
          <p className="font-bold text-ink">{istTime12(e.start)}</p>
          <p>{Math.round((+new Date(e.end) - +new Date(e.start)) / 60000)}m</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-grotesk text-sm font-bold text-ink">{e.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[10px] text-slate-500">
            {e.meetUrl && (
              <span className="flex items-center gap-1 text-u-blue">
                <Video className="size-3" /> Meet
              </span>
            )}
            {e.attendees.length > 0 && (
              <span className="flex items-center gap-1">
                <Users className="size-3" />
                {e.attendees.length}
              </span>
            )}
            {live && <span className="font-bold text-red-500">● NOW</span>}
            {bots[e.id] && bots[e.id] !== "idle" && <span className="text-emerald-600">● notes</span>}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <ScreenCard url="calendar.google.com/calendar/u/0/r/day" demo={isDemo}>
        {cal.error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{cal.error.message}</p>}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          {/* agenda */}
          <div>
            <SectionTitle light right={<span className="font-mono text-[11px] text-slate-500">{istDay(new Date())}</span>}>
              Today
            </SectionTitle>
            <div className="space-y-2">
              {today.map((e) => eventRow(e))}
              {!cal.loading && today.length === 0 && <p className="text-sm text-slate-500">Nothing today 🎉</p>}
            </div>
            <SectionTitle light>
              <span className="mt-5 block">Upcoming</span>
            </SectionTitle>
            <div className="space-y-2">
              {upcoming.map((e) => (
                <div key={e.id}>
                  <p className="mb-1 ml-1 font-mono text-[10px] text-slate-400 uppercase">{istDay(e.start)}</p>
                  {eventRow(e)}
                </div>
              ))}
            </div>
          </div>

          {/* detail */}
          {!selected ? (
            <div className="grid place-items-center rounded-2xl border border-dashed border-paper-line p-10 text-sm text-slate-500">
              {cal.loading ? "Loading your calendar…" : "No events in the next 7 days."}
            </div>
          ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={selected.id}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2 }}
              className="min-w-0"
            >
              <div className="rounded-2xl border border-paper-line bg-white p-5">
                <p className="font-mono text-[10px] tracking-[0.16em] text-slate-500 uppercase">
                  {istDay(selected.start)} · {istTime12(selected.start)} – {istTime12(selected.end)} IST
                  {now && <> · {relTime(selected.start, now)}</>}
                </p>
                <h2 className="mt-1 font-grotesk text-xl font-bold text-ink">{selected.title}</h2>
                {selected.description && <p className="mt-2 text-sm text-slate-600">{selected.description}</p>}
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-500">
                  {selected.location && (
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3" />
                      {selected.location}
                    </span>
                  )}
                  {selected.attendees.map((a) => (
                    <span key={a} className="flex items-center gap-1">
                      <Users className="size-3" />
                      {a}
                    </span>
                  ))}
                </div>
                {selected.meetUrl && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <PaperButton
                      onClick={() =>
                        isDemo
                          ? toast({ title: "Demo meeting link", body: selected.meetUrl })
                          : window.open(selected.meetUrl, "_blank", "noopener")
                      }
                    >
                      <Video /> Join Google Meet
                    </PaperButton>
                    <span className="truncate font-mono text-[11px] text-slate-400">{selected.meetUrl?.replace("https://", "")}</span>
                  </div>
                )}
              </div>

              {/* notetaker */}
              {selected.meetUrl && (
                <div className="mt-3 rounded-2xl border border-paper-line bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="grid size-8 place-items-center rounded-xl bg-orange-50 text-u-orange">
                        <Bot className="size-4" />
                      </span>
                      <div>
                        <p className="font-grotesk text-sm font-bold text-ink">AI Meeting Notetaker</p>
                        <p className="font-mono text-[10px] text-slate-500">Joins as “{BOT_NAME}”</p>
                      </div>
                    </div>
                    <BotStatusPill status={status} />
                  </div>
                  {status === "idle" && (
                    <PaperButton variant="gradient" className="mt-4" onClick={() => void sendBot()} disabled={pendingBot}>
                      <Bot /> {pendingBot ? "Awaiting your approval…" : "Send VOXLUME to this Meet"}
                    </PaperButton>
                  )}
                  {(status === "joining" || status === "in_call") && (
                    <div className="mt-4 flex items-end gap-1" aria-hidden>
                      {Array.from({ length: 28 }).map((_, i) => (
                        <span
                          key={i}
                          className="wave-bar w-1 rounded-full bg-gradient-to-t from-u-orange to-u-cyan"
                          style={{ height: 22, animationDelay: `${(i % 7) * 0.09}s`, opacity: status === "joining" ? 0.3 : 1 }}
                        />
                      ))}
                    </div>
                  )}
                  {note && status === "done" && (
                    <div className="mt-4 space-y-4">
                      <div>
                        <p className="mb-1 font-mono text-[10px] tracking-[0.16em] text-slate-500 uppercase">Summary</p>
                        <p className="text-sm text-slate-700">{note.summary}</p>
                      </div>
                      {!!note.decisions?.length && <div>
                        <p className="mb-1 font-mono text-[10px] tracking-[0.16em] text-slate-500 uppercase">Decisions</p>
                        <ul className="space-y-1 text-sm text-ink">
                          {note.decisions?.map((d) => (
                            <li key={d} className="flex gap-2">
                              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                              {d}
                            </li>
                          ))}
                        </ul>
                      </div>}
                      <div>
                        <p className="mb-1 font-mono text-[10px] tracking-[0.16em] text-slate-500 uppercase">Action items</p>
                        <ul className="space-y-1.5">
                          {note.actionItems?.map((a) => (
                            <li key={a.title} className="flex items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2 text-sm text-ink">
                              <span className="flex items-center gap-2">
                                <ClipboardList className="size-4 text-u-blue" /> {a.title}
                              </span>
                              {(a.owner || a.due) && (
                                <span className="shrink-0 font-mono text-[10px] text-slate-500">{[a.owner, a.due].filter(Boolean).join(" · ")}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                        <PaperButton
                          className="mt-3"
                          disabled={added[selected.id]}
                          onClick={() => {
                            const mine = note.actionItems?.filter((a) => !a.owner || /^(you|me|creator)$/i.test(a.owner)) ?? [];
                            mine.forEach((a) => addTask({ title: a.title, source: "meeting" }));
                            setAdded((s) => ({ ...s, [selected.id]: true }));
                            toast({ tone: "success", title: "Tasks added", body: "Your action items are in Tasks." });
                          }}
                        >
                          <ListPlus /> {added[selected.id] ? "Added to Tasks" : "Add my tasks"}
                        </PaperButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          )}
        </div>
      </ScreenCard>

      <CreateMeeting />
    </div>
  );
}

function CreateMeeting() {
  const { requestAction, toast, settings } = useVoxlume();
  const [f, setF] = useState({ title: "", date: "", time: "15:00", duration: "30", guests: "", meet: true });
  const guests = f.guests
    .split(",")
    .map((g) => g.trim())
    .filter(Boolean);
  const invalid = guests.filter((g) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settings.paused) return toast({ tone: "warning", title: "VOXLUME is paused" });
    if (!f.title.trim() || !f.date || invalid.length) return;
    const o = await requestAction("create_event", {
      title: f.title.trim(),
      start: `${f.date}T${f.time}`,
      durationMin: Number(f.duration),
      guests,
      meet: f.meet,
    });
    if (!o) return;
    if (o.status === "pending_approval") toast({ title: "Guests will be invited", body: "Approve from the bell before invites go out." });
    else if (o.status === "ok") {
      invalidateApi("/api/calendar");
      toast({ tone: "success", title: (o.result as { demo?: boolean }).demo ? "Event created (demo)" : "Event created", body: `${f.title} · ${f.date} ${f.time}` });
    }
    setF((s) => ({ ...s, title: "", guests: "" }));
  };
  return (
    <ScreenCard url="calendar.google.com/new" className="self-start">
      <form onSubmit={(e) => void submit(e)} className="space-y-2.5">
        <SectionTitle light>
          <span className="flex items-center gap-2">
            <CalendarPlus className="size-4 text-u-orange" /> Create meeting
          </span>
        </SectionTitle>
        <input className={fieldPaper} placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        <div className="grid grid-cols-2 gap-2">
          <input type="date" className={fieldPaper} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required aria-label="Date" />
          <input type="time" className={fieldPaper} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} aria-label="Time (IST)" />
        </div>
        <select className={fieldPaper} value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} aria-label="Duration">
          {["15", "30", "45", "60", "90"].map((d) => (
            <option key={d} value={d}>
              {d} minutes
            </option>
          ))}
        </select>
        <input className={fieldPaper} placeholder="Guests (emails, comma separated)" value={f.guests} onChange={(e) => setF({ ...f, guests: e.target.value })} />
        {invalid.length > 0 && <p className="text-xs text-red-600">Invalid email: {invalid.join(", ")}</p>}
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={f.meet} onChange={(e) => setF({ ...f, meet: e.target.checked })} className="accent-u-blue" />
          Add Google Meet link
        </label>
        <p className="rounded-xl bg-paper px-3 py-2 font-mono text-[10px] text-slate-500">
          {guests.length ? "⚠ Has guests → requires your approval before invites are sent." : "No guests → created directly."}
        </p>
        <PaperButton type="submit" variant="gradient" className="w-full">
          {guests.length ? "Request approval" : "Create event"}
        </PaperButton>
      </form>
    </ScreenCard>
  );
}
