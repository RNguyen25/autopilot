import { Fragment } from "react";
import { cn } from "@/lib/utils";

/**
 * A scrolling ink band between color-field sections. The track holds the items twice
 * and slides by half its width, so the loop is seamless. Decorative: pass `label` and
 * the items are also listed once for screen readers.
 */
export function MarqueeStrip({ items, tone = "ink", reverse = false, label }: { items: string[]; tone?: "ink" | "pop" | "cool"; reverse?: boolean; label?: string }) {
  const run = items.map((item, index) => (
    <Fragment key={index}>
      {item}
      <i />
    </Fragment>
  ));
  return (
    <div className={cn("mq", tone === "pop" && "p", tone === "cool" && "t", reverse && "r")}>
      {label && (
        <ul className="sr-only" aria-label={label}>
          {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      )}
      <div aria-hidden="true">
        {run}
        {run}
      </div>
    </div>
  );
}
