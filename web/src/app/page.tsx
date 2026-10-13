"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { generateDemo, type Activity } from "../lib/demo-plan";

type PlanResponse = { activities: Activity[]; source: "demo" | "ai"; error?: string };
type Editing = { index: number; title: string; description: string };
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

const minute = (time: string) => { const [h, m] = time.split(":").map(Number); return h * 60 + m; };
const timeLabel = (time: string) => new Date(`2000-01-01T${time}:00`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const durationLabel = (start: string, end: string) => { const n = minute(end) - minute(start); return n >= 60 && n % 60 === 0 ? `${n / 60} hr` : `${n} min`; };
const itemKey = (item: Activity) => `${item.start_time}|${item.end_time}|${item.title}`;

async function generate(start: string, end: string, locked: Activity[] = [], excluded: string[] = []): Promise<PlanResponse> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/plans/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ start_time: start, end_time: end, locked_activities: locked, excluded_titles: excluded }) });
  } catch (cause) {
    if (cause instanceof TypeError) return { activities: generateDemo(start, end, locked, excluded), source: "demo" };
    throw cause;
  }
  let data: PlanResponse;
  try { data = await response.json(); } catch { throw new Error("The plan service sent an unreadable response. Try again."); }
  if (!response.ok) throw new Error(data.error ?? "We couldn't make a plan. Try again.");
  return data;
}

export default function Home() {
  const [start, setStart] = useState("14:00");
  const [end, setEnd] = useState("15:30");
  const [plan, setPlan] = useState<Activity[] | null>(null);
  const [source, setSource] = useState<"demo" | "ai">("demo");
  const [locked, setLocked] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [wholePlanLocked, setWholePlanLocked] = useState(false);
  const isLocked = (item: Activity) => wholePlanLocked || locked.includes(itemKey(item));

  async function runGeneration(items: Activity[] = [], blocked: string[] = []) {
    setLoading(true); setError("");
    try {
      const next = await generate(start, end, items, blocked);
      setPlan(next.activities); setSource(next.source); setExcluded(blocked); setWholePlanLocked(false);
    } catch (cause) {
      setError(cause instanceof TypeError ? "Can't reach the plan service. Start the Go API, then try again." : cause instanceof Error ? cause.message : "Something went wrong. Try again.");
    } finally { setLoading(false); }
  }

  function onGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = minute(end) - minute(start);
    if (count < 30 || count > 480) { setError("Choose a same-day block between 30 minutes and 8 hours."); return; }
    setLocked([]); setExcluded([]); void runGeneration();
  }

  function toggleLock(item: Activity) {
    const key = itemKey(item);
    setLocked(current => current.includes(key) ? current.filter(value => value !== key) : [...current, key]);
  }

  function veto(item: Activity) {
    if (!plan || isLocked(item)) return;
    const blocked = [...new Set([...excluded, item.title])];
    void runGeneration(plan.filter(candidate => candidate !== item), blocked);
  }

  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !plan) return;
    const title = editing.title.trim(), description = editing.description.trim();
    if (!title || !description) return;
    const next = [...plan], updated = { ...next[editing.index], title, description };
    next[editing.index] = updated;
    setPlan(next); setLocked(current => [...new Set([...current, itemKey(updated)])]); setEditing(null);
  }

  const validBlock = minute(end) - minute(start) >= 30 && minute(end) - minute(start) <= 480;

  return <div className="app-shell">
    <header className="site-header"><Link className="brand" href="/" aria-label="Autopilot home"><span className="brand-mark" aria-hidden="true"><span /><span /><span /></span><span>autopilot</span></Link><span className="phase-pill"><span className="status-dot" /> Phase 1 · Lazy mode</span></header>
    <main>{!plan ? <section className="hero" aria-labelledby="heroTitle">
      <div className="hero-copy"><div className="eyebrow"><span className="eyebrow-line" /> A little less deciding</div><h1 id="heroTitle">Free time,<br /><em>figured out.</em></h1><p className="hero-lede">Tell us when you’re free. We’ll shape a gentle plan that feels easy to start and even easier to make your own.</p><div className="hero-points"><div><span className="point-icon">01</span><span>Pick a time block</span></div><div><span className="point-icon">02</span><span>Get a ready-to-go plan</span></div><div><span className="point-icon">03</span><span>Make it yours</span></div></div><div className="privacy-note"><span aria-hidden="true">⌁</span><span>No account or calendar setup.</span></div></div>
      <form className="setup-card" onSubmit={onGenerate}><div className="card-topline"><span className="card-kicker">YOUR NEXT FREE BLOCK</span><span className="sparkle" aria-hidden="true">✦</span></div><h2>Let’s make a plan.</h2><p className="card-subtitle">Just choose a start and end time.</p><div className="field-grid"><label className="field"><span>Start time</span><input type="time" value={start} onChange={event => setStart(event.target.value)} required /></label><label className="field"><span>End time</span><input type="time" value={end} onChange={event => setEnd(event.target.value)} required /></label></div><div className="block-preview" aria-live="polite"><span>{validBlock ? `A ${durationLabel(start, end)} block, just for you.` : "Choose 30 minutes to 8 hours on the same day."}</span><span aria-hidden="true">✧</span></div><div className="field-group mode-group"><span className="group-label">What kind of pace?</span><div className="mode-card" role="status"><span className="mode-icon">☁</span><span><strong>Lazy mode</strong><small>Low pressure. Small wins. Room to breathe.</small></span><span className="mode-check">✓</span></div></div>{error && <p className="error-message" role="alert">{error}</p>}<button className="primary-button" type="submit" disabled={loading}><span>{loading ? "Making your plan…" : "Make my plan"}</span><span aria-hidden="true">{loading ? "◌" : "→"}</span></button><p className="card-footnote">No account. No calendar setup. Just your next step.</p></form>
    </section> : <section className="plan-view" aria-labelledby="planTitle"><div className="plan-heading"><div><button className="text-button back-button" type="button" onClick={() => { setPlan(null); setError(""); }}><span aria-hidden="true">←</span> Back to setup</button><div className="eyebrow"><span className="eyebrow-line" /> YOUR PLAN IS READY</div><h1 id="planTitle">A little plan for<br /><em>your free time.</em></h1><p className="plan-intro">From {timeLabel(start)} to {timeLabel(end)}. Take it one moment at a time.</p></div><div className="plan-summary"><span className="summary-icon">☁</span><span><strong>Lazy mode</strong><small>{durationLabel(start, end)} · {source === "ai" ? "AI plan" : "Demo plan"}</small></span></div></div><div className="plan-layout"><div className={`timeline-panel${wholePlanLocked ? " locked" : ""}`}><div className="panel-heading"><div><span className="section-kicker">YOUR TIMELINE</span><h2>One thing at a time.</h2></div><span className="total-pill">{durationLabel(start, end)}</span></div>{wholePlanLocked && <div className="locked-banner" role="status">✓ Plan locked in. Enjoy your time.</div>}<div className="timeline" aria-live="polite">{plan.map((item, index) => <div className="timeline-item" key={`${item.start_time}-${index}`} style={{ animationDelay: `${index * 45}ms` }}><time className="timeline-time" dateTime={item.start_time}>{timeLabel(item.start_time)}</time><span className="timeline-node" aria-hidden="true" /><div className="timeline-card"><div className="activity-top"><span className="activity-icon" aria-hidden="true">{index % 3 === 0 ? "✳" : index % 3 === 1 ? "☼" : "✦"}</span><div className="activity-body"><h3>{item.title}</h3><p>{item.description}</p></div><span className="activity-duration">{durationLabel(item.start_time, item.end_time)}</span></div>{!wholePlanLocked && <div className="activity-controls"><button type="button" onClick={() => toggleLock(item)}>{isLocked(item) ? "✓ Locked" : "Lock"}</button><button type="button" onClick={() => setEditing({ index, title: item.title, description: item.description })}>Edit</button>{!isLocked(item) && <button className="veto" type="button" onClick={() => veto(item)} disabled={loading}>Veto</button>}</div>}</div></div>)}<div className="timeline-end"><time dateTime={end}>{timeLabel(end)}</time><span className="end-node" /><span>Your time is yours again.</span></div></div>{error && <p className="error-message" role="alert">{error}</p>}<div className="plan-actions"><button className="primary-button" type="button" onClick={() => setWholePlanLocked(true)} disabled={wholePlanLocked || loading}><span>{wholePlanLocked ? "Plan locked in" : "Lock in this plan"}</span><span aria-hidden="true">✓</span></button><button className="secondary-button" type="button" onClick={() => void runGeneration(plan.filter(isLocked), excluded)} disabled={wholePlanLocked || loading}>{loading ? "Thinking…" : "Regenerate unlocked"}</button></div></div><aside className="side-panel"><div className="side-art" aria-hidden="true"><span className="side-orbit orbit-a" /><span className="side-orbit orbit-b" /><span className="side-sun">✦</span></div><span className="section-kicker">A GENTLE REMINDER</span><h3>Plans can change.<br />That’s the point.</h3><p>Veto anything that doesn’t fit, lock what you love, or edit the details. This time is yours.</p><div className="side-divider" /><div className="side-tip"><span>✳</span><p>Small steps count. A good plan leaves room to breathe.</p></div></aside></div></section>}</main>
    <footer><span>autopilot <span className="footer-dot">·</span> Make space for your day.</span><span>Made for the moments in between.</span></footer>
    {editing && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setEditing(null); }}><div className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="editTitle"><form onSubmit={saveEdit}><div className="dialog-header"><div><span className="section-kicker">MAKE IT YOURS</span><h2 id="editTitle">Edit this moment</h2></div><button className="icon-button" type="button" aria-label="Close" onClick={() => setEditing(null)}>×</button></div><label className="field"><span>Activity</span><input autoFocus maxLength={80} value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} required /></label><label className="field"><span>Description</span><input maxLength={180} value={editing.description} onChange={event => setEditing({ ...editing, description: event.target.value })} required /></label><p className="dialog-hint">Your times stay in place. Edited moments are locked during regeneration.</p><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setEditing(null)}>Cancel</button><button className="primary-button" type="submit"><span>Save changes</span></button></div></form></div></div>}
  </div>;
}
