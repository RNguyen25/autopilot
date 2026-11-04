export type Palette = {
  id: string;
  name: string;
  mode: "light" | "dark";
  /** The five source colors, in the order they were specified. */
  swatches: readonly [string, string, string, string, string];
  /** The color that represents the palette in the switcher. */
  signature: string;
};

export const PALETTES = [
  { id: "ember", name: "Ember", mode: "light", swatches: ["#000000", "#92dce5", "#eee5e9", "#7c7c7c", "#d64933"], signature: "#d64933" },
  { id: "fern", name: "Fern", mode: "dark", swatches: ["#243010", "#87a330", "#a1c349", "#cad593", "#2a3c24"], signature: "#a1c349" },
  { id: "sunset", name: "Sunset", mode: "light", swatches: ["#780116", "#f7b538", "#db7c26", "#d8572a", "#c32f27"], signature: "#f7b538" },
  { id: "mint", name: "Mint", mode: "light", swatches: ["#423b0b", "#b5fed9", "#98cbb4", "#7ba098", "#474935"], signature: "#98cbb4" },
  { id: "dusk", name: "Dusk", mode: "dark", swatches: ["#090c08", "#474056", "#757083", "#8a95a5", "#b9c6ae"], signature: "#757083" },
  { id: "plum", name: "Plum", mode: "light", swatches: ["#ceb992", "#73937e", "#585563", "#5b2e48", "#471323"], signature: "#5b2e48" },
  { id: "neon", name: "Neon", mode: "dark", swatches: ["#f2ff49", "#ff4242", "#fb62f6", "#645dd7", "#b3fffc"], signature: "#f2ff49" },
  { id: "rosewood", name: "Rosewood", mode: "light", swatches: ["#151e3f", "#030027", "#f2f3d9", "#dc9e82", "#c16e70"], signature: "#c16e70" },
  { id: "harbor", name: "Harbor", mode: "light", swatches: ["#084c61", "#db504a", "#e3b505", "#4f6d7a", "#56a3a6"], signature: "#084c61" },
  { id: "orchid", name: "Orchid", mode: "dark", swatches: ["#001514", "#c2d076", "#ffe1ea", "#ffa0fd", "#e952de"], signature: "#e952de" },
  // curve.fi 2022–2024: grey boxes with hard shadows, blue buttons, wireframe hero band.
  { id: "curve", name: "Curve", mode: "light", swatches: ["#f2f2f2", "#d9d9d9", "#1763fd", "#153c8a", "#484d56"], signature: "#1763fd" },
  // A modern Windows 95 skin in the matte colors of a grassy-hill desktop, with pixel art and the plane logo.
  { id: "pilot95", name: "Pilot 95", mode: "light", swatches: ["#d6d3c9", "#2c4f7c", "#8fb2cc", "#6f9a4e", "#f2f0e8"], signature: "#6f9a4e" },
  // curve.fi 2020–2021: Windows 9x windows on lavender, green buttons, blue inputs.
  { id: "curve-classic", name: "Curve classic", mode: "light", swatches: ["#a5a4ce", "#c0c0c0", "#3465a4", "#008000", "#0000ff"], signature: "#3465a4" },
] as const satisfies readonly Palette[];

export type PaletteId = (typeof PALETTES)[number]["id"];

export const DEFAULT_PALETTE: PaletteId = "ember";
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
 */
export const paletteBootScript = `try{var k=${JSON.stringify(PALETTE_STORAGE_KEY)};var m=${JSON.stringify(Object.fromEntries(PALETTES.map((p) => [p.id, p.mode])))};var h=function(x){return !!x&&Object.prototype.hasOwnProperty.call(m,x)};var q=new URLSearchParams(location.search).get("palette");if(h(q))localStorage.setItem(k,q);var p=localStorage.getItem(k);if(h(p)){var r=document.documentElement;r.dataset.palette=p;r.dataset.mode=m[p];r.style.colorScheme=m[p];}}catch(e){}`;
