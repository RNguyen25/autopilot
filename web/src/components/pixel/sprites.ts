/**
 * Hand-drawn pixel art for the Pilot 95 skin. Each sprite is a grid of
 * characters; "." is transparent and every other character maps to a color.
 */
export type Sprite = { width: number; height: number; rows: readonly string[]; colors: Readonly<Record<string, string>> };
export type PixelRun = { x: number; y: number; w: number; color: string };

function sprite(rows: readonly string[], colors: Record<string, string>): Sprite {
  const width = rows[0]?.length ?? 0;
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`Sprite row ${y} is ${row.length} wide, expected ${width}`);
    for (const char of row) if (char !== "." && !colors[char]) throw new Error(`Sprite uses unknown color "${char}"`);
  });
  return { width, height: rows.length, rows, colors };
}

/** Horizontal same-color runs, so a sprite renders as a handful of rects. */
export function spriteRuns(art: Sprite): PixelRun[] {
  const runs: PixelRun[] = [];
  art.rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const char = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === char) end++;
      if (char !== ".") runs.push({ x, y, w: end - x, color: art.colors[char] });
      x = end;
    }
  });
  return runs;
}

export function spriteSvg(art: Sprite): string {
  const rects = spriteRuns(art).map((run) => `<rect x="${run.x}" y="${run.y}" width="${run.w}" height="1" fill="${run.color}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${art.width} ${art.height}" width="${art.width}" height="${art.height}" shape-rendering="crispEdges">${rects}</svg>`;
}

export const spriteDataUri = (art: Sprite) => `url("data:image/svg+xml,${encodeURIComponent(spriteSvg(art))}")`;

/* Matte Windows 95 face colors. */
const FACE = { h: "#fbfaf6", l: "#e9e6dd", f: "#d6d3c9", d: "#8d8a80", k: "#1d2125" };

/** The Autopilot plane: a little prop plane, nose to the right. */
export const PLANE = sprite(
  [
    ".oo.....................",
    ".oro....................",
    ".orro...................",
    ".orrro.........ooo......",
    ".orrrro.......oggo......",
    "..ooooooooooooggggoo....",
    ".owwwwwwwwwwwwwwwwwwwo..",
    "oobbbbbbbbbbbbbbbbbbbyo.",
    "owwwwwwwwwwwwwwwwwwwyyo.",
    ".osssssssbbbbbbbssssso..",
    "..ooooooobBBBBBbooooo...",
    "........obBBBBbo........",
    ".........oooooo.........",
  ],
  { o: "#2a2e35", r: "#b9553b", w: "#f2f0e8", s: "#c8c4b8", b: "#3b6a96", B: "#2a4f74", g: "#a7cbe0", y: "#d4ad48" },
);

/** Propeller frames: a full blade and a short blur, swapped while flying. */
export const PROP_FULL = sprite(
  [
    "........................",
    "........................",
    "........................",
    ".......................p",
    ".......................p",
    ".......................p",
    ".......................p",
    ".......................P",
    ".......................p",
    ".......................p",
    ".......................p",
    ".......................p",
    "........................",
  ],
  { p: "#6c7078", P: "#2a2e35" },
);
export const PROP_BLUR = sprite(
  [
    "........................",
    "........................",
    "........................",
    "........................",
    "........................",
    ".......................q",
    ".......................q",
    ".......................P",
    ".......................q",
    ".......................q",
    "........................",
    "........................",
    "........................",
  ],
  { q: "#a3a6ab", P: "#2a2e35" },
);

const CLOUD = { w: "#f4f3ee", s: "#d4dde2" };
export const CLOUD_BIG = sprite(
  [
    ".....www....ww......",
    "...wwwwwww.wwwww....",
    "..wwwwwwwwwwwwwwww..",
    ".wwwwwwwwwwwwwwwwwww",
    "wwwwwwwwwwwwwwwwwwww",
    ".ssssssssssssssssss.",
    "...sssssssssss......",
  ],
  CLOUD,
);
export const CLOUD_SMALL = sprite(
  [
    "....www.......",
    "..wwwwwww.ww..",
    ".wwwwwwwwwwww.",
    "wwwwwwwwwwwwww",
    ".ssssssssssss.",
  ],
  CLOUD,
);

/** Busy cursor, flipped by CSS while something loads. */
export const HOURGLASS = sprite(
  [
    "kkkkkkkkkk",
    ".kwwwwwwk.",
    ".kyyyyyyk.",
    "..kyyyyk..",
    "...kyyk...",
    "....kk....",
    "...kwwk...",
    "..kwwywk..",
    ".kwwyyywk.",
    ".kyyyyyyk.",
    "kkkkkkkkkk",
  ],
  { k: "#1d2125", w: "#e8eef2", y: "#c9a24a" },
);

export const CHECK = sprite(
  [
    "......k",
    ".....kk",
    "k...kkk",
    "kk.kkk.",
    "kkkkk..",
    ".kkk...",
    "..k....",
  ],
  { k: "#1d2125" },
);

/** A 16x14 bevelled title-bar button with a glyph drawn in "k". */
function titleButton(glyph: readonly string[]): string[] {
  return Array.from({ length: 14 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => {
      if (glyph[y]?.[x] === "k") return "k";
      if (x === 15 || y === 13) return "k";
      if (x === 0 || y === 0) return "h";
      if (x === 14 || y === 12) return "d";
      if (x === 1 || y === 1) return "l";
      return "f";
    }).join(""),
  );
}

const MINIMIZE = ["", "", "", "", "", "", "", "", "", "....kkkkkk", "....kkkkkk"];
const MAXIMIZE = [
  "",
  "",
  "...kkkkkkkkk",
  "...kkkkkkkkk",
  "...k.......k",
  "...k.......k",
  "...k.......k",
  "...k.......k",
  "...k.......k",
  "...k.......k",
  "...kkkkkkkkk",
];
const CLOSE = [
  "",
  "",
  "",
  "....kk....kk",
  ".....kk..kk.",
  "......kkkk..",
  ".......kk...",
  "......kkkk..",
  ".....kk..kk.",
  "....kk....kk",
];

/** Minimize, maximize and close, laid out like a Windows 95 title bar. */
export const WINDOW_CONTROLS = (() => {
  const [min, max, close] = [MINIMIZE, MAXIMIZE, CLOSE].map(titleButton);
  return sprite(min.map((row, y) => `${row}${max[y]}..${close[y]}`), FACE);
})();
