import type { Approval, Memory, Task } from "@/lib/types";

const now = () => Date.now();
const H = 3_600_000;

export const demoMemories = (): Memory[] => [
  { id: "m1", key: "Name", value: "Creator prefers to be called 'Boss' in casual chats", createdAt: new Date(now() - 40 * 24 * H).toISOString() },
  { id: "m2", key: "Channel", value: "Beyond The Unknown — mysteries, space & lost history", createdAt: new Date(now() - 40 * 24 * H).toISOString() },
  { id: "m3", key: "Niche", value: "Science-backed mystery explainers, Indian + global topics", createdAt: new Date(now() - 30 * 24 * H).toISOString() },
  { id: "m4", key: "Upload days", value: "Tuesday and Friday, 5:30 PM IST", createdAt: new Date(now() - 22 * 24 * H).toISOString() },
  { id: "m5", key: "Likes", value: "Filter coffee, synthwave while editing, cricket on weekends", createdAt: new Date(now() - 10 * 24 * H).toISOString() },
  { id: "m6", key: "Voice", value: "Short replies, Hinglish okay, no long lectures", createdAt: new Date(now() - 3 * 24 * H).toISOString() },
];

export const demoTasks = (): Task[] => [
  { id: "t1", title: "Send timestamped trim notes to editor", dueAt: new Date(now() + 5 * H).toISOString(), done: false, source: "meeting" },
  { id: "t2", title: "Purchase licence for 'Glacier' track", dueAt: new Date(now() + 26 * H).toISOString(), done: false, source: "meeting" },
  { id: "t3", title: "Share media kit with NovaGear", dueAt: new Date(now() + 20 * H).toISOString(), done: false, source: "conversation" },
  { id: "t4", title: "Research sources for Kuldhara video", dueAt: new Date(now() + 72 * H).toISOString(), done: false, source: "manual" },
  { id: "t5", title: "Reply to top 10 comments on Wow! signal video", done: true, source: "manual" },
];

export const demoApprovals = (): Approval[] => [
  {
    id: "a1",
    tool: "post_comment_reply",
    title: "Reply to Aarav Mehta",
    summary: "On “The Signal From 1977 That Nobody Can Explain”",
    payload: { commentId: "demo-c-1", text: "Thanks bhai! 🙏 Part 2 on the Wow! signal follow-ups is already in the script lab — stay tuned." },
    status: "pending",
    createdAt: new Date(now() - 0.4 * H).toISOString(),
  },
  {
    id: "a2",
    tool: "create_event",
    title: "Create event with guest",
    summary: "Follow-up with NovaGear Audio · Fri 3:00 PM IST · 1 guest",
    payload: { title: "NovaGear follow-up", start: "Fri 15:00 IST", guests: ["partnerships@novagear.example"] },
    status: "pending",
    createdAt: new Date(now() - 1.1 * H).toISOString(),
  },
];
