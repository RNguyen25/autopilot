import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LinkButton } from "@/components/link-button";
import { cn } from "@/lib/utils";

/** The ✳ logo: an ink sticker, slapped on slightly crooked. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("brand-mark", className)}>
      ✳
    </span>
  );
}

export function Brand() {
  return (
    <Link href="/" aria-label="Autopilot home" className="brand no-underline">
      <BrandMark />
      <span>autopilot<span className="brand-dot">.</span></span>
    </Link>
  );
}

const NAV = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#faq", label: "FAQ" },
];

/** Landing-page navigation: the brand and a row of sticker links. */
export function SiteHeader() {
  return (
    <header className="lp-nav">
      <Brand />
      <nav aria-label="Main">
        {NAV.map((item) => (
          <a key={item.href} href={item.href}>{item.label}</a>
        ))}
      </nav>
      <LinkButton href="/plan" size="md" className="brut-btn">
        Open planner <ArrowRight className="size-4" aria-hidden="true" />
      </LinkButton>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="lp-foot">
      <div className="lp-wrap">
        <div>
          <b>autopilot.</b>
          <span className="mono">Less deciding. More living.</span>
        </div>
        <p>Made for the in-between moments. Guest plans stay on your device; an account keeps your days with you.</p>
      </div>
    </footer>
  );
}
