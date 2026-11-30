import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk, Unbounded } from "next/font/google";
import { PwaRegister } from "@/components/voxlume/PwaRegister";
import "./globals.css";

const unbounded = Unbounded({ variable: "--font-unbounded", weight: ["800"], subsets: ["latin"] });
const grotesk = Space_Grotesk({ variable: "--font-grotesk", weight: ["500", "700"], subsets: ["latin"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "VOXLUME", template: "%s · VOXLUME" },
  description: "VOXLUME — personal voice-first AI command center for creators.",
  applicationName: "VOXLUME",
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "VOXLUME", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#060912",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${unbounded.variable} ${grotesk.variable} ${inter.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans text-foreground">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
