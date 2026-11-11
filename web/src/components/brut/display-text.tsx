import type { CSSProperties, ElementType } from "react";
import { cn } from "@/lib/utils";

const COLORS = ["var(--hot)", "var(--paper)", "var(--pop)", "var(--cool)"];

// Deterministic jitter, so server and client render the same crooked letters.
const tilt = (i: number) => ((i * 37) % 9) - 4;
const drop = (i: number) => (((i * 53) % 7) - 3) * 0.012;

export type DisplayLine = { text: string; solid?: boolean };

/**
 * Poster headline: every letter gets its own color, tilt and drop, pops in on mount and
 * wobbles on hover. Screen readers get the plain sentence; the letters are hidden from them.
 */
export function DisplayText({
  lines,
  as: Tag = "h1",
  id,
  className,
  colors = COLORS,
}: {
  lines: (string | DisplayLine)[];
  as?: ElementType;
  id?: string;
  className?: string;
  colors?: string[];
}) {
  const parts = lines.map((line) => (typeof line === "string" ? { text: line } : line));
  let n = 0;
  return (
    <Tag id={id} className={cn("disp", className)}>
      <span className="sr-only">{parts.map((part) => part.text).join(" ")}</span>
      <span aria-hidden="true">
        {parts.map((part, lineIndex) => (
          <span key={lineIndex} className={cn("ln", part.solid && "solid")}>
            {part.text.split(" ").map((word, wordIndex) => (
              <span key={wordIndex} className="W">
                {Array.from(word).map((char, charIndex) => {
                  const i = n++;
                  return (
                    <span key={charIndex} className="L" style={{ "--r": tilt(i), "--o": drop(i), "--i": i } as CSSProperties}>
                      <span className="Li" style={{ "--c": colors[i % colors.length] } as CSSProperties}>{char}</span>
                    </span>
                  );
                })}
              </span>
            ))}
          </span>
        ))}
      </span>
    </Tag>
  );
}
