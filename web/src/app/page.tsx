"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  generatePlan,
  getApiHealth,
  PlanApiError,
  type Activity,
  type ApiHealth,
  type PlanMode,
} from "../lib/plans";

type ApiState = "checking" | "connected" | "unreachable";
type Editing = { index: number; originalKey: string; title: string; description: string };

const minute = (time: string) => {
  const [hour, minutes] = time.split(":").map(Number);
  return hour * 60 + minutes;
};

const timeLabel = (time: string) => {
  const [hour, minutes] = time.split(":").map(Number);
  const twelveHour = hour % 12 || 12;
  return `${twelveHour}:${String(minutes).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};

const durationLabel = (start: string, end: string) => {
  const duration = minute(end) - minute(start);
  return duration >= 60 && duration % 60 === 0 ? `${duration / 60} hr` : `${duration} min`;
};

const itemKey = (item: Activity) => JSON.stringify([item.start_time, item.end_time, item.title]);

function planErrorMessage(error: unknown): string {
  if (!(error instanceof PlanApiError)) {
    return error instanceof Error ? error.message : "Something went wrong. Try again.";
  }
  if (error.kind === "network") return "The plan API can’t be reached. Check the connection, then try again.";
  if (error.kind === "timeout") return "The plan took longer than 30 seconds to generate. Try again.";
  return error.message;
}

export default function Home() {
  const [start, setStart] = useState("14:00");
  const [end, setEnd] = useState("15:30");
  const [mode, setMode] = useState<PlanMode>("demo");
  const [plan, setPlan] = useState<Activity[] | null>(null);
  const [source, setSource] = useState<PlanMode>("demo");
  const [lockedKeys, setLockedKeys] = useState<string[]>([]);
  const [excludedTitles, setExcludedTitles] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [wholePlanLocked, setWholePlanLocked] = useState(false);
  const [apiState, setApiState] = useState<ApiState>("checking");
  const [apiHealth, setApiHealth] = useState<ApiHealth | null>(null);

  const loadingRef = useRef(false);
  const generationIdRef = useRef(0);
  const generationControllerRef = useRef<AbortController | null>(null);
  const healthRequestIdRef = useRef(0);
  const healthControllerRef = useRef<AbortController | null>(null);

  const refreshApiHealth = useCallback(async () => {
    const requestId = ++healthRequestIdRef.current;
    healthControllerRef.current?.abort();
    const controller = new AbortController();
    healthControllerRef.current = controller;

    try {
      const health = await getApiHealth(controller.signal);
      if (requestId !== healthRequestIdRef.current) return;
      setApiHealth(health);
      setApiState("connected");
    } catch (cause) {
      if (requestId !== healthRequestIdRef.current || (cause instanceof PlanApiError && cause.kind === "aborted")) return;
      setApiHealth(null);
      setApiState("unreachable");
    } finally {
      if (requestId === healthRequestIdRef.current) healthControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const initialCheck = window.setTimeout(() => void refreshApiHealth(), 0);
    return () => {
      window.clearTimeout(initialCheck);
      healthRequestIdRef.current += 1;
      generationIdRef.current += 1;
      healthControllerRef.current?.abort();
      generationControllerRef.current?.abort();
    };
  }, [refreshApiHealth]);

  const isLocked = (item: Activity) => wholePlanLocked || lockedKeys.includes(itemKey(item));
  const blockMinutes = minute(end) - minute(start);
  const validBlock = Number.isFinite(blockMinutes) && blockMinutes >= 30 && blockMinutes <= 480;

  function retryApiHealth() {
    setApiState("checking");
    setApiHealth(null);
    void refreshApiHealth();
  }

  async function runGeneration(
    lockedActivities: Activity[],
    blockedTitles: string[],
    preserveKeys: Set<string>,
  ) {
    if (loadingRef.current) return;
    const requestId = ++generationIdRef.current;
    generationControllerRef.current?.abort();
    const controller = new AbortController();
    generationControllerRef.current = controller;
    loadingRef.current = true;
    setLoading(true);
    setError("");
    setEditing(null);

    try {
      const result = await generatePlan({
        startTime: start,
        endTime: end,
        lockedActivities,
        excludedTitles: blockedTitles,
        mode,
      }, controller.signal);
      if (requestId !== generationIdRef.current) return;
      setPlan(result.activities);
      setSource(result.source);
      setLockedKeys(result.activities.filter((item) => preserveKeys.has(itemKey(item))).map(itemKey));
      setExcludedTitles(blockedTitles);
      setWholePlanLocked(false);
    } catch (cause) {
      if (requestId !== generationIdRef.current || (cause instanceof PlanApiError && cause.kind === "aborted")) return;
      setError(planErrorMessage(cause));
      if (cause instanceof PlanApiError && cause.kind === "network") {
        setApiState("unreachable");
        setApiHealth(null);
      }
    } finally {
      if (requestId === generationIdRef.current) {
        loadingRef.current = false;
        generationControllerRef.current = null;
        setLoading(false);
      }
    }
  }

  function onGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validBlock) {
      setError("Choose a same-day block between 30 minutes and 8 hours.");
      return;
    }
    void runGeneration([], [], new Set());
  }

  function toggleLock(item: Activity) {
    const key = itemKey(item);
    setLockedKeys((current) => current.includes(key)
      ? current.filter((value) => value !== key)
      : [...current, key]);
  }

  function veto(item: Activity) {
    if (!plan || isLocked(item) || loading) return;
    const retained = plan.filter((candidate) => candidate !== item);
    const preserved = new Set(lockedKeys);
    const blocked = [...new Set([...excludedTitles, item.title])];
    void runGeneration(retained, blocked, preserved);
  }

  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !plan || loading) return;
    const title = editing.title.trim();
    const description = editing.description.trim();
    if (!title || !description) return;

    const next = [...plan];
    const updated = { ...next[editing.index], title, description };
    next[editing.index] = updated;
    setPlan(next);
    setLockedKeys((current) => [
      ...current.filter((key) => key !== editing.originalKey),
      itemKey(updated),
    ]);
    setEditing(null);
  }

  const availabilityMessage = apiState === "checking"
    ? "Checking the plan API and AI availability."
    : apiState === "unreachable"
      ? "The plan API can’t be reached. Start the API to create Demo plans and check AI availability."
      : apiHealth?.ai_available
        ? "The API is connected and AI mode is available."
        : "The API is connected, but AI mode is unavailable because no API key is configured.";

  return (
    <div className="app-shell">
      <header className="site-header">
        <Link className="brand" href="/" aria-label="Autopilot home">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
          <span>autopilot</span>
        </Link>
        <div className="header-right">
          <span className="phase-pill"><span className="status-dot" /> Phase 1 · Lazy mode</span>
          <span className={`connection-pill ${apiState}`} role="status" aria-live="polite">
            <span className="connection-dot" />
            {apiState === "checking" ? "Checking API" : apiState === "connected" ? "API connected" : "API unavailable"}
          </span>
          <button
            className="connection-retry"
            type="button"
            onClick={retryApiHealth}
            disabled={apiState === "checking" || loading}
          >
            {apiState === "checking" ? "Checking…" : apiState === "unreachable" ? "Retry" : "Refresh"}
          </button>
        </div>
      </header>

      <main>
        {!plan ? (
          <section className="hero" aria-labelledby="heroTitle">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> A little less deciding</div>
              <h1 id="heroTitle">Free time,<br /><em>figured out.</em></h1>
              <p className="hero-lede">Tell us when you’re free. We’ll shape a gentle plan that feels easy to start and even easier to make your own.</p>
              <div className="hero-points">
                <div><span className="point-icon">01</span><span>Pick a time block</span></div>
                <div><span className="point-icon">02</span><span>Get a ready-to-go plan</span></div>
                <div><span className="point-icon">03</span><span>Make it yours</span></div>
              </div>
              <div className="privacy-note"><span aria-hidden="true">⌁</span><span>No account or calendar setup.</span></div>
            </div>

            <form className="setup-card" onSubmit={onGenerate} aria-busy={loading}>
              <div className="card-topline">
                <span className="card-kicker">YOUR NEXT FREE BLOCK</span>
                <span className="sparkle" aria-hidden="true">✦</span>
              </div>
              <h2>Let’s make a plan.</h2>
              <p className="card-subtitle">Just choose a start and end time.</p>

              <div className="field-grid">
                <label className="field">
                  <span>Start time</span>
                  <input type="time" value={start} onChange={(event) => setStart(event.target.value)} required disabled={loading} />
                </label>
                <label className="field">
                  <span>End time</span>
                  <input type="time" value={end} onChange={(event) => setEnd(event.target.value)} required disabled={loading} />
                </label>
              </div>

              <div className="block-preview" aria-live="polite">
                <span>{validBlock ? `A ${durationLabel(start, end)} block, just for you.` : "Choose 30 minutes to 8 hours on the same day."}</span>
                <span aria-hidden="true">✧</span>
              </div>

              <fieldset className="mode-group" disabled={loading}>
                <legend className="group-label">Choose a plan mode</legend>
                <div className="mode-options">
                  <label className={`mode-option${mode === "demo" ? " selected" : ""}`}>
                    <input type="radio" name="mode" value="demo" checked={mode === "demo"} onChange={() => setMode("demo")} />
                    <span className="mode-icon" aria-hidden="true">☁</span>
                    <span className="mode-option-copy"><strong>Demo</strong><small>A ready-to-show plan from the API.</small></span>
                    <span className="mode-check" aria-hidden="true">{mode === "demo" ? "✓" : ""}</span>
                  </label>
                  <label className={`mode-option${mode === "ai" ? " selected" : ""}${apiState !== "connected" || !apiHealth?.ai_available ? " unavailable" : ""}`}>
                    <input
                      type="radio"
                      name="mode"
                      value="ai"
                      checked={mode === "ai"}
                      onChange={() => setMode("ai")}
                      disabled={apiState !== "connected" || !apiHealth?.ai_available}
                    />
                    <span className="mode-icon ai-icon" aria-hidden="true">✦</span>
                    <span className="mode-option-copy"><strong>AI</strong><small>Fresh ideas generated for this block.</small></span>
                    <span className="mode-check" aria-hidden="true">{mode === "ai" ? "✓" : ""}</span>
                  </label>
                </div>
                <p className={`availability-note ${apiState}`} role="status" aria-live="polite">{availabilityMessage}</p>
              </fieldset>

              {error && <p className="error-message" role="alert">{error}</p>}
              <button className="primary-button" type="submit" disabled={loading || !validBlock}>
                <span>{loading ? "Making your plan…" : mode === "ai" ? "Make my AI plan" : "Make my plan"}</span>
                <span aria-hidden="true">{loading ? "◌" : "→"}</span>
              </button>
              <p className="card-footnote">No account. No calendar setup. Just your next step.</p>
            </form>
          </section>
        ) : (
          <section className="plan-view" aria-labelledby="planTitle" aria-busy={loading}>
            <div className="plan-heading">
              <div>
                <button
                  className="text-button back-button"
                  type="button"
                  onClick={() => { setPlan(null); setError(""); }}
                  disabled={loading}
                >
                  <span aria-hidden="true">←</span> Back to setup
                </button>
                <div className="eyebrow"><span className="eyebrow-line" /> YOUR PLAN IS READY</div>
                <h1 id="planTitle">A little plan for<br /><em>your free time.</em></h1>
                <p className="plan-intro">From {timeLabel(start)} to {timeLabel(end)}. Take it one moment at a time.</p>
              </div>
              <div className="plan-summary">
                <span className="summary-icon">{source === "ai" ? "✦" : "☁"}</span>
                <span><strong>{mode === "ai" ? "AI mode" : "Demo mode"}</strong><small>{durationLabel(start, end)} · {source === "ai" ? "Generated by AI" : "Demo plan"}</small></span>
              </div>
            </div>

            <div className="plan-layout">
              <div className={`timeline-panel${wholePlanLocked ? " locked" : ""}`}>
                <div className="panel-heading">
                  <div><span className="section-kicker">YOUR TIMELINE</span><h2>One thing at a time.</h2></div>
                  <span className="total-pill">{durationLabel(start, end)}</span>
                </div>
                {wholePlanLocked && <div className="locked-banner" role="status">✓ Plan locked in. Enjoy your time.</div>}

                <div className="timeline" aria-live="polite">
                  {plan.map((item, index) => (
                    <div className="timeline-item" key={itemKey(item)} style={{ animationDelay: `${index * 45}ms` }}>
                      <time className="timeline-time" dateTime={item.start_time}>{timeLabel(item.start_time)}</time>
                      <span className="timeline-node" aria-hidden="true" />
                      <div className="timeline-card">
                        <div className="activity-top">
                          <span className="activity-icon" aria-hidden="true">{index % 3 === 0 ? "✳" : index % 3 === 1 ? "☼" : "✦"}</span>
                          <div className="activity-body"><h3>{item.title}</h3><p>{item.description}</p></div>
                          <span className="activity-duration">{durationLabel(item.start_time, item.end_time)}</span>
                        </div>
                        {!wholePlanLocked && (
                          <div className="activity-controls">
                            <button type="button" onClick={() => toggleLock(item)} disabled={loading}>{isLocked(item) ? "✓ Locked" : "Lock"}</button>
                            <button type="button" onClick={() => setEditing({ index, originalKey: itemKey(item), title: item.title, description: item.description })} disabled={loading}>Edit</button>
                            {!isLocked(item) && <button className="veto" type="button" onClick={() => veto(item)} disabled={loading}>Veto</button>}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="timeline-end">
                    <time dateTime={end}>{timeLabel(end)}</time>
                    <span className="end-node" />
                    <span>Your time is yours again.</span>
                  </div>
                </div>

                {error && <p className="error-message" role="alert">{error}</p>}
                <div className="plan-actions">
                  <button className="primary-button" type="button" onClick={() => setWholePlanLocked(true)} disabled={wholePlanLocked || loading}>
                    <span>{wholePlanLocked ? "Plan locked in" : "Lock in this plan"}</span><span aria-hidden="true">✓</span>
                  </button>
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      const retained = plan.filter(isLocked);
                      void runGeneration(retained, excludedTitles, new Set(retained.map(itemKey)));
                    }}
                    disabled={wholePlanLocked || loading}
                  >
                    {loading ? "Thinking…" : "Regenerate unlocked"}
                  </button>
                </div>
              </div>

              <aside className="side-panel">
                <div className="side-art" aria-hidden="true"><span className="side-orbit orbit-a" /><span className="side-orbit orbit-b" /><span className="side-sun">✦</span></div>
                <span className="section-kicker">A GENTLE REMINDER</span>
                <h3>Plans can change.<br />That’s the point.</h3>
                <p>Veto anything that doesn’t fit, lock what you love, or edit the details. This time is yours.</p>
                <div className="side-divider" />
                <div className="side-tip"><span>✳</span><p>Small steps count. A good plan leaves room to breathe.</p></div>
              </aside>
            </div>
          </section>
        )}
      </main>

      <footer>
        <span>autopilot <span className="footer-dot">·</span> Make space for your day.</span>
        <span>Made for the moments in between.</span>
      </footer>

      {editing && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) setEditing(null); }}>
          <div className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="editTitle">
            <form onSubmit={saveEdit}>
              <div className="dialog-header">
                <div><span className="section-kicker">MAKE IT YOURS</span><h2 id="editTitle">Edit this moment</h2></div>
                <button className="icon-button" type="button" aria-label="Close" onClick={() => setEditing(null)} disabled={loading}>×</button>
              </div>
              <label className="field">
                <span>Activity</span>
                <input autoFocus maxLength={80} value={editing.title} onChange={(event) => setEditing({ ...editing, title: event.target.value })} required disabled={loading} />
              </label>
              <label className="field">
                <span>Description</span>
                <input maxLength={180} value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} required disabled={loading} />
              </label>
              <p className="dialog-hint">Your times stay in place. Edited moments stay locked during regeneration.</p>
              <div className="dialog-actions">
                <button className="secondary-button" type="button" onClick={() => setEditing(null)} disabled={loading}>Cancel</button>
                <button className="primary-button" type="submit" disabled={loading}><span>Save changes</span></button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
