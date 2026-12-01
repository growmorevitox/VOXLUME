import { Suspense } from "react";
import { connection } from "next/server";
import { HudBackground } from "@/components/voxlume/HudBackground";
import { HudBar } from "@/components/voxlume/HudBar";
import { MobileNav } from "@/components/voxlume/MobileNav";
import { NavRail } from "@/components/voxlume/NavRail";
import { RouteStreak } from "@/components/voxlume/RouteStreak";
import { Toaster } from "@/components/voxlume/Toaster";
import { VoxlumeCore } from "@/components/voxlume/VoxlumeCore";
import { Wordmark } from "@/components/voxlume/Wordmark";
import { integrationModes } from "@/lib/integrations/status";
import { auth, googleAuthConfigured } from "@/auth";
import { isAdmin } from "@/app/actions/auth";
import { loadRuntimeConfig } from "@/lib/server/runtime-config";
import { ModesProvider, OwnerProvider, VoxlumeProvider } from "@/lib/store/voxlume-store";
import { VoiceProvider } from "@/lib/voice/voice-context";

/** Static boot screen — shown while the per-request shell streams in. */
function Boot() {
  return (
    <>
      <HudBackground />
      <div className="relative z-10 grid min-h-dvh place-items-center">
        <div className="flex flex-col items-center gap-4">
          <VoxlumeCore state="thinking" size={180} />
          <Wordmark size="lg" active tagline className="items-center" />
        </div>
      </div>
    </>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  await connection(); // time-relative data + env-based modes → render per request
  await loadRuntimeConfig(); // API keys saved from Settings
  const modes = integrationModes(); // booleans only — never secret values
  const session = googleAuthConfigured() ? await auth() : null;
  const admin = await isAdmin();
  const owner = session?.user
    ? { name: session.user.name, email: session.user.email, image: session.user.image, scopes: session.scopes ?? [], admin, google: true }
    : { name: "Admin", email: null, image: null, scopes: [], admin, google: false };
  return (
    <ModesProvider modes={modes}>
      <OwnerProvider owner={owner}>
      <VoxlumeProvider>
        <VoiceProvider>
        <HudBackground />
        <NavRail />
        <div className="relative z-10 flex min-h-dvh flex-col md:pl-[76px]">
          <HudBar />
          <main className="flex-1 px-3 pt-4 pb-32 sm:px-6 md:pb-10">{children}</main>
        </div>
        <MobileNav />
        <RouteStreak />
        <Toaster />
        </VoiceProvider>
      </VoxlumeProvider>
      </OwnerProvider>
    </ModesProvider>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Boot />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
