import { seeded } from "@/lib/seeded";
import type { ChannelInfo, DailyStat, Video, YtComment } from "@/lib/types";

/** DEMO channel — fictional data used whenever Google isn't connected. */
export const demoChannel: ChannelInfo = {
  id: "UC-demo-beyond-the-unknown",
  title: "Beyond The Unknown",
  handle: "@beyondtheunknown",
  subscribers: 46_000,
  videoCount: 142,
  totalViews: 6_840_000,
  description: "Mysteries, space, lost history and the science behind the strange. New videos every Tuesday & Friday.",
};

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Daily analytics (default 180 days) with weekly seasonality and upload spikes. */
export function demoDailyStats(now = new Date(), days = 180): DailyStat[] {
  const rand = seeded(46000);
  const out: DailyStat[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY);
    const dow = d.getUTCDay();
    const trend = 1 + (days - 1 - i) * 0.0025; // slow growth
    const upload = dow === 2 || dow === 5 ? 1.55 : dow === 3 || dow === 6 ? 1.25 : 1;
    const base = 7600 * trend * upload * (0.85 + rand() * 0.3);
    const views = Math.round(base);
    const avd = Math.round(238 + rand() * 46);
    out.push({
      date: isoDay(d),
      views,
      watchHours: Math.round((views * avd) / 3600),
      subscribersGained: Math.round((views / 210) * (0.55 + rand() * 0.9) + rand() * 10),
      subscribersLost: Math.round(4 + rand() * 9),
      avgViewDurationSec: avd,
    });
  }
  return out;
}

const titles: [string, number][] = [
  ["The Signal From 1977 That Nobody Can Explain", 18],
  ["What NASA Found Under Antarctica's Ice", 205],
  ["The Lost City Beneath the Gulf of Khambhat", 32],
  ["Why the Voynich Manuscript Still Can't Be Read", 280],
  ["The Mystery of Roopkund — India's Skeleton Lake", 190],
  ["Oumuamua: Alien Probe or Cosmic Rock?", 230],
  ["The Tunguska Event, Explained in 12 Minutes", 12],
  ["5 Places on Earth Google Maps Blurs", 330],
];

export function demoVideos(now = new Date()): Video[] {
  const rand = seeded(1977);
  return titles.map(([title, hue], i) => {
    const ageDays = i * 3.5 + 1.2;
    const views = Math.round((i === 0 ? 38_000 : 52_000 + rand() * 210_000) / (i === 0 ? 1 : 1));
    return {
      id: `demo-vid-${i + 1}`,
      title,
      publishedAt: new Date(now.getTime() - ageDays * DAY).toISOString(),
      durationSec: Math.round(540 + rand() * 720),
      views,
      likes: Math.round(views * (0.035 + rand() * 0.02)),
      comments: Math.round(views * (0.003 + rand() * 0.003)),
      ctr: +(4.2 + rand() * 4.6).toFixed(1),
      avgViewPct: +(38 + rand() * 18).toFixed(1),
      hue,
      status: "public",
    };
  });
}

export function demoScheduled(now = new Date()): Video {
  return {
    id: "demo-sched-1",
    title: "The Dyatlov Pass Incident — New Evidence (2026)",
    publishedAt: new Date(now.getTime() + 1.6 * DAY).toISOString(),
    durationSec: 1088,
    views: 0,
    likes: 0,
    comments: 0,
    ctr: 0,
    avgViewPct: 0,
    hue: 200,
    status: "scheduled",
  };
}

export function demoComments(now = new Date()): YtComment[] {
  const v = demoVideos(now);
  const c = (i: number, vi: number, author: string, text: string, likes: number, hrs: number): YtComment => ({
    id: `demo-c-${i}`,
    videoId: v[vi].id,
    videoTitle: v[vi].title,
    author,
    text,
    likes,
    publishedAt: new Date(now.getTime() - hrs * 3_600_000).toISOString(),
  });
  return [
    c(1, 0, "Aarav Mehta", "Bhai the sound design in this one was insane 🔥 Can you do a part 2 on the Wow! signal?", 214, 2),
    c(2, 0, "Priya_Explores", "Is there any credible follow-up research since 2020? Would love sources in the description.", 88, 5),
    c(3, 2, "History Buff IN", "Finally someone covering Khambhat properly. Marine archaeology in India deserves more attention.", 156, 20),
    c(4, 1, "Rohan K", "Pls make a Hindi version of this video, my parents would love it", 61, 26),
    c(5, 4, "Sneha R.", "I trekked to Roopkund last year — the atmosphere there is unreal. Great research!", 342, 40),
    c(6, 1, "SkepticalSam", "Clickbait title, but the content was actually solid. Fair play.", 47, 52),
  ];
}

export const demoIdeas = [
  { title: "The Indian Ocean 'Gravity Hole' — What's Really Down There?", angle: "Science explainer with animated maps", score: 92 },
  { title: "Kuldhara: The Village That Vanished Overnight", angle: "Desi mystery + on-ground history", score: 88 },
  { title: "3 Radio Signals Scientists Still Can't Explain", angle: "Follow-up to your top performer (1977 signal)", score: 86 },
  { title: "Is Ram Setu Natural or Man-Made? The Evidence", angle: "Balanced, source-heavy breakdown", score: 81 },
  { title: "The Baghdad Battery: Ancient Tech or Myth?", angle: "Short-form friendly, strong thumbnail potential", score: 77 },
];

export const demoScript = {
  hooks: [
    "In 1977, a radio telescope in Ohio caught a signal so strong the astronomer wrote one word next to it — 'Wow!'. It has never been heard again.",
    "72 seconds. That's how long the loudest unexplained signal in history lasted. And we still don't know who — or what — sent it.",
    "Someone circled six characters on a printout in red ink. Those six characters are still the best evidence we have that we might not be alone.",
  ],
  titles: [
    "The 72-Second Signal Nobody Can Explain",
    "Wow! — The Signal That Never Came Back",
    "Did Aliens Call Earth in 1977?",
  ],
  description:
    "In August 1977, the Big Ear radio telescope recorded a 72-second burst from the direction of Sagittarius. Astronomer Jerry Ehman circled it and wrote 'Wow!'. In this video we break down what the signal was, every serious explanation since, and why it still matters.\n\n00:00 The printout\n01:40 What Big Ear heard\n05:10 The hydrogen line\n08:30 The comet theory\n12:00 What's next\n\nSources in pinned comment.",
  tags: ["wow signal", "seti", "space mystery", "aliens", "radio astronomy", "beyond the unknown", "unexplained"],
  thumbnailText: ["72 SECONDS.", "NEVER AGAIN.", "WOW!?"],
  outline: [
    "Cold open — the red-ink printout",
    "Context: how Big Ear worked and why 1420 MHz matters",
    "The six characters '6EQUJ5' decoded",
    "Explanations: comets, hydrogen clouds, interference — evidence for each",
    "2020s follow-up searches and what they found",
    "Close: why unanswered questions keep science honest + CTA",
  ],
};
