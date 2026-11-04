import type { ReactNode } from "react";
import { ArrowRight, Check, Clock3, History, Leaf, Lock, Minimize2, PenLine, RefreshCw, ShieldCheck, Shuffle, Sparkles, Timer } from "lucide-react";
import { AuthRedirect } from "@/components/auth-redirect";
import { LinkButton } from "@/components/link-button";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { BouncyAccordion, type BouncyAccordionItem } from "@/components/motion/bouncy-accordion";
import { ButtonLink } from "@/components/motion/button/base";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/motion/card";
import { Marquee } from "@/components/motion/marquee";
import { NumberTicker } from "@/components/motion/number-ticker";
import { ScrollReveal } from "@/components/motion/scroll-reveal";
import { TextReveal } from "@/components/motion/text-reveal";
import { TiltCard } from "@/components/motion/tilt-card";
import { AmbientGlow, SiteFooter, SiteHeader } from "@/components/site-chrome";
import { MODES } from "@/lib/local-planner";
import { cn } from "@/lib/utils";

const KICKER = "text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground";
const SERIF = "font-serif font-normal italic";
const TILE = "grid place-items-center rounded-md bg-highlight-soft text-highlight";

const PREVIEW = [
  { time: "2:00 PM", title: "Ease into it", note: "Take a breath and get comfortable.", length: "15 min", locked: true },
  { time: "2:15 PM", title: "Make a cozy drink", note: "A small pause changes everything.", length: "20 min" },
  { time: "2:35 PM", title: "Call Sam", note: "Your must-do, right where it fits.", length: "25 min" },
  { time: "3:00 PM", title: "Step outside", note: "Fresh air, at your own pace.", length: "35 min" },
];

const STEPS: { title: string; body: string; visual: ReactNode }[] = [
  {
    title: "Pick your pace",
    body: "Six kinds of day, from a slow Lazy day to a focused Goal grind.",
    visual: (
      <div className="flex flex-wrap gap-1.5 text-xs font-medium" aria-hidden="true">
        {MODES.slice(0, 3).map((mode, index) => (
          <span key={mode.id} className={cn("inline-flex items-center gap-1.5 rounded-sm border px-2 py-1", index === 0 ? "border-foreground bg-card" : "border-border text-muted-foreground")}>
            <span>{mode.symbol}</span>{mode.name}
          </span>
        ))}
      </div>
    ),
  },
  {
    title: "Set a time and must-dos",
    body: "Thirty minutes to eight hours, plus up to four things that have to happen.",
    visual: (
      <div className="space-y-2 text-sm font-medium tabular-nums" aria-hidden="true">
        <div className="flex items-center gap-2">
          <span className="rounded-sm border border-border bg-background px-2.5 py-1">2:00 PM</span>
          <ArrowRight className="size-4 text-muted-foreground" />
          <span className="rounded-sm border border-border bg-background px-2.5 py-1">4:00 PM</span>
        </div>
        <div className="flex items-center justify-between rounded-sm border border-border bg-background px-2.5 py-1 text-xs">
          <span>Call Sam</span><span className="text-muted-foreground">25 min</span>
        </div>
      </div>
    ),
  },
  {
    title: "Live it, your way",
    body: "Lock, edit or swap anything. Then start the timer and check in when you’re done.",
    visual: (
      <div className="flex flex-wrap gap-1.5 text-xs font-medium" aria-hidden="true">
        <span className="inline-flex items-center gap-1 rounded-sm bg-primary px-2 py-1 text-primary-foreground"><Check className="size-3" /> Locked</span>
        <span className="inline-flex items-center gap-1 rounded-sm border border-border px-2 py-1"><PenLine className="size-3" /> Edit</span>
        <span className="inline-flex items-center gap-1 rounded-sm border border-border px-2 py-1"><Shuffle className="size-3" /> Swap</span>
      </div>
    ),
  },
];

const FEATURES = [
  { icon: Lock, title: "Lock and swap", body: "Keep what you love in place. Swap anything that doesn’t fit, and regenerate the rest." },
  { icon: Timer, title: "Focus view", body: "One activity at a time, with a timer that pauses when you do." },
  { icon: Minimize2, title: "Fit the rest", body: "Running behind? Squeeze what’s left into 15, 30 or 60 minutes. Must-dos stay." },
  { icon: Leaf, title: "Reset studio", body: "Short guided resets to meditate, wind down, focus or ease stress." },
  { icon: History, title: "Your days", body: "Every block you plan, with what you finished and how it felt." },
  { icon: Sparkles, title: "Learns gently", body: "Opt in and your check-ins shape future suggestions. Reset anytime." },
];

const FAQ: BouncyAccordionItem[] = [
  { id: "account", title: "Do I need an account?", description: "No. Guest plans stay on this device. Create an account if you want your plans and defaults to follow you.", icon: <ShieldCheck className="size-4" /> },
  { id: "source", title: "Where do the plans come from?", description: "Curated plans are built instantly in your browser, no API needed. With the Autopilot API running and an OpenAI key, you can switch to AI ideas shaped by your day type and preferences.", icon: <Sparkles className="size-4" /> },
  { id: "change", title: "What if my plans change mid-block?", description: "Use “Fit the rest” to squeeze what’s left into 15, 30 or 60 minutes. Completed steps and must-dos stay put, and you can undo it.", icon: <RefreshCw className="size-4" /> },
  { id: "learn", title: "Does it learn from me?", description: "Only if you turn personalization on. Your check-ins then shape favorite and avoided activities, and you can reset learning at any time.", icon: <Leaf className="size-4" /> },
  { id: "length", title: "How long can a block be?", description: "New plans run from 30 minutes to 8 hours, within the same day.", icon: <Clock3 className="size-4" /> },
];

function SectionHeading({ kicker, title, body, className }: { kicker: string; title: ReactNode; body?: string; className?: string }) {
  return (
    <div className={cn("max-w-2xl", className)}>
      <p className={KICKER}><span className="mr-2 inline-block h-px w-6 bg-highlight align-middle" />{kicker}</p>
      <h2 className="mt-4 text-4xl font-semibold leading-[1.02] tracking-[-0.04em] sm:text-5xl">{title}</h2>
      {body && <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{body}</p>}
    </div>
  );
}

function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[470px]">
      <div aria-hidden="true" className="dot-grid absolute -inset-8 -z-10 [mask-image:radial-gradient(closest-side,black,transparent)]" />
      <TiltCard max={6} className="skin-window rounded-lg border border-border bg-card shadow-[0_40px_90px_-40px_rgb(0_0_0/0.45)]">
        <div role="img" aria-label="Preview of a two-hour Autopilot plan for a lazy day" className="p-5 sm:p-6">
          <div aria-hidden="true">
            <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <span className={cn(TILE, "size-10 text-xl")}>✳</span>
                <div>
                  <p className="text-sm font-semibold">Lazy day</p>
                  <p className="text-xs text-muted-foreground">2:00 – 4:00 PM · Curated</p>
                </div>
              </div>
              <span className="rounded-sm bg-muted px-2 py-1 text-[11px] font-medium tabular-nums text-muted-foreground">2 hr</span>
            </div>
            <p className="mt-4 text-2xl font-semibold leading-tight tracking-[-0.03em]">Here’s your plan<span className="text-highlight">.</span></p>
            <ol className="mt-4">
              {PREVIEW.map((item, index) => (
                <li key={item.title} className="grid grid-cols-[52px_14px_minmax(0,1fr)] gap-x-2">
                  <span className="pt-3 text-right text-[10px] font-medium tabular-nums text-muted-foreground">{item.time}</span>
                  <span className="relative flex justify-center">
                    <span className={cn("absolute w-px bg-border", index === 0 ? "bottom-0 top-4" : "inset-y-0")} />
                    <span className={cn("relative mt-[15px] size-2 border-2", item.locked ? "border-highlight bg-highlight" : "border-foreground bg-card")} />
                  </span>
                  <span className={cn("mb-2 flex items-center gap-3 rounded-md border px-3 py-2.5", item.locked ? "border-highlight/50 bg-highlight-soft" : "border-border bg-background/70")}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{item.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{item.note}</span>
                    </span>
                    {item.locked
                      ? <span className="inline-flex items-center gap-1 rounded-sm bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground"><Lock className="size-2.5" /> Locked</span>
                      : <span className="text-[11px] font-medium tabular-nums text-muted-foreground">{item.length}</span>}
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-3 flex gap-2">
              <span className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground">Start this block <ArrowRight className="size-4" /></span>
              <span className="grid size-10 place-items-center rounded-md border border-border"><RefreshCw className="size-4" /></span>
            </div>
          </div>
        </div>
      </TiltCard>
      <div aria-hidden="true" className="skin-chip absolute -bottom-6 -left-7 hidden rotate-[-3deg] items-center gap-2.5 rounded-md border border-border bg-card px-3.5 py-2.5 text-xs shadow-xl sm:flex">
        <Timer className="size-4 text-highlight" />
        <span><span className="block font-semibold">Right now</span><span className="tabular-nums text-muted-foreground">14:32 left</span></span>
      </div>
      <div aria-hidden="true" className="skin-chip absolute -right-5 -top-5 hidden rotate-[4deg] items-center gap-2 rounded-md border border-border bg-card px-3.5 py-2 text-xs font-medium shadow-xl sm:flex">
        <Shuffle className="size-3.5 text-highlight" /> Swapped for something better
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="relative isolate flex min-h-screen flex-col overflow-x-clip">
      <AuthRedirect />
      <AmbientGlow />
      <SiteHeader />

      <main className="relative z-10 flex-1">
        <section aria-labelledby="heroTitle" className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-16 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28 lg:pt-16">
          <div>
            <AnimatedBadge status="neutral" icon={<Sparkles className="size-3.5" />} className="rounded-md bg-card">Six kinds of day · Guest or account</AnimatedBadge>
            <h1 id="heroTitle" className="mt-7 text-[clamp(3.2rem,8vw,6.4rem)] font-semibold leading-[0.92] tracking-[-0.055em]">
              <TextReveal text="Free time," />
              <TextReveal text="figured out." delay={0.18} className={cn(SERIF, "pb-2 text-highlight")} />
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">Pick a feeling, set a time, and Autopilot takes care of what comes next. Less time deciding, more time actually doing.</p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <LinkButton href="/plan" size="lg" className="gap-2.5 rounded-md pl-7 pr-6">Make my plan <ArrowRight className="size-4" aria-hidden="true" /></LinkButton>
              <ButtonLink href="#how" variant="ghost" size="lg" className="rounded-md">See how it works</ButtonLink>
            </div>
            <p className="mt-7 flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="size-4 text-highlight" aria-hidden="true" /> No account needed. Guest plans stay on your device.</p>
          </div>
          <HeroPreview />
        </section>

        <section aria-label="Kinds of day" className="border-y border-border bg-card/40 py-5">
          <Marquee speed={50} gap="0.75rem">
            {MODES.map((mode) => (
              <span key={mode.id} className="skin-chip inline-flex items-center gap-2.5 whitespace-nowrap rounded-md border border-border bg-background px-4 py-2 text-sm">
                <span className="text-highlight" aria-hidden="true">{mode.symbol}</span>
                <span className="font-medium">{mode.name}</span>
                <span className="text-muted-foreground">{mode.short}</span>
              </span>
            ))}
          </Marquee>
        </section>

        <section id="how" aria-labelledby="howTitle" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-24 sm:px-8 lg:py-32">
          <ScrollReveal>
            <SectionHeading kicker="How it works" title={<span id="howTitle">Three steps. <span className={cn(SERIF, "text-highlight")}>Zero</span> overthinking.</span>} body="Just enough structure to get on with living." />
          </ScrollReveal>
          <ol className="mt-14 grid gap-4 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="h-full">
                <ScrollReveal delay={index * 0.08} className="h-full">
                  <Card data-window-title={`Step ${index + 1}`} className="h-full rounded-lg bg-card">
                    <CardHeader>
                      <span className={cn(SERIF, "text-5xl leading-none text-highlight")} aria-hidden="true">0{index + 1}</span>
                      <CardTitle as="h3" className="mt-6 text-xl tracking-[-0.02em]">{step.title}</CardTitle>
                      <CardDescription>{step.body}</CardDescription>
                    </CardHeader>
                    <CardContent className="mt-auto">
                      <div className="rounded-md bg-muted/70 p-4">{step.visual}</div>
                    </CardContent>
                  </Card>
                </ScrollReveal>
              </li>
            ))}
          </ol>
        </section>

        <section id="features" aria-labelledby="featuresTitle" className="scroll-mt-6 border-y border-border bg-card/40">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-14 px-5 py-24 sm:px-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:py-32">
            <ScrollReveal>
              <SectionHeading kicker="Built for real life" title={<span id="featuresTitle">A plan that <span className={cn(SERIF, "text-highlight")}>listens.</span></span>} body="Nothing is set in stone. The plan bends around your day — not the other way round." />
              <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-border pt-8">
                <div>
                  <dt className="text-xs text-muted-foreground">Kinds of day</dt>
                  <dd className="mt-1 text-3xl font-semibold tracking-[-0.04em]"><NumberTicker value={MODES.length} /></dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Must-dos per plan</dt>
                  <dd className="mt-1 text-3xl font-semibold tracking-[-0.04em]"><NumberTicker value={4} /></dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Longest block</dt>
                  <dd className="mt-1 text-3xl font-semibold tracking-[-0.04em]"><NumberTicker value={8} suffix={"\u00a0hr"} /></dd>
                </div>
              </dl>
            </ScrollReveal>
            <div className="grid gap-3 sm:grid-cols-2">
              {FEATURES.map(({ icon: Icon, title, body }, index) => (
                <ScrollReveal key={title} delay={index * 0.05} className="h-full">
                  <Card size="compact" data-window-title={title} className="h-full rounded-lg bg-background">
                    <CardHeader>
                      <span className={cn(TILE, "size-10")}><Icon className="size-5" aria-hidden="true" /></span>
                      <CardTitle as="h3" className="mt-5 text-lg">{title}</CardTitle>
                      <CardDescription>{body}</CardDescription>
                    </CardHeader>
                  </Card>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" aria-labelledby="faqTitle" className="mx-auto grid max-w-6xl scroll-mt-6 grid-cols-1 gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:py-32">
          <ScrollReveal>
            <SectionHeading kicker="Questions" title={<span id="faqTitle">Good to <span className={cn(SERIF, "text-highlight")}>know.</span></span>} body="Short answers, so you can get back to your free time." />
          </ScrollReveal>
          <ScrollReveal delay={0.08}>
            <BouncyAccordion items={FAQ} defaultValue="account" classNames={{ icon: "text-highlight" }} />
          </ScrollReveal>
        </section>

        <section aria-labelledby="ctaTitle" className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
          <ScrollReveal>
            <div data-window-title="autopilot.exe" className="skin-blue-window relative overflow-hidden rounded-xl bg-primary px-6 py-16 text-center text-primary-foreground sm:px-12 sm:py-20">
              <div aria-hidden="true" className="ambient-glow -left-24 -top-32 size-80 bg-glow-a" style={{ opacity: 0.35 }} />
              <div aria-hidden="true" className="ambient-glow -bottom-40 -right-20 size-96 bg-glow-b" style={{ opacity: 0.35 }} />
              <div className="relative">
                <h2 id="ctaTitle" className="text-4xl font-semibold leading-[1] tracking-[-0.045em] sm:text-6xl">Your next free block<br /><span className={cn(SERIF, "opacity-80")}>is waiting.</span></h2>
                <p className="mx-auto mt-5 max-w-md opacity-75">Pick a feeling and a time. We’ll handle the rest.</p>
                <LinkButton href="/plan" size="lg" variant="secondary" className="mt-9 gap-2.5 rounded-md pl-7 pr-6">Make my plan <ArrowRight className="size-4" aria-hidden="true" /></LinkButton>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
