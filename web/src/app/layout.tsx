import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { DevTools } from "@/components/dev-tools";
import { PixelDesktop, pixelSkinCss } from "@/components/pixel/pixel-desktop";
import { DEV_TOOLS } from "@/lib/dev-tools";
import { DEFAULT_PALETTE, PALETTES, paletteBootScript } from "@/lib/palettes";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autopilot | Free time plans",
  description: "Make a plan for your next free block.",
  appleWebApp: { capable: true, title: "Autopilot", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#eee5e9" };

const defaultMode = PALETTES.find((palette) => palette.id === DEFAULT_PALETTE)?.mode ?? "light";

// Pixel display face for the Pilot 95 skin (SIL OFL, see fonts/PixelifySans-OFL.txt). Only downloaded when used.
const pixelFont = localFont({
  src: "./fonts/pixelify-sans-latin.woff2",
  weight: "400 700",
  variable: "--font-pixel",
  display: "swap",
  preload: false,
  fallback: ["Tahoma", "Verdana", "sans-serif"],
});

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-palette={DEFAULT_PALETTE} data-mode={defaultMode} style={{ colorScheme: defaultMode }} className={`${pixelFont.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {DEV_TOOLS && <script dangerouslySetInnerHTML={{ __html: paletteBootScript }} />}
        <style dangerouslySetInnerHTML={{ __html: pixelSkinCss }} />
      </head>
      <body className="min-h-full flex flex-col">
        <PixelDesktop />
        {children}
        {DEV_TOOLS && <DevTools />}
      </body>
    </html>
  );
}
