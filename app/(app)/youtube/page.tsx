import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { YouTubeView } from "@/components/modules/youtube/YouTubeView";

export const metadata: Metadata = { title: "YouTube" };

export default function YouTubePage() {
  return (
    <>
      <PageHeader title="YouTube" sub="Analytics · ideas · scripts · comments · uploads" />
      <YouTubeView />
    </>
  );
}
