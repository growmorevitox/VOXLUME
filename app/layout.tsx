import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { PwaRegister } from "@/components/voxlume/PwaRegister";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", weight: ["400", "500", "600", "700", "800"], subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "VOXLUME", template: "%s · VOXLUME" },
  description: "VOXLUME — personal voice-first AI command center for creators.",
  applicationName: "VOXLUME",
  icons: {
    icon: [{ url: "/pwa/icon.svg", type: "image/svg+xml" }, { url: "/pwa/icon-192.png", sizes: "192x192" }],
    apple: [{ url: "/pwa/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "VOXLUME", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#f6f5f8",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans text-foreground">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
