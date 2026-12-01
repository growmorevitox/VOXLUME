import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { SettingsView } from "@/components/modules/settings/SettingsView";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" sub="API keys · integrations · voice · safety" />
      <SettingsView />
    </>
  );
}
