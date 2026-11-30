import type { Metadata } from "next";
import { PageHeader } from "@/components/modules/shared";
import { MemoryView } from "@/components/modules/memory/MemoryView";

export const metadata: Metadata = { title: "Memory" };

export default function MemoryPage() {
  return (
    <>
      <PageHeader title="Memory" sub="What VOXLUME remembers about you" />
      <MemoryView />
    </>
  );
}
