import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, Check, Clock3, History, Leaf, Lock, MessageCircle, Minimize2, PenLine, RefreshCw, ShieldCheck, Shuffle, Sparkles, Timer, Users } from "lucide-react";
import { AuthRedirect } from "@/components/auth-redirect";
import { DisplayText } from "@/components/brut/display-text";
import { MarqueeStrip } from "@/components/brut/marquee-strip";
import { RevealSection } from "@/components/brut/reveal-section";
import { Shapes, Terrazzo, type ShapeSpec } from "@/components/brut/shapes";
import { LinkButton } from "@/components/link-button";
import { ButtonLink } from "@/components/motion/button/base";
import { NumberTicker } from "@/components/motion/number-ticker";
import { TiltCard } from "@/components/motion/tilt-card";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { MODES } from "@/lib/local-planner";

const PREVIEW = [
  { time: "2:00 PM", title: "Ease into it", note: "Take a breath and get comfortable.", length: "15 min", locked: true },
  { time: "2:15 PM", title: "Make a cozy drink", note: "A small pause changes everything.", length: "20 min" },
  { time: "2:35 PM", title: "Call Sam", note: "Your must-do, right where it fits.", length: "25 min" },
  { time: "3:00 PM", title: "Step outside", note: "Fresh air, at your own pace.", length: "35 min" },
];

const STEPS: { lead: string; mark: string; body: string; visual: ReactNode }[] = [
  {
    lead: "Pick your",
    mark: "pace",
    body: "Six kinds of day, from a slow Lazy day to a focused Goal grind.",
    visual: (
      <div className="lp-tags" aria-hidden="true">
        {MODES.slice(0, 3).map((mode, index) => (
          <span key={mode.id} className={index === 0 ? "on" : undefined}>{mode.symbol} {mode.name}</span>
        ))}
      </div>
    ),
  },
  {
    lead: "Set a",
    mark: "time",
    body: "Thirty minutes to eight hours, plus up to four things that have to happen.",
    visual: (
      <div className="lp-time-demo" aria-hidden="true">
        <div><span>2:00 PM</span><ArrowRight className="size-4" /><span>4:00 PM</span></div>
        <span><span>Call Sam</span><span>25 min</span></span>
      </div>
    ),
  },
  {
    lead: "Live it,",
    mark: "your way",
    body: "Lock, edit or swap anything. Then start the timer and check in when you’re done.",
    visual: (
      <div className="lp-tags" aria-hidden="true">
        <span className="on"><Check className="size-3" /> Locked</span>
        <span><PenLine className="size-3" /> Edit</span>
        <span><Shuffle className="size-3" /> Swap</span>
      </div>
    ),
  },
];

const FEATURES = [
  { icon: Lock, title: "Lock and swap", body: "Keep what you love in place. Swap anything that doesn’t fit, and regenerate the rest.", tc: "var(--paper)" },
  { icon: Timer, title: "Focus view", body: "One activity at a time, with a timer that pauses when you do.", tc: "var(--field)" },
  { icon: Minimize2, title: "Fit the rest", body: "Running behind? Squeeze what’s left into 15, 30 or 60 minutes. Must-dos stay.", tc: "var(--fill-pop)" },
  { icon: Users, title: "Plan together", body: "Share a schedule with friends, split who’s doing what, and edit it together.", tc: "var(--fill-hot)" },
  { icon: History, title: "Your days", body: "Every block you plan, with what you finished and how it felt.", tc: "var(--field)" },
  { icon: Sparkles, title: "Learns gently", body: "Opt in and your check-ins shape future suggestions. Reset anytime.", tc: "var(--paper)" },
];

const FAQ = [
  { id: "account", title: "Do I need an account?", body: "No. Guest plans stay on this device. Sign in when you want your plans, defaults and check-ins to follow you, or to use Groups and the Feed.", icon: ShieldCheck, tc: "var(--fill-cool)" },
  { id: "source", title: "Where do the plans come from?", body: "Curated plans are built instantly in your browser. Switch to AI ideas and Claude drafts a plan from your day type, must-dos and preferences, then Autopilot fits it to your block to the minute.", icon: Sparkles, tc: "var(--fill-pop)" },
  { id: "groups", title: "Can I plan with friends?", body: "Yes. Open Groups to start a shared schedule, or share a copy of one of your plans. Send the private invite link, which lasts seven days. Everyone who joins can edit activities, assign who’s doing what and mark things done. Members only see each other’s display names.", icon: Users, tc: "var(--field)" },
  { id: "feed", title: "What’s the Feed?", body: "A place to share a block or your whole day as a card, with an optional photo. Pick a handle, then like, comment and follow people. Posts are visible to signed-in accounts; your plans and check-ins stay private.", icon: MessageCircle, tc: "var(--fill-hot)" },
  { id: "change", title: "What if my plans change mid-block?", body: "Use “Fit the rest” to squeeze what’s left into 15, 30 or 60 minutes. Completed steps and must-dos stay put, and you can undo it.", icon: RefreshCw, tc: "var(--fill-cool)" },
  { id: "learn", title: "Does it learn from me?", body: "Only if you turn personalization on. Your check-ins then shape favorite and avoided activities, and you can reset learning at any time.", icon: Leaf, tc: "var(--fill-pop)" },
  { id: "length", title: "How long can a block be?", body: "Anywhere from 30 minutes to 8 hours, within the same day, with up to four must-dos at exact lengths.", icon: Clock3, tc: "var(--field)" },
];

const HERO_SHAPES: ShapeSpec[] = [
  { kind: "dots", x: -7, y: 74, w: 220, c: "var(--cool)", r: 10, desktop: true },
  { kind: "squig", x: 34, y: 3, w: 210, c: "var(--pop)", r: -8 },
  { kind: "tri", x: 55, y: 13, w: 110, c: "var(--hot)", r: 18, desktop: true },
  { kind: "ring", x: 44, y: 90, w: 110, c: "var(--paper)", desktop: true },
  { kind: "half", x: 87, y: 3, w: 180, c: "var(--pop)", r: -24 },
  { kind: "zig", x: 60, y: 86, w: 200, c: "var(--cool)", r: 6 },
  { kind: "plus", x: 93, y: 46, w: 86, c: "var(--paper)", r: 14, desktop: true },
  { kind: "stripe", x: 88, y: 78, w: 160, c: "var(--hot)", r: -12 },
];
const HOW_SHAPES: ShapeSpec[] = [
  { kind: "star", x: -3, y: 6, w: 150, c: "var(--field)", r: 8 },
  { kind: "arc", x: 82, y: 2, w: 170, c: "var(--cool)", desktop: true },
  { kind: "grid", x: 90, y: 66, w: 110, c: "var(--paper)", r: 12 },
  { kind: "zig", x: 30, y: 90, w: 180, c: "var(--hot)", r: -4, desktop: true },
];
const FEAT_SHAPES: ShapeSpec[] = [
  { kind: "half", x: 2, y: 82, w: 170, c: "var(--hot)", r: 20, desktop: true },
  { kind: "squig", x: 70, y: 3, w: 200, c: "var(--field)", r: 6 },
  { kind: "ring", x: 42, y: 4, w: 100, c: "var(--pop)", desktop: true },
  { kind: "tri", x: 93, y: 80, w: 100, c: "var(--paper)", r: -16 },
];
const FAQ_SHAPES: ShapeSpec[] = [
  { kind: "plus", x: 88, y: 8, w: 90, c: "var(--cool)", r: 10 },
  { kind: "dots", x: -4, y: 70, w: 170, c: "var(--pop)", desktop: true },
];
const CTA_SHAPES: ShapeSpec[] = [
  { kind: "star", x: 6, y: 12, w: 130, c: "var(--field)", r: -10 },
  { kind: "squig", x: 72, y: 76, w: 220, c: "var(--paper)", r: 4 },
  { kind: "grid", x: 84, y: 10, w: 110, c: "var(--cool)", desktop: true },
  { kind: "tri", x: 8, y: 74, w: 100, c: "var(--pop)", r: 22, desktop: true },
];

// An 18-point starburst for the "right now" sticker.
const BURST = Array.from({ length: 36 }, (_, i) => {
  const angle = (Math.PI * i) / 18;
  const radius = i % 2 === 0 ? 48 : 38;
  return `${(50 + radius * Math.cos(angle)).toFixed(1)},${(50 + radius * Math.sin(angle)).toFixed(1)}`;
}).join(" ");

function SectionHead({ kicker, id, title, colors, body, tone = "b" }: { kicker: string; id: string; title: string[]; colors: string[]; body: string; tone?: "b" | "p" | "t" }) {
  return (
    <div className="lp-head">
      <span className={`stick ${tone} mono`}>{kicker}</span>
      <DisplayText as="h2" id={id} lines={title} colors={colors} />
      <p>{body}</p>
    </div>
  );
}

function HeroPreview() {
  return (
    <div className="lp-preview">
      <TiltCard max={7} glare={false} className="lp-card">
        <div role="img" aria-label="Preview of a two-hour Autopilot plan for a lazy day">
          <div aria-hidden="true">
            <div className="lp-card-head">
              <div className="lp-card-mode">
                <span>✳</span>
                <div><b>Lazy day</b><span className="mono">2:00 – 4:00 PM · 2 hr · Curated</span></div>
              </div>
            </div>
            <p className="lp-card-title">Here’s your plan<span>.</span></p>
            <ol>
              {PREVIEW.map((item) => (
                <li key={item.title}>
                  <time>{item.time}</time>
                  <span className={item.locked ? "lp-row locked" : "lp-row"}>
                    <span><b>{item.title}</b><small>{item.note}</small></span>
                    {item.locked ? <span className="mono inline-flex items-center gap-1"><Lock className="size-3" /> Locked</span> : <span className="mono">{item.length}</span>}
                  </span>
                </li>
              ))}
            </ol>
            <div className="lp-card-foot">
              <span>Start this block <ArrowRight className="size-4" /></span>
              <span><RefreshCw className="size-4" /></span>
            </div>
          </div>
        </div>
      </TiltCard>
      <div className="lp-burst" aria-hidden="true">
        <svg viewBox="0 0 100 100">
          <polygon className="k" points={BURST} transform="translate(5,5)" />
          <polygon points={BURST} style={{ fill: "var(--fill-hot)", stroke: "var(--ink)", strokeWidth: 3, strokeLinejoin: "round" }} />
          <text x="50" y="42" textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 11, letterSpacing: "0.06em" }}>Right now</text>
          <text x="50" y="66" textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 25 }}>14:32</text>
        </svg>
      </div>
      <span className="lp-tag stick p mono inline-flex items-center gap-2" aria-hidden="true"><Shuffle className="size-3.5" /> Swapped for something better</span>
    </div>
  );
}

export default function Home() {
  return (
    <div className="lp">
      <AuthRedirect />

      <main className="flex-1">
        <section aria-labelledby="heroTitle" className="lp-sec lp-hero">
          <Shapes items={HERO_SHAPES} />
          <SiteHeader />
          <div className="lp-wrap lp-hero-grid">
            <div>
              <span className="stick b mono">Six kinds of day · Guest or account</span>
              <DisplayText id="heroTitle" className="lp-h1" lines={["Free time,", "figured out."]} />
              <p className="lp-sub"><span>Pick a feeling. Set a time. Go.</span></p>
              <p className="lp-blurb">Autopilot takes care of what comes next. <b>Less time deciding</b>, more time actually doing.</p>
              <div className="lp-cta-row">
                <LinkButton href="/plan" size="lg" className="brut-btn">Make my plan <ArrowRight className="size-4" aria-hidden="true" /></LinkButton>
                <ButtonLink href="#how" variant="secondary" size="lg" className="brut-btn">See how it works</ButtonLink>
              </div>
              <p className="lp-note"><ShieldCheck className="size-4" aria-hidden="true" /> No account needed. Guest plans stay on your device.</p>
            </div>
            <HeroPreview />
          </div>
        </section>

        <MarqueeStrip items={MODES.map((mode) => `${mode.name} · ${mode.short}`)} label="Kinds of day" />

        <RevealSection id="how" aria-labelledby="howTitle" className="lp-sec lp-how">
          <Shapes items={HOW_SHAPES} />
          <div className="lp-wrap">
            <SectionHead kicker="How it works" id="howTitle" title={["Three steps.", "Zero overthinking."]} colors={["var(--field)", "var(--paper)", "var(--cool)", "var(--hot)"]} body="Just enough structure to get on with living." />
            <ol className="lp-steps">
              {STEPS.map((step, index) => (
                <li key={step.mark} className="lp-step rv" style={{ "--k": index } as CSSProperties}>
                  <div className="lp-step-top">
                    <span className="lp-no">0{index + 1}</span>
                    <span className="mono">Step {index + 1} of 3</span>
                  </div>
                  <h3>{step.lead} <em>{step.mark}</em></h3>
                  <p>{step.body}</p>
                  <div className="lp-visual">{step.visual}</div>
                </li>
              ))}
            </ol>
          </div>
        </RevealSection>

        <MarqueeStrip tone="cool" reverse items={["Lock it", "Swap it", "Fit the rest", "Focus view", "Plan together", "Check in"]} />

        <RevealSection id="features" aria-labelledby="featuresTitle" className="lp-sec lp-feat">
          <Shapes items={FEAT_SHAPES} />
          <div className="lp-wrap lp-feat-grid">
            <div>
              <SectionHead kicker="Built for real life" id="featuresTitle" title={["A plan that", "listens."]} colors={["var(--field)", "var(--paper)", "var(--pop)", "var(--hot)"]} body="Nothing is set in stone. The plan bends around your day — not the other way round." tone="p" />
              <dl className="lp-read rv">
                <div><dd><NumberTicker value={MODES.length} /></dd><dt>Kinds of day</dt></div>
                <div><dd><NumberTicker value={4} /></dd><dt>Must-dos per plan</dt></div>
                <div><dd><NumberTicker value={8} suffix={" hr"} /></dd><dt>Longest block</dt></div>
              </dl>
            </div>
            <ul className="lp-tiles">
              {FEATURES.map(({ icon: Icon, title, body, tc }, index) => (
                <li key={title} className="lp-tile rv" style={{ "--tc": tc, "--k": index } as CSSProperties}>
                  <span className="lp-tile-icon"><Icon className="size-6" aria-hidden="true" /></span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </RevealSection>

        <MarqueeStrip tone="pop" items={["Less deciding", "More living", "No account needed", "Your days, your way"]} />

        <RevealSection id="faq" aria-labelledby="faqTitle" className="lp-sec lp-faq">
          <Terrazzo />
          <Shapes items={FAQ_SHAPES} />
          <div className="lp-wrap lp-faq-grid">
            <SectionHead kicker="Questions" id="faqTitle" title={["Good to", "know."]} colors={["var(--hot)", "var(--field)", "var(--cool)", "var(--pop)"]} body="Short answers, so you can get back to your free time." />
            <div className="lp-faq-list">
              {FAQ.map(({ id, title, body, icon: Icon, tc }, index) => (
                <details key={id} className="lp-q rv" open={index === 0} style={{ "--tc": tc, "--k": index } as CSSProperties}>
                  <summary>
                    <span><Icon className="size-4" aria-hidden="true" /></span>
                    <span>{title}</span>
                    <span aria-hidden="true">+</span>
                  </summary>
                  <p>{body}</p>
                </details>
              ))}
            </div>
          </div>
        </RevealSection>

        <RevealSection aria-labelledby="ctaTitle" className="lp-sec lp-cta">
          <Shapes items={CTA_SHAPES} />
          <div className="lp-wrap">
            <DisplayText as="h2" id="ctaTitle" lines={["Your next free block", "is waiting."]} colors={["var(--field)", "var(--paper)", "var(--cool)"]} />
            <p>Pick a feeling and a time. We’ll handle the rest.</p>
            <LinkButton href="/plan" size="lg" variant="secondary" className="brut-btn rv">Make my plan <ArrowRight className="size-4" aria-hidden="true" /></LinkButton>
          </div>
        </RevealSection>
      </main>

      <SiteFooter />
    </div>
  );
}
