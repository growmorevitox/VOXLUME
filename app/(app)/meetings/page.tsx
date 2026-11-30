import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { MeetingsView } from "@/components/modules/meetings/MeetingsView";

export const metadata: Metadata = { title: "Meetings" };

export default function MeetingsPage() {
  return (
    <>
      <PageHeader title="Meetings" sub="Google Calendar · AI note-taker" />
      <MeetingsView />
    </>
  );
}
