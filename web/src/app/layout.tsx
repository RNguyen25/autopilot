import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DevTools } from "@/components/dev-tools";
import { DEV_TOOLS } from "@/lib/dev-tools";
import { DEFAULT_PALETTE, PALETTES, paletteBootScript } from "@/lib/palettes";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autopilot | Free time plans",
  description: "Make a plan for your next free block.",
  appleWebApp: { capable: true, title: "Autopilot", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#ffd60a" };

const defaultMode = PALETTES.find((palette) => palette.id === DEFAULT_PALETTE)?.mode ?? "light";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-palette={DEFAULT_PALETTE} data-mode={defaultMode} style={{ colorScheme: defaultMode }} className="h-full antialiased" suppressHydrationWarning>
      <head>
        {DEV_TOOLS && <script dangerouslySetInnerHTML={{ __html: paletteBootScript }} />}
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        {DEV_TOOLS && <DevTools />}
      </body>
    </html>
  );
}
