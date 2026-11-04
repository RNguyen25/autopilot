"use client";

import { useSyncExternalStore } from "react";
import { Palette as PaletteIcon } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { ColorSelector, ColorSelectorItem, ColorSelectorLabel, ColorSelectorList } from "@/components/motion/color-selector";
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

/** Dev-only floating control for previewing every color palette. */
export function PaletteSwitcher() {
  const palette = useSyncExternalStore(subscribe, readPalette, () => DEFAULT_PALETTE);
  const active = PALETTES.find((item) => item.id === palette) ?? PALETTES[0];

  function choose(value: string) {
    if (!isPaletteId(value)) return;
    applyPalette(value);
    try { localStorage.setItem(PALETTE_STORAGE_KEY, value); } catch { /* storage unavailable */ }
  }

  function cycle(step: number) {
    const index = PALETTES.findIndex((item) => item.id === palette);
    choose(PALETTES[(index + step + PALETTES.length) % PALETTES.length].id);
  }

  return (
    <MorphPopover>
      <MorphPopoverTrigger>
        <Button
          variant="secondary"
          aria-label={`Color palette: ${active.name}. Change palette`}
          className="h-11 gap-2 rounded-md pl-2.5 pr-3.5 shadow-lg shadow-black/10 backdrop-blur"
        >
          <span aria-hidden="true" className="flex -space-x-1.5">
            {active.swatches.map((color) => (
              <span key={color} className="size-5 rounded-[3px] border-2 border-card ring-1 ring-foreground/15" style={{ backgroundColor: color }} />
            ))}
          </span>
          <span className="text-xs font-semibold">{active.name}</span>
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent side="top" align="end" sideOffset={10} radius={8} className="dev-popover w-[18.5rem] border border-border bg-popover p-4 text-popover-foreground">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Color palette</p>
            <p className="text-xs text-muted-foreground">Dev preview · saved in this browser</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <PaletteIcon className="size-3" aria-hidden="true" /> Dev
          </span>
        </div>
        <ColorSelector value={palette} onValueChange={choose} name="palette">
          <ColorSelectorLabel className="sr-only">Palette</ColorSelectorLabel>
          <ColorSelectorList className="grid grid-cols-5 justify-items-center gap-2">
            {PALETTES.map((item) => (
              <ColorSelectorItem key={item.id} value={item.id} color={item.signature} label={item.name} />
            ))}
          </ColorSelectorList>
        </ColorSelector>
        <div className="mt-3 rounded-md border border-border bg-background p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">{active.name}</span>
            <span className="text-[11px] text-muted-foreground">{active.mode} mode</span>
          </div>
          <div className="flex overflow-hidden rounded-sm border border-border">
            {active.swatches.map((color) => (
              <span key={color} className="h-9 flex-1" style={{ backgroundColor: color }} title={color} />
            ))}
          </div>
          <div className="mt-1.5 flex text-[9.5px] uppercase tabular-nums text-muted-foreground">
            {active.swatches.map((color) => (
              <span key={color} className="flex-1 text-center">{color.slice(1)}</span>
            ))}
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <Button variant="outline" size="sm" className="flex-1 rounded-md" onClick={() => cycle(-1)}>Previous</Button>
          <Button variant="outline" size="sm" className="flex-1 rounded-md" onClick={() => cycle(1)}>Next</Button>
        </div>
      </MorphPopoverContent>
    </MorphPopover>
  );
}
