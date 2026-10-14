"use client";

import { useEffect, useState } from "react";

type GuideKind = "meditate" | "sleep" | "focus" | "stress";
type Guide = {
  kind: GuideKind;
  title: string;
  short: string;
  symbol: string;
  tone: string;
  durations: number[];
  steps: string[];
};
type GuideSession = {
  kind: GuideKind;
  durationSeconds: number;
  startedAt?: number;
  elapsedSeconds: number;
  intention: string;
};
type CompletedGuide = { kind: GuideKind; completedAt: number; durationSeconds: number };

const STORE = "autopilot-wellbeing-v1";
const GUIDES: Guide[] = [
  {
    kind: "meditate", title: "Meditate", short: "A gentle breathing pause", symbol: "✳", tone: "lavender",
    durations: [180, 300, 600],
    steps: [
      "Get comfortable. Notice where your body meets the chair or floor.",
      "Let your breath move naturally. There is no pace to keep up with.",
      "When your mind wanders, gently return to the next breath.",
      "Notice how you feel now, without needing to change anything.",
    ],
  },
  {
    kind: "sleep", title: "Sleep wind-down", short: "Ease out of the day", symbol: "☾", tone: "peach",
    durations: [300, 600, 900],
    steps: [
      "Lower the lights and settle somewhere comfortable.",
      "Unclench your jaw, relax your shoulders, and let the day slow down.",
      "Notice a few easy breaths. Let your thoughts pass without following them.",
      "Set the screen aside when you are ready. Rest is enough for now.",
    ],
  },
  {
    kind: "focus", title: "Focus session", short: "One task, one clear block", symbol: "↗", tone: "blue",
    durations: [600, 1500, 2700],
    steps: [
      "Choose one small result you can finish in this block.",
      "Stay with the next useful step. You can return to other things later.",
      "If your attention drifts, notice it and come back to your task.",
      "Wrap up what you can and leave yourself a clear next step.",
    ],
  },
  {
    kind: "stress", title: "Manage stress", short: "A quick grounding reset", symbol: "✺", tone: "mint",
    durations: [120, 180, 300],
    steps: [
      "Look around and notice five things you can see.",
      "Notice four things you can feel, like your feet or the chair.",
      "Listen for three sounds around you.",
      "Notice two scents, or imagine two familiar ones.",
      "Notice one taste, or simply notice the air as you breathe.",
    ],
  },
];

const isKind = (value: unknown): value is GuideKind => GUIDES.some((guide) => guide.kind === value);
const formatClock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const formatLength = (seconds: number) => `${Math.round(seconds / 60)} min`;

export default function WellbeingStudio({ planActivity }: { planActivity?: string }) {
  const [selected, setSelected] = useState<GuideKind | null>(null);
  const [durationSeconds, setDurationSeconds] = useState(300);
  const [intention, setIntention] = useState("");
  const [session, setSession] = useState<GuideSession | null>(null);
  const [history, setHistory] = useState<CompletedGuide[]>([]);
  const [ready, setReady] = useState(false);
  const [clock, setClock] = useState(0);

  useEffect(() => {
    const load = window.setTimeout(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(STORE) ?? "null") as { session?: GuideSession; history?: CompletedGuide[] } | null;
        if (saved?.session && isKind(saved.session.kind) && Number.isFinite(saved.session.durationSeconds)) {
          setSession(saved.session);
          setSelected(saved.session.kind);
          setDurationSeconds(saved.session.durationSeconds);
          setIntention(saved.session.intention ?? "");
        }
        if (Array.isArray(saved?.history)) setHistory(saved.history.filter((entry) => isKind(entry.kind)).slice(0, 50));
      } catch { /* The exercises still work when storage is unavailable. */ }
      setClock(Date.now());
      setReady(true);
    }, 0);
    return () => window.clearTimeout(load);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(STORE, JSON.stringify({ session, history })); } catch { /* Optional browser storage. */ }
  }, [ready, session, history]);
  useEffect(() => {
    if (!session?.startedAt) return;
    const tick = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [session?.startedAt]);

  const guide = GUIDES.find((item) => item.kind === (session?.kind ?? selected));
  const elapsed = session ? Math.min(session.durationSeconds, session.elapsedSeconds + (session.startedAt ? Math.max(0, Math.floor((clock - session.startedAt) / 1000)) : 0)) : 0;
  const remaining = session ? Math.max(0, session.durationSeconds - elapsed) : 0;
  const progress = session ? Math.round(elapsed / session.durationSeconds * 100) : 0;
  const stepIndex = guide && session ? Math.min(guide.steps.length - 1, Math.floor(elapsed / (session.durationSeconds / guide.steps.length))) : 0;

  function choose(kind: GuideKind) {
    const next = GUIDES.find((item) => item.kind === kind)!;
    setSelected(kind);
    setDurationSeconds(next.durations[1]);
    setIntention(kind === "focus" ? planActivity ?? "" : "");
  }
  function begin(timestamp: number) {
    if (!selected) return;
    setClock(timestamp);
    setSession({ kind: selected, durationSeconds, startedAt: timestamp, elapsedSeconds: 0, intention: intention.trim() });
  }
  function toggle(timestamp: number) {
    if (!session || remaining === 0) return;
    setClock(timestamp);
    setSession(session.startedAt
      ? { ...session, startedAt: undefined, elapsedSeconds: Math.min(session.durationSeconds, session.elapsedSeconds + Math.max(0, Math.floor((timestamp - session.startedAt) / 1000))) }
      : { ...session, startedAt: timestamp });
  }
  function finish(timestamp: number) {
    if (!session || remaining > 0) return;
    setHistory((current) => [{ kind: session.kind, completedAt: timestamp, durationSeconds: session.durationSeconds }, ...current].slice(0, 50));
    setSession(null);
    setSelected(null);
  }
  function endEarly() { setSession(null); setSelected(null); }

  if (!ready) return <section className="wellbeing-view"><div className="loading-state" role="status"><span>✳</span><p>Getting your reset ready…</p></div></section>;

  return <section className="wellbeing-view animate-in">
    {!selected || !guide ? <>
      <div className="wellbeing-intro"><p className="eyebrow">A MOMENT FOR YOU</p><h1>Make space<br /><em>to reset.</em></h1><p>Choose what would help right now. Every practice is simple, quiet, and yours to leave whenever you want.</p></div>
      <div className="wellbeing-grid">{GUIDES.map((item) => <button type="button" className={`wellbeing-card tone-${item.tone}`} key={item.kind} onClick={() => choose(item.kind)}><span className="wellbeing-symbol">{item.symbol}</span><span className="wellbeing-card-arrow">↗</span><strong>{item.title}</strong><small>{item.short}</small><span className="wellbeing-length">{formatLength(item.durations[1])} to start</span></button>)}</div>
      <p className="wellbeing-footnote">{history.length ? `${history.length} ${history.length === 1 ? "moment" : "moments"} completed on this device.` : "Start with whatever feels useful today."}</p>
    </> : !session ? <div className={`guide-prep tone-${guide.tone}`}>
      <button className="back-link" type="button" onClick={() => setSelected(null)}>← &nbsp; All resets</button>
      <div className="guide-prep-body"><span className="guide-prep-symbol">{guide.symbol}</span><p className="eyebrow">A MOMENT FOR YOU</p><h1>{guide.title}<span>.</span></h1><p>{guide.short}. Take the time you have; there is nothing to get perfect.</p>
        {guide.kind === "focus" && <label className="guide-intention"><span>WHAT WILL YOU FOCUS ON?</span><input maxLength={90} placeholder="One useful thing" value={intention} onChange={(event) => setIntention(event.target.value)} /></label>}
        <div className="guide-duration"><span>HOW LONG?</span><div>{guide.durations.map((value) => <button type="button" key={value} className={durationSeconds === value ? "selected" : ""} aria-pressed={durationSeconds === value} onClick={() => setDurationSeconds(value)}>{formatLength(value)}</button>)}</div></div>
        <button className="button dark" type="button" onClick={() => begin(Date.now())}>Begin {guide.title.toLowerCase()} <span>→</span></button>
      </div>
    </div> : <div className={`guide-active tone-${guide.tone}`}>
      <div className="guide-active-top"><span>{guide.symbol} &nbsp; {guide.title}</span><button type="button" onClick={endEarly}>End session ×</button></div>
      <div className="guide-active-main"><p className="eyebrow">{remaining === 0 ? "A MOMENT COMPLETE" : session.kind === "focus" ? "STAY WITH ONE THING" : "TAKE YOUR TIME"}</p><h1>{remaining === 0 ? "Nicely done." : session.kind === "focus" && session.intention ? session.intention : guide.title}<span>.</span></h1>
        {session.kind === "meditate" && remaining > 0 && <div className={`breathing-orb${session.startedAt ? "" : " paused"}`} aria-hidden="true">✳</div>}
        <p className="guide-step" aria-live="polite">{remaining === 0 ? "Take this calmer pace with you into what comes next." : guide.steps[stepIndex]}</p>
        <div className="guide-timer" role="timer" aria-label={`${formatClock(remaining)} remaining`}>{formatClock(remaining)}</div>
        <div className="guide-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Session progress"><span style={{ width: `${progress}%` }} /></div>
        {remaining === 0 ? <button className="button dark" type="button" onClick={() => finish(Date.now())}>Finish session <span>→</span></button> : <button className="button light" type="button" onClick={() => toggle(Date.now())}>{session.startedAt ? "Pause" : "Resume"}</button>}
        {session.kind === "meditate" && remaining > 0 && <small>Let each breath feel comfortable. You do not need to match the circle.</small>}
      </div>
    </div>}
  </section>;
}
