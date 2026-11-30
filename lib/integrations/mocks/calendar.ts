import { istAt } from "@/lib/time";
import type { CalendarEvent, MeetingNotes } from "@/lib/types";

/** DEMO calendar — fictional events relative to today (IST). */
export function demoEvents(now = new Date()): CalendarEvent[] {
  // Today's demo events float around the current IST hour so there is always
  // something past, something upcoming and a "next meeting" in demo mode.
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(now)) % 24;
  const today = (offset: number) => Math.min(23, Math.max(0, h + offset));
  const e = (
    id: string,
    title: string,
    day: number,
    h: number,
    m: number,
    mins: number,
    extra: Partial<CalendarEvent> = {},
  ): CalendarEvent => {
    const start = istAt(h, m, day, now);
    return {
      id,
      title,
      start: start.toISOString(),
      end: new Date(start.getTime() + mins * 60_000).toISOString(),
      attendees: [],
      ...extra,
    };
  };
  return [
    e("demo-ev-1", "Editor sync — Dyatlov Pass cut", 0, today(-3), 30, 30, {
      meetUrl: "https://meet.google.com/abc-defg-hij",
      attendees: ["editor@example.com"],
      description: "Review rough cut v2, music licensing, end-screen.",
    }),
    e("demo-ev-2", "NovaGear Audio — brand integration call", 0, h >= 23 ? 23 : h + 1, h >= 23 ? 15 : 30, 45, {
      meetUrl: "https://meet.google.com/xyz-uvwq-rst",
      attendees: ["partnerships@novagear.example"],
      description: "60-sec integration for the October space series. Discuss rate card and deliverables.",
    }),
    e("demo-ev-3", "Script writing block", 0, today(3), 0, 60, { location: "Home studio" }),
    e("demo-ev-4", "Thumbnail review with designer", 1, 12, 0, 30, {
      meetUrl: "https://meet.google.com/thm-bnai-lrv",
      attendees: ["design@example.com"],
    }),
    e("demo-ev-5", "Podcast guest — 'Curious Minds India'", 2, 18, 30, 60, {
      meetUrl: "https://meet.google.com/pod-cast-cmi",
      attendees: ["host@curiousminds.example"],
    }),
    e("demo-ev-6", "Upload: Dyatlov Pass (scheduled)", 2, 17, 30, 15),
    e("demo-ev-7", "Monthly analytics review", 4, 11, 0, 45),
  ];
}

export const demoMeetingNotes: MeetingNotes = {
  eventId: "demo-ev-1",
  botStatus: "done",
  summary:
    "Rough cut v2 of the Dyatlov Pass video is 18:10; team agreed to trim the second act by ~90 seconds. Music track #3 needs a commercial licence before publishing. End-screen will promote the Tunguska video.",
  decisions: [
    "Trim act two by ~90s (target runtime 16:30–17:00)",
    "Use licensed track 'Glacier' instead of track #3",
    "End-screen → Tunguska explainer + subscribe",
  ],
  actionItems: [
    { title: "Send timestamped trim notes to editor", owner: "You", due: "Today" },
    { title: "Purchase licence for 'Glacier' track", owner: "You", due: "Tomorrow" },
    { title: "Deliver v3 cut", owner: "Editor", due: "Wed" },
  ],
};
