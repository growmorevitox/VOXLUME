import { ImageResponse } from "next/og";
import { ICON_SVG } from "@/lib/brand/icon-svg";

/**
 * App icons, generated from one SVG source (keeps the repo free of binary files).
 *   /pwa/icon.svg  /pwa/icon-192.png  /pwa/icon-512.png  /pwa/maskable-512.png  /pwa/apple-touch-icon.png
 */
const SIZES: Record<string, { size: number; pad: number }> = {
  "icon-192.png": { size: 192, pad: 0 },
  "icon-512.png": { size: 512, pad: 0 },
  "maskable-512.png": { size: 512, pad: 0.1 }, // keep the orb inside the 80% safe zone
  "apple-touch-icon.png": { size: 180, pad: 0 },
};

const CACHE = { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" };

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (name === "icon.svg") return new Response(ICON_SVG, { headers: { "Content-Type": "image/svg+xml", ...CACHE } });
  const spec = SIZES[name];
  if (!spec) return new Response("Not found", { status: 404 });
  const inner = Math.round(spec.size * (1 - spec.pad * 2));
  const src = `data:image/svg+xml;base64,${Buffer.from(ICON_SVG).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#060912" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- rendered by next/og, not the browser */}
        <img src={src} width={inner} height={inner} alt="" />
      </div>
    ),
    { width: spec.size, height: spec.size, headers: CACHE },
  );
}
