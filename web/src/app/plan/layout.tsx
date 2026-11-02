import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Plan your time | Autopilot",
  description: "Pick a pace, set a time, and get a plan you can lock, edit or swap.",
};

export default function PlanLayout({ children }: { children: ReactNode }) {
  return children;
}
