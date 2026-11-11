import type { CSSProperties, ReactNode } from "react";

/*
 * Memphis-style stickers: each shape is a hard ink silhouette offset behind a colored face.
 * `.k` paints ink fill + stroke, `.ks` ink stroke only, `.kf` ink fill only; `currentColor`
 * is the face color, set per shape with --c. All of it lives in globals.css.
 */

const DOTS = [26, 42, 58, 74].flatMap((x) => [26, 42, 58, 74].map((y) => [x, y] as const)).filter(([x, y]) => (x - 50) ** 2 + (y - 50) ** 2 < 34 ** 2);

const SHAPES = {
  tri: (
    <>
      <polygon className="k" points="50,8 94,88 6,88" strokeWidth="6" strokeLinejoin="round" transform="translate(8,8)" />
      <polygon className="ks" points="50,8 94,88 6,88" fill="currentColor" strokeWidth="6" strokeLinejoin="round" />
    </>
  ),
  squig: (
    <>
      <path className="ks" d="M5 50q11-34 22 0t22 0 22 0 22 0" fill="none" strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 50q11-34 22 0t22 0 22 0 22 0" fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  dots: (
    <>
      <circle className="kf" cx="58" cy="58" r="43" />
      <circle className="ks" cx="50" cy="50" r="43" fill="currentColor" strokeWidth="6" />
      <g className="kf">{DOTS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.4" />)}</g>
    </>
  ),
  half: (
    <>
      <path className="k" d="M6 68a44 44 0 0 1 88 0z" strokeWidth="6" strokeLinejoin="round" transform="translate(8,8)" />
      <path className="ks" d="M6 68a44 44 0 0 1 88 0z" fill="currentColor" strokeWidth="6" strokeLinejoin="round" />
    </>
  ),
  zig: (
    <>
      <polyline className="ks" points="5,66 23,34 41,66 59,34 77,66 95,34" fill="none" strokeWidth="18" strokeLinejoin="miter" strokeLinecap="square" />
      <polyline points="5,66 23,34 41,66 59,34 77,66 95,34" fill="none" stroke="currentColor" strokeWidth="7" strokeLinejoin="miter" strokeLinecap="square" />
    </>
  ),
  ring: (
    <>
      <circle className="ks" cx="50" cy="50" r="33" fill="none" strokeWidth="26" />
      <circle cx="50" cy="50" r="33" fill="none" stroke="currentColor" strokeWidth="14" />
    </>
  ),
  plus: (
    <>
      <path className="k" d="M36 8h28v28h28v28H64v28H36V64H8V36h28z" strokeWidth="6" strokeLinejoin="round" transform="translate(8,8)" />
      <path className="ks" d="M36 8h28v28h28v28H64v28H36V64H8V36h28z" fill="currentColor" strokeWidth="6" strokeLinejoin="round" />
    </>
  ),
  stripe: (
    <>
      <rect className="kf" x="14" y="26" width="84" height="56" />
      <rect className="ks" x="6" y="18" width="84" height="56" fill="currentColor" strokeWidth="6" />
      <path className="ks" d="M20 22v48M34 22v48M48 22v48M62 22v48M76 22v48" strokeWidth="6" />
    </>
  ),
  arc: (
    <>
      <path className="ks" d="M12 88A76 76 0 0 1 88 12" fill="none" strokeWidth="26" />
      <path d="M12 82A70 70 0 0 1 82 12" fill="none" stroke="currentColor" strokeWidth="13" transform="translate(3,3)" />
    </>
  ),
  grid: (
    <g fill="currentColor" className="ks" strokeWidth="5">
      {[18, 50, 82].flatMap((x) => [18, 50, 82].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="9" />))}
    </g>
  ),
  star: (
    <>
      <g className="k" strokeWidth="12" strokeLinejoin="miter" transform="translate(59,59)">
        <rect x="-34" y="-34" width="68" height="68" />
        <rect x="-34" y="-34" width="68" height="68" transform="rotate(30)" />
        <rect x="-34" y="-34" width="68" height="68" transform="rotate(60)" />
      </g>
      <g className="k" strokeWidth="12" strokeLinejoin="miter" transform="translate(50,50)">
        <rect x="-34" y="-34" width="68" height="68" />
        <rect x="-34" y="-34" width="68" height="68" transform="rotate(30)" />
        <rect x="-34" y="-34" width="68" height="68" transform="rotate(60)" />
      </g>
      <g fill="currentColor" transform="translate(50,50)">
        <rect x="-34" y="-34" width="68" height="68" />
        <rect x="-34" y="-34" width="68" height="68" transform="rotate(30)" />
        <rect x="-34" y="-34" width="68" height="68" transform="rotate(60)" />
      </g>
    </>
  ),
} satisfies Record<string, ReactNode>;

export type ShapeKind = keyof typeof SHAPES;

export type ShapeSpec = {
  kind: ShapeKind;
  /** Left and top, in % of the section. */
  x: number;
  y: number;
  /** Width in px at desktop scale. */
  w: number;
  /** Face color, usually a palette variable. */
  c: string;
  /** Tilt in degrees. */
  r?: number;
  /** Hide on small screens. */
  desktop?: boolean;
};

/** A field of shapes behind a section. Decorative only. */
export function Shapes({ items }: { items: ShapeSpec[] }) {
  return (
    <div className="shapes" aria-hidden="true">
      {items.map((item, index) => (
        <i
          key={index}
          className={item.desktop ? "sh d" : "sh"}
          style={{ "--x": item.x, "--y": item.y, "--w": item.w, "--c": item.c, "--r": item.r ?? 0, "--i": index } as CSSProperties}
        >
          <span className="dr">
            <svg viewBox="0 0 100 100" overflow="visible" focusable="false">{SHAPES[item.kind]}</svg>
          </span>
        </i>
      ))}
    </div>
  );
}

/** Confetti-chip texture, used on the cream section. */
export function Terrazzo() {
  return (
    <svg className="tz" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="p-terrazzo" width="220" height="220" patternUnits="userSpaceOnUse" patternTransform="scale(1.35) rotate(8)">
          <polygon className="t1" points="18,22 34,14 44,30 28,40" />
          <polygon className="t2" points="96,10 118,18 108,34" />
          <polygon className="t3" points="170,30 190,24 198,44 184,52 168,44" />
          <polygon className="t4" points="60,70 72,62 80,78 66,86" />
          <polygon className="t5" points="130,76 152,70 150,92 134,96" />
          <polygon className="t2" points="14,116 30,104 40,122 24,134" />
          <polygon className="t1" points="196,104 210,112 200,128" />
          <polygon className="t3" points="88,128 106,122 114,140 96,150 84,142" />
          <polygon className="t4" points="150,150 164,142 172,158 158,166" />
          <polygon className="t5" points="38,172 60,166 58,188 42,192" />
          <polygon className="t1" points="112,186 128,178 136,196 120,204" />
          <polygon className="t2" points="184,184 204,192 192,208" />
          <circle className="t4" cx="74" cy="34" r="4" />
          <circle className="t2" cx="140" cy="122" r="3.5" />
          <circle className="t3" cx="22" cy="74" r="5" />
          <circle className="t4" cx="176" cy="84" r="3" />
          <circle className="t5" cx="78" cy="196" r="4" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#p-terrazzo)" />
    </svg>
  );
}
