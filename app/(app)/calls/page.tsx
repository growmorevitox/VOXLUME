import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { CallsView } from "@/components/modules/calls/CallsView";

export const metadata: Metadata = { title: "Calls" };

export default function CallsPage() {
  return (
    <>
      <PageHeader title="Calls" sub="AI receptionist · call log · Twilio + Vapi" />
      <CallsView />
    </>
  );
}
