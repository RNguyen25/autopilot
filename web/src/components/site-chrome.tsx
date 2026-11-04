import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LinkButton } from "@/components/link-button";
import { PixelPlane } from "@/components/pixel/pixel-sprite";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("brand-mark inline-grid size-8 shrink-0 place-items-center rounded-[5px] bg-primary text-[22px] font-normal leading-none text-primary-foreground transition-colors", className)}
    >
      <span className="brand-glyph">✳</span>
      <PixelPlane className="brand-plane" />
    </span>
  );
}

export function Brand() {
  return (
    <Link href="/" aria-label="Autopilot home" className="brand inline-flex items-center gap-2.5 text-[22px] font-bold tracking-[-0.05em] text-foreground">
      <BrandMark />
      <span>autopilot<span className="text-highlight">.</span></span>
    </Link>
  );
}

const NAV = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="relative z-20 mx-auto flex h-20 w-full max-w-6xl items-center justify-between border-b border-border px-5 sm:h-24 sm:px-8">
      <Brand />
      <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
        {NAV.map((item) => (
          <a key={item.href} href={item.href} className="rounded-md px-3.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            {item.label}
          </a>
        ))}
      </nav>
      <LinkButton href="/plan" size="md" className="gap-2 rounded-md">
        Open planner <ArrowRight className="size-4" aria-hidden="true" />
      </LinkButton>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="relative z-10 mx-auto flex w-full max-w-6xl flex-col gap-3 border-t border-border px-5 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
      <span className="inline-flex items-center gap-2">
        <BrandMark className="size-6 text-base" />
        <span className="font-semibold text-foreground">autopilot</span>
        <span aria-hidden="true">·</span> Less deciding. More living.
      </span>
      <span>Made for the in-between moments.</span>
    </footer>
  );
}

/** Palette-tinted light behind a page section. */
export function AmbientGlow() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="ambient-glow animate-drift -right-40 -top-56 size-[620px] bg-glow-a" />
      <div className="ambient-glow animate-drift -left-56 top-[30rem] size-[520px] bg-glow-b [animation-delay:-7s]" style={{ opacity: 0.16 }} />
    </div>
  );
}
