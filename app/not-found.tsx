import Link from "next/link";
import { HudBackground } from "@/components/voxlume/HudBackground";
import { VoxlumeCore } from "@/components/voxlume/VoxlumeCore";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 text-center">
      <HudBackground />
      <div className="relative z-10">
        <div className="flex justify-center">
          <VoxlumeCore state="idle" size={140} />
        </div>
        <p className="mt-3 font-mono text-[11px] tracking-[0.3em] text-u-muted">ERROR 404</p>
        <h1 className="mt-1 font-display text-2xl text-white">Signal lost</h1>
        <p className="mt-2 text-sm text-u-muted">That page doesn&apos;t exist.</p>
        <Link href="/core" className="mt-5 inline-block rounded-full bg-signature px-5 py-2.5 font-grotesk text-sm font-bold text-ink">
          Back to VOXLUME
        </Link>
      </div>
    </main>
  );
}
