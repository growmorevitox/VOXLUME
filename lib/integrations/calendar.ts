import "server-only";
import { google, type calendar_v3 } from "googleapis";
import { apiOpts, googleCtx } from "@/lib/google/client";
import type { CalendarEvent } from "@/lib/types";
import { IntegrationError, toIntegrationError } from "./errors";
import { demoEvents } from "./mocks/calendar";

const TZ = "Asia/Kolkata";
const istDay = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
/** Midnight IST of (today + offset days) as a Date. */
const istMidnight = (offset: number) => new Date(`${istDay(new Date(Date.now() + offset * 86_400_000))}T00:00:00+05:30`);

function mapEvent(e: calendar_v3.Schema$Event, self?: string): CalendarEvent {
  const meet = e.hangoutLink ?? e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri ?? undefined;
  return {
    id: e.id!,
    title: e.summary ?? "(no title)",
    start: e.start?.dateTime ?? `${e.start?.date}T00:00:00+05:30`,
    end: e.end?.dateTime ?? `${e.end?.date}T00:00:00+05:30`,
    meetUrl: meet,
    location: e.location ?? undefined,
    description: e.description ? e.description.replace(/<[^>]+>/g, " ").slice(0, 500) : undefined,
    attendees: (e.attendees ?? []).filter((a) => !a.self && a.email !== self).map((a) => a.email!).filter(Boolean),
  };
}

/** Google Calendar adapter (primary calendar, IST). DEMO events when not connected. */
export const calendar = {
  async listEvents(range: "today" | "tomorrow" | "week") {
    const [from, to] = range === "today" ? [0, 1] : range === "tomorrow" ? [1, 2] : [0, 7];
    const g = await googleCtx();
    if (g) {
      try {
        const res = await google.calendar({ version: "v3", auth: g.auth, ...apiOpts() }).events.list({
          calendarId: "primary",
          timeMin: istMidnight(from).toISOString(),
          timeMax: istMidnight(to).toISOString(),
          singleEvents: true,
          orderBy: "startTime",
          timeZone: TZ,
          maxResults: 50,
        });
        return { demo: false, range, events: (res.data.items ?? []).filter((e) => e.status !== "cancelled").map((e) => mapEvent(e, g.email)) };
      } catch (e) {
        throw toIntegrationError("Google Calendar", e);
      }
    }
    const now = new Date();
    const lo = istDay(istMidnight(from));
    const hi = istDay(istMidnight(to - 1));
    return { demo: true, range, events: demoEvents(now).filter((e) => istDay(e.start) >= lo && istDay(e.start) <= hi) };
  },

  /** Create an event (IST). Guests get invites (approval already given upstream). */
  async createEvent(input: { title: string; start: string; durationMin: number; guests: string[]; meet: boolean }) {
    const startStr = /[zZ]|[+-]\d\d:\d\d$/.test(input.start) ? input.start : `${input.start.length === 16 ? input.start + ":00" : input.start}+05:30`;
    const start = new Date(startStr);
    if (Number.isNaN(start.getTime())) throw new IntegrationError("Google Calendar", 400, "upstream", "Invalid start time — use e.g. 2026-12-04T15:00.");
    const end = new Date(start.getTime() + input.durationMin * 60_000);
    const g = await googleCtx();
    if (!g) return { demo: true, created: false, event: { ...input, start: start.toISOString(), end: end.toISOString() }, note: "DEMO: event not created." };
    try {
      const res = await google.calendar({ version: "v3", auth: g.auth, ...apiOpts() }).events.insert({
        calendarId: "primary",
        conferenceDataVersion: input.meet ? 1 : 0,
        sendUpdates: input.guests.length ? "all" : "none",
        requestBody: {
          summary: input.title,
          start: { dateTime: start.toISOString(), timeZone: TZ },
          end: { dateTime: end.toISOString(), timeZone: TZ },
          attendees: input.guests.map((email) => ({ email })),
          ...(input.meet ? { conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
        },
      });
      return { demo: false, created: true, event: mapEvent(res.data, g.email), link: res.data.htmlLink };
    } catch (e) {
      throw toIntegrationError("Google Calendar", e);
    }
  },
};
