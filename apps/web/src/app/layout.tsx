import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppearanceSync } from "@/components/appearance-sync";
import { APPEARANCE_BOOT_SCRIPT } from "@/lib/appearance";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Home", template: "%s · Home" },
  description: "One entrance for the home apps.",
  icons: [{ rel: "icon", url: "/icon.svg", type: "image/svg+xml" }],
  // Pages here carry a return address or a password link: never hand them to another site.
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The boot script sets the theme class and text size before React loads: not a mismatch.
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script of ours, with no input in it */}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <AppearanceSync />
        {children}
      </body>
    </html>
  );
}
