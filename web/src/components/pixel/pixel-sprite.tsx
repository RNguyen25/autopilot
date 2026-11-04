import { PLANE, PROP_BLUR, PROP_FULL, spriteRuns, type Sprite } from "./sprites";
import { cn } from "@/lib/utils";

function Runs({ art }: { art: Sprite }) {
  return spriteRuns(art).map((run) => <rect key={`${run.x}-${run.y}`} x={run.x} y={run.y} width={run.w} height={1} fill={run.color} />);
}

/** Renders a pixel sprite as crisp SVG; size it with CSS (width or height). */
export function PixelSprite({ art, className }: { art: Sprite; className?: string }) {
  return (
    <svg viewBox={`0 0 ${art.width} ${art.height}`} width={art.width} height={art.height} shapeRendering="crispEdges" aria-hidden="true" focusable="false" className={className}>
      <Runs art={art} />
    </svg>
  );
}

/** The Autopilot plane. The two propeller frames are swapped by CSS while it flies. */
export function PixelPlane({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${PLANE.width} ${PLANE.height}`} width={PLANE.width} height={PLANE.height} shapeRendering="crispEdges" aria-hidden="true" focusable="false" className={cn("pixel-plane", className)}>
      <Runs art={PLANE} />
      <g className="pp-prop-full"><Runs art={PROP_FULL} /></g>
      <g className="pp-prop-blur"><Runs art={PROP_BLUR} /></g>
    </svg>
  );
}
