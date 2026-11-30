import { Suspense } from "react";
import type { Metadata } from "next";
import { CoreView } from "@/components/modules/core/CoreView";

export const metadata: Metadata = { title: "Core" };

export default function CorePage() {
  return (
    <Suspense>
      <CoreView />
    </Suspense>
  );
}
