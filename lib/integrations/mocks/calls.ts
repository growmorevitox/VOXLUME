import type { CallRecord } from "@/lib/types";

const H = 3_600_000;

/** DEMO call log — fictional callers. */
export function demoCalls(now = new Date()): CallRecord[] {
  const c = (
    id: string,
    caller: string,
    number: string,
    hoursAgo: number,
    durationSec: number,
    intent: CallRecord["intent"],
    summary: string,
    missed = false,
  ): CallRecord => ({
    id,
    caller,
    number,
    startedAt: new Date(now.getTime() - hoursAgo * H).toISOString(),
    durationSec,
    intent,
    summary,
    missed,
  });
  return [
    c("demo-call-1", "Kavya — NovaGear Audio", "+91 98XXX 41220", 1.2, 184, "Brand Deal",
      "Wants a 60-sec integration in the October space series. Budget ₹1.2–1.5L. Asked for media kit and audience demographics. Prefers a call before Friday."),
    c("demo-call-2", "Unknown", "+91 140XX 00921", 2.5, 22, "Spam",
      "Automated loan offer. AI receptionist ended the call politely.", false),
    c("demo-call-3", "Mom", "+91 99XXX 10077", 4, 0, "Personal",
      "Missed call. No voicemail.", true),
    c("demo-call-4", "Arjun (Editor)", "+91 97XXX 55310", 6.3, 96, "Personal",
      "Rough cut v2 uploaded to Drive. Needs feedback on act two pacing by tonight."),
    c("demo-call-5", "Zephyr Learning", "+91 80XXX 77120", 26, 241, "Brand Deal",
      "EdTech app wants a dedicated video on 'space careers'. Asked about exclusivity and usage rights. Collected email for proposal."),
    c("demo-call-6", "Unknown", "+1 (415) XXX-0199", 30, 15, "Spam",
      "Robocall about 'channel verification'. Flagged as likely scam.", false),
    c("demo-call-7", "Riya (Sister)", "+91 98XXX 31211", 49, 0, "Personal", "Missed call.", true),
  ];
}
