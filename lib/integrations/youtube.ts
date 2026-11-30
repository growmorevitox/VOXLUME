import "server-only";
import { google, type youtube_v3 } from "googleapis";
import { apiOpts, googleCtx, googleRoot, type GoogleCtx } from "@/lib/google/client";
import { hasScope, UPLOAD_SCOPE } from "@/lib/google/scopes";
import { cached, invalidate } from "@/lib/server/cache";
import { hashString } from "@/lib/seeded";
import type { ChannelInfo, DailyStat, Video, YtComment } from "@/lib/types";
import { IntegrationError, toIntegrationError } from "./errors";
import { demoChannel, demoComments, demoDailyStats, demoIdeas, demoScheduled, demoScript, demoVideos } from "./mocks/youtube";

/**
 * YouTube adapter (Data API v3 + Analytics API v2 via googleapis).
 * Every function returns `{ demo, ... }`: live data when Google is configured
 * and the owner is signed in, the DEMO channel otherwise.
 */
const TEN_MIN = 10 * 60_000;
const istDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const daysAgo = (n: number) => istDate(new Date(Date.now() - n * 86_400_000));

/** ISO-8601 duration (PT1H2M3S) → seconds. */
const parseDuration = (iso?: string | null) => {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso ?? "");
  return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0) : 0;
};

async function live<T>(fn: (g: GoogleCtx) => Promise<T>): Promise<T | null> {
  const g = await googleCtx();
  if (!g) return null;
  try {
    return await fn(g);
  } catch (e) {
    throw toIntegrationError("YouTube", e);
  }
}

const yt = (g: GoogleCtx) => google.youtube({ version: "v3", auth: g.auth, ...apiOpts() });
const yta = (g: GoogleCtx) => google.youtubeAnalytics({ version: "v2", auth: g.auth, ...apiOpts() });

async function myChannel(g: GoogleCtx) {
  return cached(`yt:${g.email}:channel`, TEN_MIN, async () => {
    const r = await yt(g).channels.list({ part: ["snippet", "statistics", "brandingSettings", "contentDetails"], mine: true });
    const c = r.data.items?.[0];
    if (!c) throw new IntegrationError("YouTube", 404, "upstream", "YouTube: no channel found on this Google account.");
    const info: ChannelInfo = {
      id: c.id!,
      title: c.snippet?.title ?? "My channel",
      handle: c.snippet?.customUrl ? (c.snippet.customUrl.startsWith("@") ? c.snippet.customUrl : `@${c.snippet.customUrl}`) : (c.id ?? ""),
      subscribers: Number(c.statistics?.subscriberCount ?? 0),
      videoCount: Number(c.statistics?.videoCount ?? 0),
      totalViews: Number(c.statistics?.viewCount ?? 0),
      description: c.snippet?.description ?? "",
      avatarUrl: c.snippet?.thumbnails?.high?.url ?? c.snippet?.thumbnails?.default?.url ?? undefined,
      bannerUrl: c.brandingSettings?.image?.bannerExternalUrl ? `${c.brandingSettings.image.bannerExternalUrl}=w1600` : undefined,
    };
    return { info, uploads: c.contentDetails?.relatedPlaylists?.uploads ?? null };
  });
}

function mapVideo(v: youtube_v3.Schema$Video, retention?: number): Video {
  const publishAt = v.status?.publishAt ?? undefined;
  const scheduled = v.status?.privacyStatus === "private" && publishAt && new Date(publishAt) > new Date();
  return {
    id: v.id!,
    title: v.snippet?.title ?? "(untitled)",
    publishedAt: (scheduled ? publishAt : v.snippet?.publishedAt) ?? new Date().toISOString(),
    durationSec: parseDuration(v.contentDetails?.duration),
    views: Number(v.statistics?.viewCount ?? 0),
    likes: Number(v.statistics?.likeCount ?? 0),
    comments: Number(v.statistics?.commentCount ?? 0),
    ctr: null,
    avgViewPct: retention ?? null,
    hue: hashString(v.id ?? "") % 360,
    thumbnail: v.snippet?.thumbnails?.medium?.url ?? v.snippet?.thumbnails?.default?.url ?? undefined,
    status: scheduled ? "scheduled" : ((v.status?.privacyStatus as Video["status"]) ?? "public"),
    publishAt,
  };
}

export const youtube = {
  async channelStats() {
    const r = await live(async (g) => (await myChannel(g)).info);
    return r ? { demo: false, channel: r } : { demo: true, channel: demoChannel };
  },

  /** Daily rows for the last `days` days (cached 10 min). */
  async daily(days = 180): Promise<{ demo: boolean; daily: DailyStat[] }> {
    const r = await live((g) =>
      cached(`yt:${g.email}:daily:${days}:${daysAgo(0)}`, TEN_MIN, async () => {
        const res = await yta(g).reports.query({
          ids: "channel==MINE",
          startDate: daysAgo(days),
          endDate: daysAgo(0),
          metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost,averageViewDuration",
          dimensions: "day",
          sort: "day",
        });
        return (res.data.rows ?? []).map(
          ([date, views, minutes, gained, lost, avd]): DailyStat => ({
            date: String(date),
            views: Number(views),
            watchHours: Math.round(Number(minutes) / 60),
            subscribersGained: Number(gained),
            subscribersLost: Number(lost),
            avgViewDurationSec: Number(avd),
          }),
        );
      }),
    );
    return r ? { demo: false, daily: r } : { demo: true, daily: demoDailyStats(new Date(), days) };
  },

  /** Watch hours over the last 365 days (monetization progress). */
  async yearWatchHours() {
    const r = await live((g) =>
      cached(`yt:${g.email}:year:${daysAgo(0)}`, TEN_MIN, async () => {
        const res = await yta(g).reports.query({ ids: "channel==MINE", startDate: daysAgo(365), endDate: daysAgo(0), metrics: "estimatedMinutesWatched" });
        return Math.round(Number(res.data.rows?.[0]?.[0] ?? 0) / 60);
      }),
    );
    if (r != null) return { demo: false, hours: r };
    const d = demoDailyStats(new Date(), 180);
    return { demo: true, hours: Math.round((d.reduce((s, x) => s + x.watchHours, 0) / d.length) * 365) };
  },

  async analytics(rangeDays: number) {
    const { demo, daily } = await this.daily(Math.max(rangeDays, 7));
    const cur = daily.slice(-rangeDays);
    const sum = (k: "views" | "watchHours") => cur.reduce((s, d) => s + d[k], 0);
    return {
      demo,
      rangeDays,
      views: sum("views"),
      watchHours: sum("watchHours"),
      netSubscribers: cur.reduce((s, d) => s + d.subscribersGained - d.subscribersLost, 0),
      avgViewDurationSec: cur.length ? Math.round(cur.reduce((s, d) => s + d.avgViewDurationSec, 0) / cur.length) : 0,
      bestDay: cur.length ? cur.reduce((a, b) => (b.views > a.views ? b : a)) : null,
    };
  },

  async recentVideos(limit = 8) {
    const r = await live((g) =>
      cached(`yt:${g.email}:videos:${limit}`, 5 * 60_000, async () => {
        const { uploads } = await myChannel(g);
        if (!uploads) return { videos: [], scheduled: [] };
        const pl = await yt(g).playlistItems.list({ part: ["contentDetails"], playlistId: uploads, maxResults: Math.min(50, limit + 5) });
        const ids = (pl.data.items ?? []).map((i) => i.contentDetails?.videoId).filter((x): x is string => Boolean(x));
        if (!ids.length) return { videos: [], scheduled: [] };
        const vs = await yt(g).videos.list({ part: ["snippet", "statistics", "contentDetails", "status"], id: ids });
        // Per-video retention (average % viewed), last 90 days.
        const retention = new Map<string, number>();
        try {
          const a = await yta(g).reports.query({
            ids: "channel==MINE",
            startDate: daysAgo(90),
            endDate: daysAgo(0),
            metrics: "averageViewPercentage",
            dimensions: "video",
            filters: `video==${ids.join(",")}`,
          });
          for (const [id, pct] of a.data.rows ?? []) retention.set(String(id), Math.round(Number(pct) * 10) / 10);
        } catch {
          /* retention is optional */
        }
        const all = (vs.data.items ?? []).map((v) => mapVideo(v, retention.get(v.id!)));
        return {
          videos: all.filter((v) => v.status !== "scheduled").slice(0, limit),
          scheduled: all.filter((v) => v.status === "scheduled"),
        };
      }),
    );
    return r ? { demo: false, ...r } : { demo: true, videos: demoVideos().slice(0, limit), scheduled: [demoScheduled()] };
  },

  async comments(videoId?: string) {
    const r = await live(async (g) => {
      const { info } = await myChannel(g);
      const res = await yt(g).commentThreads.list({
        part: ["snippet"],
        ...(videoId ? { videoId } : { allThreadsRelatedToChannelId: info.id }),
        maxResults: 20,
        order: "time",
        textFormat: "plainText",
      });
      const items = res.data.items ?? [];
      const ids = [...new Set(items.map((t) => t.snippet?.videoId).filter(Boolean))] as string[];
      const titles = new Map<string, string>();
      if (ids.length) {
        const vs = await yt(g).videos.list({ part: ["snippet"], id: ids });
        for (const v of vs.data.items ?? []) titles.set(v.id!, v.snippet?.title ?? "");
      }
      return items.map((t): YtComment => {
        const c = t.snippet?.topLevelComment?.snippet;
        return {
          id: t.snippet?.topLevelComment?.id ?? t.id!, // replies attach to the top-level comment id
          videoId: t.snippet?.videoId ?? "",
          videoTitle: titles.get(t.snippet?.videoId ?? "") ?? "",
          author: c?.authorDisplayName ?? "Viewer",
          text: c?.textDisplay ?? "",
          likes: Number(c?.likeCount ?? 0),
          publishedAt: c?.publishedAt ?? new Date().toISOString(),
        };
      });
    });
    if (r) return { demo: false, comments: r };
    const all = demoComments();
    return { demo: true, comments: videoId ? all.filter((c) => c.videoId === videoId) : all };
  },

  demoIdeas: () => demoIdeas,
  demoScript: () => demoScript,

  /** Publish a reply (owner-approved). Scope: youtube.force-ssl. */
  async postReply(commentId: string, text: string) {
    const r = await live(async (g) => {
      const res = await yt(g).comments.insert({ part: ["snippet"], requestBody: { snippet: { parentId: commentId, textOriginal: text } } });
      return { posted: true, replyId: res.data.id, commentId };
    });
    return r ? { demo: false, ...r } : { demo: true, posted: false, commentId, text, note: "DEMO: reply not posted." };
  },

  /**
   * Owner-approved upload: create a resumable upload session. The browser then
   * PUTs the file bytes straight to Google (no large bodies through our server).
   */
  async createUploadSession(meta: {
    title: string;
    description: string;
    tags: string[];
    date: string;
    time: string;
    visibility: "public" | "unlisted" | "private";
    fileType?: string;
    fileSize?: number;
  }) {
    const g = await googleCtx();
    if (!g) return { demo: true, scheduled: false, note: "DEMO: nothing uploaded. Connect Google with Allow Uploads." };
    if (!hasScope(g.scopes, UPLOAD_SCOPE))
      throw new IntegrationError("YouTube", 403, "scope", "YouTube: upload permission not granted — enable Allow Uploads in Settings and approve Google's consent screen.");
    const publishAt = new Date(`${meta.date}T${meta.time}:00+05:30`);
    if (Number.isNaN(publishAt.getTime())) throw new IntegrationError("YouTube", 400, "upstream", "Invalid publish date/time.");
    const scheduleIt = meta.visibility === "public" && publishAt.getTime() > Date.now() + 15 * 60_000;
    const at = g.auth.credentials.access_token!;
    const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";
    let res: Response;
    try {
      res = await fetch(`${googleRoot() ?? "https://www.googleapis.com"}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${at}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": meta.fileType || "video/*",
          ...(meta.fileSize ? { "X-Upload-Content-Length": String(meta.fileSize) } : {}),
          Origin: origin, // enables CORS for the browser's PUT to the session URL
        },
        body: JSON.stringify({
          snippet: { title: meta.title, description: meta.description, tags: meta.tags, categoryId: "27" },
          status: {
            privacyStatus: scheduleIt ? "private" : meta.visibility,
            ...(scheduleIt ? { publishAt: publishAt.toISOString() } : {}),
            selfDeclaredMadeForKids: false,
          },
        }),
      });
    } catch (e) {
      throw toIntegrationError("YouTube", e);
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw toIntegrationError("YouTube", { status: res.status, response: { status: res.status, data: body } });
    }
    invalidate(`yt:${g.email}:videos`);
    return {
      demo: false,
      uploadUrl: res.headers.get("location"),
      publishAt: scheduleIt ? publishAt.toISOString() : null,
      visibility: meta.visibility,
    };
  },
};
