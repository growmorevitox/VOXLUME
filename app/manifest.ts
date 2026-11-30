import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/core",
    name: "VOXLUME — AI Command Center",
    short_name: "VOXLUME",
    description: "Voice-first AI assistant for creators: YouTube, meetings, calls, research and tasks.",
    start_url: "/core",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#060912",
    theme_color: "#060912",
    categories: ["productivity", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "Talk to VOXLUME", url: "/core?listen=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "YouTube", url: "/youtube" },
      { name: "Tasks & briefing", url: "/tasks" },
    ],
  };
}
