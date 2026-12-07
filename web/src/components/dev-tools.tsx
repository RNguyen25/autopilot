"use client";

import { DevAiPanel } from "@/components/dev-ai-panel";
import { PaletteSwitcher } from "@/components/palette-switcher";

/** Dev-only controls, stacked in the bottom-right corner. */
export function DevTools() {
  return (
    <div className="dev-tools fixed bottom-5 right-5 z-[95] flex flex-col items-end gap-2">
      <DevAiPanel />
      <PaletteSwitcher />
    </div>
  );
}
