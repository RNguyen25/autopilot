import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autopilot | Free time plans",
  description: "Make a plan for your next free block.",
  appleWebApp: { capable: true, title: "Autopilot", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#f8f7f5" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
