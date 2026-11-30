import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { SettingsView } from "@/components/modules/settings/SettingsView";
import { envPresence, mask } from "@/lib/integrations/status";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" sub="Integrations · voice · safety" />
      <SettingsView env={envPresence()} voiceIdMasked={mask(process.env.ELEVENLABS_VOICE_ID)} />
    </>
  );
}
