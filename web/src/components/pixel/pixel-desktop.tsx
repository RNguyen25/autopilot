import { PixelPlane, PixelSprite } from "./pixel-sprite";
import { CHECK, CLOUD_BIG, CLOUD_SMALL, HOURGLASS, PLANE, WINDOW_CONTROLS, spriteDataUri } from "./sprites";

/* Rolling grassfield, drawn on a 4-unit step so the hills read as pixels. */
const HILL_W = 360;
const HILL_H = 96;
const STEP = 4;
const backHill = (x: number) => 40 + ((x - 270) / 160) ** 2 * 30;
const frontHill = (x: number) => 54 + ((x - 120) / 190) ** 2 * 26;

function steppedHill(curve: (x: number) => number) {
  let path = `M0 ${HILL_H}`;
  for (let x = 0; x < HILL_W; x += STEP) path += `V${Math.min(HILL_H, Math.round(curve(x + STEP / 2)))}H${x + STEP}`;
  return `${path}V${HILL_H}Z`;
}

function crest(curve: (x: number) => number, depth: number) {
  let path = "";
  for (let x = 0; x < HILL_W; x += STEP) {
    const y = Math.round(curve(x + STEP / 2));
    if (y < HILL_H) path += `M${x} ${y}h${STEP}v${depth}h-${STEP}z`;
  }
  return path;
}

/** The lower slope of the front hill, a shade darker for depth. */
const frontShade = (x: number) => frontHill(x) + 18 + Math.round(Math.sin(x / 37) * 2);

function hillsSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${HILL_W} ${HILL_H}" shape-rendering="crispEdges">`
    + `<path fill="#97b677" d="${steppedHill(backHill)}"/>`
    + `<path fill="#abc78c" d="${crest(backHill, 2)}"/>`
    + `<path fill="#6f9a4e" d="${steppedHill(frontHill)}"/>`
    + `<path fill="#86ad62" d="${crest(frontHill, 3)}"/>`
    + `<path fill="#648d45" d="${steppedHill(frontShade)}"/>`
    + `</svg>`;
}

/** Custom properties the Pilot 95 skin uses for title bars, cursors and the desktop. */
export const pixelSkinCss = `[data-palette="pilot95"]{`
  + `--px-plane:${spriteDataUri(PLANE)};`
  + `--px-controls:${spriteDataUri(WINDOW_CONTROLS)};`
  + `--px-hourglass:${spriteDataUri(HOURGLASS)};`
  + `--px-check:${spriteDataUri(CHECK)};`
  + `--px-hills:url("data:image/svg+xml,${encodeURIComponent(hillsSvg())}");`
  + `}`;

/** Fixed desktop behind every page: banded sky, pixel clouds, hills and the plane. Hidden outside Pilot 95. */
export function PixelDesktop() {
  return (
    <div className="pixel-desktop" aria-hidden="true">
      <PixelSprite art={CLOUD_BIG} className="px-cloud px-cloud-1" />
      <PixelSprite art={CLOUD_SMALL} className="px-cloud px-cloud-2" />
      <PixelSprite art={CLOUD_BIG} className="px-cloud px-cloud-3" />
      <PixelSprite art={CLOUD_SMALL} className="px-cloud px-cloud-4" />
      <div className="px-flight">
        <span className="px-trail"><i /><i /><i /></span>
        <PixelPlane className="px-plane" />
      </div>
    </div>
  );
}
