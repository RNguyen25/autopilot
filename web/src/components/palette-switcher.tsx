"use client";

import { useSyncExternalStore } from "react";
import { Palette as PaletteIcon } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from "@/components/motion/popover-morph";
import { DEFAULT_PALETTE, PALETTES, PALETTE_STORAGE_KEY, applyPalette, isPaletteId, type PaletteId } from "@/lib/palettes";

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette"] });
  return () => observer.disconnect();
};

const readPalette = (): PaletteId => {
  const value = document.documentElement.dataset.palette;
  return isPaletteId(value) ? value : DEFAULT_PALETTE;
};

function Swatches({ colors, size = "sm" }: { colors: readonly string[]; size?: "sm" | "lg" }) {
  return (
    <span aria-hidden="true" className={size === "lg" ? "flex border-[3px] border-ink" : "flex"}>
      {colors.map((color) => (
        <span
          key={color}
          className={size === "lg" ? "h-8 flex-1 border-l-[3px] border-ink first:border-l-0" : "-ml-1 size-5 border-[2.5px] border-ink first:ml-0"}
          style={{ backgroundColor: color }}
        />
      ))}
    </span>
  );
}

/** Dev-only floating control for switching between the two themes. */
export function PaletteSwitcher() {
  const palette = useSyncExternalStore(subscribe, readPalette, () => DEFAULT_PALETTE);
  const active = PALETTES.find((item) => item.id === palette) ?? PALETTES[0];

  function choose(value: string) {
    if (!isPaletteId(value)) return;
    applyPalette(value);
    try { localStorage.setItem(PALETTE_STORAGE_KEY, value); } catch { /* storage unavailable */ }
  }

  return (
    <MorphPopover>
      <MorphPopoverTrigger>
        <Button variant="secondary" aria-label={`Theme: ${active.name}. Change theme`} className="brut-btn h-11 gap-2.5 pl-2.5 pr-3.5">
          <Swatches colors={active.swatches} />
          <span className="text-xs">{active.name}</span>
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent side="top" align="end" sideOffset={14} radius={0} shadow={false} className="dev-popover brut-pop w-[19rem] p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="disp text-2xl">Theme</p>
            <p className="mono mt-1 text-[10px]">Dev preview · saved in this browser</p>
          </div>
          <span className="dev-chip"><PaletteIcon className="size-3" aria-hidden="true" /> Dev</span>
        </div>
        <fieldset className="grid gap-4">
          <legend className="sr-only">Theme</legend>
          {PALETTES.map((item) => (
            <label key={item.id} className="theme-option">
              <input type="radio" name="palette" value={item.id} checked={item.id === palette} onChange={() => choose(item.id)} />
              <span>
                <span className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="disp text-xl">{item.name}</span>
                  <span className="mono text-[10px]">{item.swatches.length} colors</span>
                </span>
                <Swatches colors={item.swatches} size="lg" />
                <span className="mono mt-1.5 flex text-[9px] tabular-nums">
                  {item.swatches.map((color) => <span key={color} className="flex-1 text-center">{color.slice(1)}</span>)}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      </MorphPopoverContent>
    </MorphPopover>
  );
}
