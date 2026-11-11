export type Palette = {
  id: string;
  name: string;
  mode: "light" | "dark";
  /** The source colors, in the order they were specified. */
  swatches: readonly string[];
  /** The color that represents the palette in the switcher. */
  signature: string;
};

export const PALETTES = [
  // The reference palette: hot-sauce red, yolk yellow, teal, bubblegum, ink and cream.
  { id: "volcan", name: "Volcán", mode: "light", swatches: ["#ff4b1f", "#ffd60a", "#00a6a6", "#ff7bac", "#111111", "#fff8e7"], signature: "#ff4b1f" },
  // Space-cadet ink, jade, earth yellow, peach and orchid.
  { id: "jacaranda", name: "Jacaranda", mode: "light", swatches: ["#2d3047", "#419d78", "#e0a458", "#ffdbb5", "#c04abc"], signature: "#c04abc" },
] as const satisfies readonly Palette[];

export type PaletteId = (typeof PALETTES)[number]["id"];

export const DEFAULT_PALETTE: PaletteId = "volcan";
export const PALETTE_STORAGE_KEY = "autopilot-palette";

export const isPaletteId = (value: unknown): value is PaletteId =>
  typeof value === "string" && PALETTES.some((palette) => palette.id === value);

export function applyPalette(id: PaletteId) {
  const palette = PALETTES.find((item) => item.id === id) ?? PALETTES[0];
  const root = document.documentElement;
  root.dataset.palette = palette.id;
  root.dataset.mode = palette.mode;
  root.style.colorScheme = palette.mode;
}

/**
 * Runs before hydration so a stored palette paints on the first frame.
 * Only used while the dev palette switcher is enabled. `?palette=<id>` in the URL picks one too.
 * Unknown stored ids (from the retired palettes) are ignored, so the default applies.
 */
export const paletteBootScript = `try{var k=${JSON.stringify(PALETTE_STORAGE_KEY)};var m=${JSON.stringify(Object.fromEntries(PALETTES.map((p) => [p.id, p.mode])))};var h=function(x){return !!x&&Object.prototype.hasOwnProperty.call(m,x)};var q=new URLSearchParams(location.search).get("palette");if(h(q))localStorage.setItem(k,q);var p=localStorage.getItem(k);if(h(p)){var r=document.documentElement;r.dataset.palette=p;r.dataset.mode=m[p];r.style.colorScheme=m[p];}}catch(e){}`;
