import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LIVE TIKTOK GAME STUDIO", template: "%s · LIVE TIKTOK GAME STUDIO" },
  description: "Gaming workspace for interactive LIVE sessions. Provider event access is enabled only after a supported integration is configured and verified.",
  applicationName: "LIVE TIKTOK GAME STUDIO",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#0a0d15", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi" suppressHydrationWarning><body className="antialiased">{children}</body></html>;
}
