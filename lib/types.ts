export type OrbState = "idle" | "listening" | "thinking" | "speaking";

export interface ChannelInfo {
  id: string;
  title: string;
  handle: string;
  subscribers: number;
  videoCount: number;
  totalViews: number;
  description: string;
  avatarUrl?: string;
  bannerUrl?: string;
}

export interface DailyStat {
  date: string; // ISO yyyy-mm-dd
  views: number;
  watchHours: number;
  subscribersGained: number;
  subscribersLost: number;
  avgViewDurationSec: number;
}

export interface Video {
  id: string;
  title: string;
  publishedAt: string;
  durationSec: number;
  views: number;
  likes: number;
  comments: number;
  ctr: number | null; // impressions CTR % (not exposed by the public Analytics API → null when live)
  avgViewPct: number | null; // %
  hue: number; // for generated thumbnail
  thumbnail?: string;
  publishAt?: string;
  status: "public" | "scheduled" | "private";
}

export interface YtComment {
  id: string;
  videoId: string;
  videoTitle: string;
  author: string;
  text: string;
  likes: number;
  publishedAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  meetUrl?: string;
  location?: string;
  description?: string;
  attendees: string[];
}

export type CallIntent = "Brand Deal" | "Personal" | "Spam";

export interface CallRecord {
  id: string;
  externalId?: string;
  caller: string;
  number: string;
  startedAt: string;
  durationSec: number;
  summary: string;
  intent: CallIntent;
  missed: boolean;
}

export type Exchange = "NSE" | "BSE" | "US";

export interface Candle {
  t: string; // yyyy-mm-dd
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface WatchItem {
  ticker: string;
  exchange: Exchange;
  name: string;
}

export interface NewsItem {
  title: string;
  source: string;
  publishedAt: string;
}

export interface Memory {
  id: string;
  key: string;
  value: string;
  createdAt: string;
}

export type TaskSource = "meeting" | "conversation" | "manual";

export interface Task {
  id: string;
  title: string;
  dueAt?: string;
  done: boolean;
  source: TaskSource;
}

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface Approval {
  id: string;
  tool: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  status: ApprovalStatus;
  createdAt: string;
  decidedAt?: string;
}

export interface ActionLogEntry {
  id: string;
  tool: string;
  input: unknown;
  result: unknown;
  ok: boolean;
  createdAt: string;
}

/** Stored note-taker session (meetings table). */
export interface MeetingRecord {
  id: string;
  eventId?: string;
  botId: string;
  meetUrl?: string;
  status: "joining" | "in_call" | "done" | "failed";
  transcript?: string;
  summary?: string;
  decisions: string[];
  actionItems: { title: string; owner?: string; due?: string }[];
  updatedAt: string;
}

export interface MeetingNotes {
  eventId: string;
  botStatus: "idle" | "joining" | "in_call" | "done";
  summary?: string;
  decisions?: string[];
  actionItems?: { title: string; owner?: string; due?: string }[];
}
