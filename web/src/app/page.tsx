"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { generatePlan, getApiHealth, type Activity } from "../lib/plans";
import { fitRemaining } from "../lib/adaptive-plan";
import AccountPanel from "../components/AccountPanel";
import { useAccount, type Account } from "../hooks/use-account";
import { usePlanStorage } from "../hooks/use-plan-storage";
import type { Item, Session, MustDo } from "../lib/product-types";
import WellbeingStudio from "../components/WellbeingStudio";
import {
  MODES, formatDuration, formatTime, generateLocalPlan, minutesToTime, parsePriorities,
  timeToMinutes, type Budget, type DayMode, type Energy, type Place,
} from "../lib/local-planner";

type Editor = { id: string; title: string; description: string };
const itemKey = (item: Activity) => [item.start_time, item.end_time, item.title, item.description].join("|");
const id = () => crypto.randomUUID();
const modeInfo = (mode: DayMode) => MODES.find((item) => item.id === mode) ?? MODES[0];
function suggestedTimes() {
  const now = new Date();
  let next = Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 15) * 15;
  if (next + 120 > 24 * 60) next = 9 * 60;
  const time = (value: number) => String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
  return { start: time(next), end: time(next + 120) };
}

export default function Home() {
  const account = useAccount();
  return <><AccountPanel account={account} />{account.ready ? <Planner key={account.auth?.user.id ?? "guest"} account={account} /> : <p role="status">Loading your workspace…</p>}</>;
}

function Planner({account}: {account: Account}) {
  const storage = usePlanStorage(account);
  const {session, setSession, history, setHistory, ready} = storage;
  const [tab, setTab] = useState<"plan" | "reset" | "history">("plan");
  const [start, setStart] = useState("14:00");
  const [end, setEnd] = useState("16:00");
  const [mode, setMode] = useState<DayMode>("lazy");
  const [priorities, setPriorities] = useState("");
  const [budget, setBudget] = useState<Budget>("free");
  const [energy, setEnergy] = useState<Energy>("low");
  const [place, setPlace] = useState<Place>("anywhere");
  const [useAI, setUseAI] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Editor | null>(null);
  const [mustDoDurations, setMustDoDurations] = useState<Record<string,number>>({});
  const [changes,setChanges] = useState("");
  const [feedbackSkipped,setFeedbackSkipped] = useState(false);
  const generation = useRef<AbortController | null>(null);
  const [fit, setFit] = useState(0);
  const [energyRating, setEnergyRating] = useState(0);
  const [reuse, setReuse] = useState<boolean | null>(null);
  const [now, setNow] = useState(0);
  const [reminderMessage, setReminderMessage] = useState("");
  const [rescueMessage, setRescueMessage] = useState("");
  const [previousRescue, setPreviousRescue] = useState<Session | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const notifiedItem = useRef("");
  const focusOverlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => generation.current?.abort(), []);
  useEffect(() => {
    if (!ready) return;
    const hydrate = window.setTimeout(() => {
    const saved = session;
    const defaults = storage.me?.profile.preferences;
    const taskList = saved?.mustDos ?? defaults?.must_dos ?? [];
    if (saved) {
      setMode(saved.mode); setStart(saved.start); setEnd(saved.end); setPriorities(saved.priorities ?? "");
      setBudget(saved.budget ?? "free"); setEnergy(saved.energy ?? "low"); setPlace(saved.place ?? "anywhere"); setUseAI(saved.source === "ai");
    } else {
      const times = suggestedTimes(); setStart(times.start); setEnd(times.end);
      if (defaults) { setMode(defaults.day_type); setEnergy(defaults.energy); setBudget(defaults.budget); setPlace(defaults.place); setPriorities(taskList.map(item => item.title).join(", ")); }
    }
    setMustDoDurations(Object.fromEntries(taskList.map(item => [item.title,item.duration_minutes])));
    },0);
    return () => window.clearTimeout(hydrate);
    // Hydrate once per account workspace; editing a plan must not overwrite the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => {
    const controller = new AbortController();
    void getApiHealth(controller.signal).then((health) => setAiAvailable(health.ai_available)).catch(() => setAiAvailable(false));
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (session?.phase !== "running" || !session.timerStartedAt) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [session?.phase, session?.timerStartedAt]);
  useEffect(() => {
    if (!focusOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    focusOverlayRef.current?.querySelector<HTMLButtonElement>(".focus-close")?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setFocusOpen(false); return; }
      if (event.key !== "Tab") return;
      const buttons = Array.from(focusOverlayRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", handleKey);
    return () => { window.removeEventListener("keydown", handleKey); previousFocus?.focus(); };
  }, [focusOpen]);

  const minutes = timeToMinutes(end) - timeToMinutes(start);
  const valid = Number.isFinite(minutes) && minutes >= 30 && minutes <= 480;
  const chosen = modeInfo(mode);
  const mustDos: MustDo[] = parsePriorities(priorities).map(title => ({title, duration_minutes: mustDoDurations[title] ?? 15}));
  const preferences = {day_type: mode,energy,budget,place,must_dos:mustDos};
  const completed = session?.items.filter((item) => item.status === "done").length ?? 0;
  const handled = session?.items.filter((item) => item.status !== "pending").length ?? 0;
  const progress = session?.items.length ? Math.round(handled / session.items.length * 100) : 0;
  const favorites = storage.enabled ? storage.signals.favorite_titles : [];
  const avoided = storage.enabled ? storage.signals.avoided_titles : [];
  const favoriteMode = storage.enabled ? storage.signals.preferred_day_type : null;
  const completedDays = history.filter((entry) => entry.phase === "complete");
  const totalDone = completedDays.reduce((sum, entry) => sum + entry.items.filter((item) => item.status === "done").length, 0);
  const totalActivities = completedDays.reduce((sum, entry) => sum + entry.items.length, 0);
  const active = session?.phase === "running" ? session.items.find((item) => item.id === session.activeItemId && item.status === "pending") ?? session.items.find((item) => item.status === "pending") : undefined;
  const elapsedMs = session ? (session.timerElapsedMs ?? 0) + (session.timerStartedAt ? Math.max(0, now - session.timerStartedAt) : 0) : 0;
  const remainingMs = active ? Math.max(0, (timeToMinutes(active.end_time) - timeToMinutes(active.start_time)) * 60000 - elapsedMs) : 0;
  const remainingLabel = String(Math.floor(remainingMs / 60000)).padStart(2, "0") + ":" + String(Math.floor(remainingMs / 1000) % 60).padStart(2, "0");
  useEffect(() => {
    if (!session?.reminders || !active || remainingMs > 0 || notifiedItem.current === active.id) return;
    notifiedItem.current = active.id;
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification("Time for your next step", { body: `${active.title} is ready to wrap up.`, icon: "/icon.svg" });
    }
  }, [session?.reminders, active, remainingMs]);

  async function buildPlan(retained: Item[] = [], excluded: string[] = [], previous: string[] = [], existing?: Session, quick?: { mode: DayMode; start: string; end: string }) {
    if (working) return;
    const selectedMode = quick?.mode ?? mode;
    const selectedStart = quick?.start ?? start;
    const selectedEnd = quick?.end ?? end;
    const selectedMinutes = timeToMinutes(selectedEnd) - timeToMinutes(selectedStart);
    if (!Number.isFinite(selectedMinutes) || selectedMinutes < 30 || selectedMinutes > 480) { setError("Choose a same-day block between 30 minutes and 8 hours."); return; }
    const request = new AbortController(); generation.current?.abort(); generation.current = request;
    setWorking(true);
    setError("");
    try {
      const fixed: Activity[] = retained.map(({ title, description, start_time, end_time }) => ({ title, description, start_time, end_time }));
      const vetoes = [...new Set([...(existing?.excludedTitles ?? []), ...excluded])];
      const ai = !quick && useAI;
      const requestedMustDos = existing?.mustDos ?? mustDos;
      const activities = ai
        ? (await generatePlan({ startTime: selectedStart, endTime: selectedEnd, lockedActivities: fixed, excludedTitles: vetoes, previousTitles: previous, mode: "ai", dayType: selectedMode,
          preferences: {energy,budget,place,must_dos: requestedMustDos}, personalization: storage.enabled ? {favorite_titles:favorites,avoided_titles:avoided} : undefined }, request.signal)).activities
        : generateLocalPlan({
          mode: selectedMode, startTime: selectedStart, endTime: selectedEnd, seed: Date.now() + Math.floor(Math.random() * 1000),
          lockedActivities: fixed, excludedTitles: vetoes, previousTitles: previous,
          mustDos: requestedMustDos, favoriteTitles: favorites, avoidedTitles: avoided, budget, energy, place,
        });
      if (request.signal.aborted) return;
      const old = new Map(retained.map((item) => [itemKey(item), item]));
      const items: Item[] = activities.map((activity) => old.get(itemKey(activity)) ?? { ...activity, id: id(), locked: false, status: "pending" });
      setSession({
        id: existing?.id ?? id(), createdAt: existing?.createdAt ?? Date.now(),
        mode: selectedMode, start: selectedStart, end: selectedEnd, source: ai ? "ai" : "curated", phase: "review",
        items, priorities, mustDos: requestedMustDos, budget, energy, place, excludedTitles: vetoes, updatedAt: Date.now(),
      });
      if (quick) { setMode(selectedMode); setStart(selectedStart); setEnd(selectedEnd); setUseAI(false); }
      setTab("plan");
    } catch (cause) {
      if (request.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again.");
    } finally { if (!request.signal.aborted) setWorking(false); }
  }
  function createPlan(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void buildPlan(); }
  function quickPlan() {
    const suggested = suggestedTimes();
    const recommended = favoriteMode ?? mode;
    const quickEnd = minutesToTime(timeToMinutes(suggested.start) + 60);
    void buildPlan([], [], [], undefined, { mode: recommended, start: suggested.start, end: quickEnd });
  }
  function updateItem(itemId: string, change: (item: Item) => Item, timestamp: number) {
    if (!session) return;
    const items = session.items.map((item) => item.id === itemId ? change(item) : item);
    const nextActive = items.find((item) => item.id === session.activeItemId && item.status === "pending") ?? items.find((item) => item.status === "pending");
    const activeChanged = session.phase === "running" && nextActive?.id !== session.activeItemId;
    const updated: Session = {
      ...session, items, updatedAt: timestamp,
      ...(activeChanged ? { activeItemId: nextActive?.id, timerStartedAt: nextActive && session.timerStartedAt ? timestamp : undefined, timerElapsedMs: 0 } : {}),
    };
    if (activeChanged) setNow(timestamp);
    if (activeChanged) { setRescueMessage(""); setPreviousRescue(null); }
    setSession(updated);
    if (updated.phase === "complete") setHistory((current) => [updated, ...current.filter((entry) => entry.id !== updated.id)].slice(0, account.auth ? undefined : 20));
  }
  function swap(item: Item) {
    if (!session || item.locked) return;
    void buildPlan(session.items.filter((candidate) => candidate.id !== item.id), [item.title], [], session);
  }
  function regenerate() {
    if (!session) return;
    void buildPlan(session.items.filter((item) => item.locked), [], session.items.filter((item) => !item.locked).map((item) => item.title), session);
  }
  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing?.title.trim() || !editing.description.trim()) return;
    updateItem(editing.id, (item) => ({ ...item, title: editing.title.trim(), description: editing.description.trim(), locked: true }), Date.now());
    setEditing(null);
  }
  function saveFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !fit || !energyRating || reuse === null) return;
    const done: Session = { ...session, items: session.items.map(item => item.status === "done" ? item : {...item,status:"skipped"}), phase: "complete", timerStartedAt: undefined, updatedAt: Date.now(), feedback: { fit, energy: energyRating, reuse, submittedAt: Date.now(), completedItemIds: session.items.filter(item => item.status === "done").map(item => item.id), changes: changes.trim() } };
    setSession(done);
    setHistory((current) => [done, ...current.filter((entry) => entry.id !== done.id)].slice(0, account.auth ? undefined : 20));
  }
  function finishBlock() {
    if (!session) return;
    const finished: Session = { ...session, phase: "complete", timerStartedAt: undefined, updatedAt: Date.now() };
    setSession(finished); setFeedbackSkipped(false); setFit(0); setEnergyRating(0); setReuse(null); setChanges("");
    setFocusOpen(false); setPreviousRescue(null);
    setHistory((current) => [finished, ...current.filter((entry) => entry.id !== finished.id)].slice(0, account.auth ? undefined : 20));
  }
  function newPlan() {
    if (session) setHistory((current) => [session, ...current.filter((entry) => entry.id !== session.id)].slice(0, account.auth ? undefined : 20));
    const suggested = suggestedTimes();
    setStart(suggested.start); setEnd(suggested.end);
    const defaults = storage.me?.profile.preferences;
    setPriorities(defaults?.must_dos.map(item => item.title).join(", ") ?? ""); setMustDoDurations(Object.fromEntries((defaults?.must_dos ?? []).map(item => [item.title,item.duration_minutes])));
    setPlace(defaults?.place ?? "anywhere"); if (defaults) {setMode(defaults.day_type);setBudget(defaults.budget);setEnergy(defaults.energy);} setFeedbackSkipped(false);
    setSession(null); setTab("plan"); setError(""); setEditing(null); setFocusOpen(false); setRescueMessage(""); setPreviousRescue(null);
    setFit(0); setEnergyRating(0); setReuse(null); setUseAI(false);
  }
  function reopen(entry: Session) {
    setFeedbackSkipped(false); setChanges(""); setFit(0); setEnergyRating(0); setReuse(null); setMustDoDurations(Object.fromEntries((entry.mustDos ?? []).map(item => [item.title,item.duration_minutes])));
    setSession(entry); setMode(entry.mode); setStart(entry.start); setEnd(entry.end);
    setPriorities(entry.priorities ?? ""); setBudget(entry.budget ?? "free"); setEnergy(entry.energy ?? "low"); setPlace(entry.place ?? "anywhere");
    setUseAI(entry.source === "ai");
    setTab("plan"); setError(""); setFocusOpen(false); setRescueMessage(""); setPreviousRescue(null);
  }
  function startBlock() {
    if (!session) return;
    const first = session.items.find((item) => item.status === "pending");
    setNow(Date.now());
    setSession({ ...session, phase: "running", activeItemId: first?.id, timerStartedAt: first ? Date.now() : undefined, timerElapsedMs: 0, updatedAt: Date.now() });
  }
  function toggleTimer() {
    if (!session || !active) return;
    const timestamp = Date.now();
    setNow(timestamp);
    setSession({ ...session, timerStartedAt: session.timerStartedAt ? undefined : timestamp, timerElapsedMs: session.timerStartedAt ? elapsedMs : session.timerElapsedMs ?? 0, updatedAt: timestamp });
  }
  function moveLater(itemId: string) {
    if (!session) return;
    const handledItems = session.items.filter((item) => item.status !== "pending");
    const pendingItems = session.items.filter((item) => item.status === "pending" && item.id !== itemId);
    const moved = session.items.find((item) => item.id === itemId && item.status === "pending");
    if (!moved || pendingItems.length === 0) return;
    const ordered = [...handledItems, ...pendingItems, moved];
    let cursor = timeToMinutes(session.start);
    const items = ordered.map((item) => {
      const length = timeToMinutes(item.end_time) - timeToMinutes(item.start_time);
      const updated = { ...item, start_time: minutesToTime(cursor), end_time: minutesToTime(cursor + length) };
      cursor += length;
      return updated;
    });
    setNow(Date.now());
    setRescueMessage(""); setPreviousRescue(null);
    setSession({ ...session, items, activeItemId: pendingItems[0].id, timerStartedAt: session.timerStartedAt ? Date.now() : undefined, timerElapsedMs: 0, updatedAt: Date.now() });
  }
  function shortenRest(minutesLeft: number, timestamp: number) {
    if (!session || session.phase !== "running") return;
    try {
      const adjusted = fitRemaining(session.items, session.start, minutesLeft, parsePriorities(session.priorities), session.mustDos);
      setPreviousRescue({ ...session, timerElapsedMs: elapsedMs, timerStartedAt: session.timerStartedAt ? timestamp : undefined });
      setSession({
        ...session, items: adjusted.items, end: adjusted.end, activeItemId: adjusted.firstPendingId,
        timerStartedAt: session.timerStartedAt ? timestamp : undefined, timerElapsedMs: 0, updatedAt: timestamp,
      });
      setEnd(adjusted.end);
      setNow(timestamp);
      setRescueMessage(adjusted.dropped.length ? `The rest now fits in ${formatDuration(minutesLeft)}. Trimmed ${adjusted.dropped.length} extra ${adjusted.dropped.length === 1 ? "idea" : "ideas"}; your must-dos stayed.` : `The rest now fits in ${formatDuration(minutesLeft)}.`);
    } catch (cause) {
      setRescueMessage(cause instanceof Error ? cause.message : "Could not adjust this plan.");
    }
  }
  function undoShortenRest() {
    if (!previousRescue) return;
    const timestamp = Date.now();
    setSession({ ...previousRescue, timerStartedAt: previousRescue.timerStartedAt ? timestamp : undefined, updatedAt: timestamp });
    setEnd(previousRescue.end);
    setNow(timestamp);
    setPreviousRescue(null);
    setRescueMessage("Previous plan restored.");
  }
  function openReset(timestamp: number) {
    if (session?.phase === "running" && session.timerStartedAt) {
      setSession({
        ...session, timerStartedAt: undefined,
        timerElapsedMs: (session.timerElapsedMs ?? 0) + Math.max(0, timestamp - session.timerStartedAt),
        updatedAt: timestamp,
      });
    }
    setFocusOpen(false);
    setTab("reset");
  }
  async function enableReminders() {
    if (!session) return;
    if (!("Notification" in window)) { setReminderMessage("This browser does not support reminders."); return; }
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      setSession({ ...session, reminders: true, updatedAt: Date.now() });
      setReminderMessage("Reminders are on while this page is open.");
    } else setReminderMessage("Notifications were not enabled in your browser.");
  }
  async function sharePlan() {
    if (!session) return;
    const lines = [`${modeInfo(session.mode).name} · ${formatTime(session.start)}–${formatTime(session.end)}`, ...session.items.map((item) => `${formatTime(item.start_time)} ${item.title} — ${item.description}`)];
    const content = lines.join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "My Autopilot plan", text: content });
      else { await navigator.clipboard.writeText(content); setReminderMessage("Plan copied. Paste it wherever you like."); }
    } catch { /* The user can dismiss the share sheet. */ }
  }

  return <div className="app-shell">
    <header className="site-header">
      <button className="brand" type="button" onClick={() => setTab("plan")}><span className="brand-icon">✳</span>autopilot<span className="brand-dot">.</span></button>
      <nav aria-label="Main navigation"><button type="button" className={tab === "plan" ? "active" : ""} onClick={() => setTab("plan")}>Plan</button><button type="button" className={tab === "reset" ? "active" : ""} onClick={() => openReset(Date.now())}>Reset</button><button type="button" className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>Your days{history.length > 0 && <span className="nav-count">{history.length}</span>}</button></nav>
      <span className="header-status"><i /> Made for real life</span>
    </header>

    <main>
      {storage.error && <div className="sync-banner" role="status">{storage.error}{!ready && <button type="button" onClick={() => void storage.initialize()}>Retry loading account</button>}</div>}
      {ready && <details className="learning-panel"><summary>{account.auth ? "Account defaults & personalization" : "Personalization on this device"}</summary><p>Learn from your check-ins to suggest activities and a pace you like.</p><label><input type="checkbox" checked={storage.enabled} onChange={storage.toggleLearning} /> Use feedback to personalize suggestions</label><p>Favorites: {storage.signals.favorite_titles.join(", ") || "None yet"}</p><p>Avoided: {storage.signals.avoided_titles.join(", ") || "None yet"}</p><p>{storage.signals.feedback_count} check-ins · Preferred pace: {storage.signals.preferred_day_type ? modeInfo(storage.signals.preferred_day_type).name : "Still learning"}</p><button className="button light" type="button" onClick={() => void storage.resetLearning()}>Reset learning</button>{account.auth && <><p>Saved defaults: {storage.me?.profile.preferences ? `${modeInfo(storage.me.profile.preferences.day_type).name}, ${storage.me.profile.preferences.energy} energy, ${storage.me.profile.preferences.budget} budget, ${storage.me.profile.preferences.place}` : "Loading…"}</p><button className="button light" type="button" onClick={() => void storage.profileChange({preferences})}>Save current choices as defaults</button>{storage.guestCount > 0 && <><p>{storage.guestCount} guest plans are available on this device. Importing keeps the originals and pauses timers and reminders.</p><button className="button dark" type="button" onClick={() => void storage.importGuest()}>Import guest plans</button></>}</>}</details>}
      {account.auth && Object.entries(storage.sync).map(([id,state]) => <div className="sync-banner" role="status" key={id}>{state.status === "saved" ? "Plan saved" : state.status === "pending" ? "Saving plan…" : state.message}{state.status === "error" && <button type="button" onClick={() => storage.retry(id)}>Retry save</button>}{state.status === "conflict" && <><button type="button" onClick={() => void storage.resolveConflict(id,true)}>Save my version over latest</button><button type="button" onClick={() => void storage.resolveConflict(id,false)}>Use latest saved version</button></>}</div>)}

      {!ready ? <div className="loading-state" role="status"><span>✳</span><p>Picking up where you left off…</p></div> : tab === "reset" ? <WellbeingStudio planActivity={active?.title} /> : tab === "history" ? <section className="history-view animate-in">
        <p className="eyebrow">THE DAYS YOU MADE YOURS</p>
        <div className="history-head"><div><h1>Your days<span>.</span></h1><p>Small blocks, well spent. {account.auth ? "Your saved plans follow your account; open one to share it." : "Your plans stay on this device; open one to share it."}</p></div><button className="button dark" type="button" onClick={newPlan}>Make a new plan <span>→</span></button></div>
        {completedDays.length > 0 && <div className="insight-strip"><div><strong>{completedDays.length}</strong><span>Blocks finished</span></div><div><strong>{totalActivities ? Math.round(totalDone / totalActivities * 100) + "%" : "—"}</strong><span>Activities done</span></div><div><strong>{favoriteMode ? modeInfo(favoriteMode).name : "Still learning"}</strong><span>Your favorite pace</span></div></div>}
        {history.length ? <div className="history-grid">{history.map((entry) => <button className="history-card" type="button" key={entry.id} onClick={() => reopen(entry)}>
          <span className={"history-symbol tone-" + modeInfo(entry.mode).tone}>{modeInfo(entry.mode).symbol}</span>
          <small>{new Date(entry.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}{entry.phase !== "complete" ? " · " + (entry.phase === "review" ? "Draft" : "In progress") : ""}</small>
          <strong>{modeInfo(entry.mode).name}</strong><span>{formatTime(entry.start)} – {formatTime(entry.end)}</span>
          <span className="history-foot">{entry.items.filter((item) => item.status === "done").length} of {entry.items.length} done <b>↗</b></span>
        </button>)}</div> : <div className="empty-state"><span>✳</span><h2>A fresh start looks good on you.</h2><p>Your first plan will appear here when you start a new one.</p><button className="button dark" type="button" onClick={newPlan}>Plan your time →</button></div>}
      </section> : !session ? <div className="setup-view animate-in">
        <section className="intro">
          <p className="eyebrow">A LITTLE LESS DECIDING</p>
          <h1>Make room for<br /><em>what matters.</em></h1>
          <p className="hero-copy">Your free time has potential. Pick a feeling, set a time, and we’ll take care of what comes next.</p>
          <div className="quick-start"><button className="button dark" type="button" disabled={working} onClick={quickPlan}>✳ &nbsp; Pick for me <span>→</span></button><span>A simple 60-minute plan shaped by your choices.</span></div>
          <div className="section-title"><small>01 / PICK YOUR PACE</small><h2>How do you want to feel?</h2><p>There’s no wrong kind of day.</p></div>
          <div className="mode-grid" role="group" aria-label="Choose a day mode">{MODES.map((option) => <button
            type="button" key={option.id} aria-pressed={mode === option.id}
            className={"mode-card tone-" + option.tone + (mode === option.id ? " selected" : "")}
            onClick={() => { setMode(option.id); setError(""); }}>
            <span className="mode-top"><span className="mode-symbol">{option.symbol}</span><span className="mode-check">{mode === option.id ? "✓" : ""}</span></span>
            <strong>{option.name}</strong><small>{option.short}</small>
          </button>)}</div>
          <p className="mode-description"><span className={"mode-dot tone-" + chosen.tone} />{chosen.description}</p>
        </section>
        <aside className="planner-side">
          <form className="planner-card" onSubmit={createPlan}>
            <div className="card-top"><span>02 / MAKE IT YOURS</span><span className="card-asterisk">✳</span></div>
            <h2>Your next block<span>.</span></h2><p>Just enough structure to get on with living.</p>
            <label className="field-title">WHEN ARE YOU FREE?</label>
            <div className="time-fields"><label><span>From</span><input type="time" value={start} onChange={(event) => setStart(event.target.value)} required /></label><span>→</span><label><span>Until</span><input type="time" value={end} onChange={(event) => setEnd(event.target.value)} required /></label></div>
            <p className={"duration-note" + (!valid ? " invalid" : "")}>◷ &nbsp;{valid ? formatDuration(minutes) + " of time, all yours" : "Choose 30 minutes to 8 hours on the same day"}</p>
            <label className="text-field"><span>{mode === "focus" ? "ANY MUST-DOS?" : mode === "errands" ? "ANY ERRANDS TO INCLUDE?" : "ANYTHING TO INCLUDE?"}</span><textarea rows={2} maxLength={486} placeholder={mode === "focus" ? "e.g. Study for exam, draft proposal" : mode === "errands" ? "e.g. Groceries, pick up package" : "e.g. Call Sam, read outside"} value={priorities} onChange={(event) => setPriorities(event.target.value)} /><small>Optional · up to four, separated by commas or new lines.</small></label>{mustDos.map(task => <label className="must-do-duration" key={task.title}><span>{task.title} · minutes</span><input aria-label={task.title+" duration in minutes"} type="number" required min={1} max={480} value={task.duration_minutes} onChange={event => setMustDoDurations(current => ({...current,[task.title]:Number(event.target.value)}))} /></label>)}
            <details className="personal-details"><summary>More preferences <span>⌄</span></summary><div className="preference"><span className="field-title">ENERGY RIGHT NOW</span><div className="segmented">{(["low", "medium", "high"] as Energy[]).map((value) => <button type="button" key={value} className={energy === value ? "selected" : ""} onClick={() => setEnergy(value)}>{value}</button>)}</div></div><div className="preference"><span className="field-title">BUDGET</span><div className="segmented">{(["free", "low", "flexible"] as Budget[]).map((value) => <button type="button" key={value} className={budget === value ? "selected" : ""} onClick={() => setBudget(value)}>{value === "low" ? "under $25" : value}</button>)}</div></div><div className="preference"><span className="field-title">WHERE?</span><div className="segmented">{(["anywhere", "home", "outside"] as Place[]).map((value) => <button type="button" key={value} className={place === value ? "selected" : ""} onClick={() => setPlace(value)}>{value}</button>)}</div></div></details>
            <div className="preference"><span className="field-title">IDEA SOURCE</span><div className="source-options"><button type="button" className={!useAI ? "selected" : ""} aria-pressed={!useAI} onClick={() => setUseAI(false)}><span>✳</span><strong>Curated</strong><small>Works right away</small></button><button type="button" className={useAI ? "selected" : ""} aria-pressed={useAI} onClick={() => setUseAI(true)}><span>✦</span><strong>AI ideas</strong><small>{aiAvailable ? "Uses your preferences" : "Requires available AI service"}</small></button></div></div>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="button dark generate" type="submit" disabled={!valid || working}>{working ? "Making your plan…" : "Make my plan"} <span>→</span></button>
            <p className="privacy-note">♙ &nbsp;{account.auth ? "Plans save to your account." : "Your guest plans stay on this device."}</p>
          </form>
          <div className="side-quote"><span>“</span><p>Less time deciding.<br />More time actually doing.</p></div>
        </aside>
      </div> : <div className="session-view animate-in">
        <div className="session-top"><button type="button" className="back-link" onClick={newPlan}>← &nbsp; New plan</button><span>{new Date(session.createdAt).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</span></div>
        <div className="session-heading"><div><p className="eyebrow">YOUR DAY, YOUR WAY</p><h1>{session.phase === "complete" ? "A day well spent" : session.phase === "running" ? "You’re in motion" : "Here’s your plan"}<span>.</span></h1><p>{session.phase === "review" ? "Make it feel right, then start when you’re ready." : session.phase === "running" ? "One thing at a time. You’ve got this." : "Take a breath and see what you made happen."}</p></div><div className={"session-mode tone-" + modeInfo(session.mode).tone}><span>{modeInfo(session.mode).symbol}</span><div><strong>{modeInfo(session.mode).name}</strong><small>{formatTime(session.start)} – {formatTime(session.end)}</small></div></div></div>
        <div className="session-layout">
          <section className="timeline-panel" aria-labelledby="timeline-title"><div className="panel-heading"><div><small>THE FLOW</small><h2 id="timeline-title">Your timeline</h2></div><span>{formatDuration(timeToMinutes(session.end) - timeToMinutes(session.start))}</span></div>
            <div className="timeline">{session.items.map((item, index) => <article className={"activity-row" + (item.status === "pending" ? "" : " is-" + item.status)} key={item.id}>
              <div className="activity-time"><time dateTime={item.start_time}>{formatTime(item.start_time)}</time><i /></div>
              <div className="activity-card"><div className="activity-meta"><span className={"activity-number tone-" + modeInfo(session.mode).tone}>{String(index + 1).padStart(2, "0")}</span><span>{formatDuration(timeToMinutes(item.end_time) - timeToMinutes(item.start_time))}</span></div><h3>{item.title}</h3><p>{item.description}</p>
                {session.phase === "review" ? <div className="activity-actions"><button type="button" onClick={() => updateItem(item.id, (current) => ({ ...current, locked: !current.locked }), Date.now())}>{item.locked ? "▣ Locked" : "◇ Lock"}</button><button type="button" onClick={() => setEditing({ id: item.id, title: item.title, description: item.description })}>✎ Edit</button><button type="button" disabled={item.locked || working} onClick={() => swap(item)}>↻ Swap</button></div> : <div className="activity-actions"><button type="button" className={item.status === "done" ? "selected-action" : ""} onClick={() => updateItem(item.id, (current) => ({ ...current, status: current.status === "done" ? "pending" : "done" }), Date.now())}>✓ {item.status === "done" ? "Done" : "Mark done"}</button><button type="button" className={item.status === "skipped" ? "selected-action" : ""} onClick={() => updateItem(item.id, (current) => ({ ...current, status: current.status === "skipped" ? "pending" : "skipped" }), Date.now())}>{item.status === "skipped" ? "Skipped" : "Skip"}</button>{session.phase === "running" && active?.id === item.id && session.items.filter((candidate) => candidate.status === "pending").length > 1 && <button type="button" onClick={() => moveLater(item.id)}>↪ Move later</button>}</div>}
              </div>
            </article>)}<div className="timeline-end"><time dateTime={session.end}>{formatTime(session.end)}</time><span>End of your block</span></div></div>
            {error && <p className="error" role="alert">{error}</p>}
          </section>
          <aside className="summary-side"><div className="summary-card"><small>AT A GLANCE</small><div className="progress-display"><div className="progress-ring" style={{ background: "conic-gradient(#695dce " + progress + "%, #ebe9f2 0)" }}><span>{progress}%</span></div><div><strong>{session.phase === "review" ? "Ready when you are" : session.phase === "complete" ? "Nicely done" : "Keep going"}</strong><p>{session.phase === "review" ? "A little structure goes a long way." : completed + " of " + session.items.length + " activities done"}</p></div></div><div className="summary-stats"><div><strong>{session.items.length}</strong><span>Activities</span></div><div><strong>{formatDuration(timeToMinutes(session.end) - timeToMinutes(session.start))}</strong><span>Free time</span></div></div>
            {session.phase === "review" && <><button className="button dark full" type="button" onClick={startBlock}>Start this block <span>→</span></button><button className="button light full" type="button" onClick={regenerate} disabled={working}>↻ &nbsp;{working ? "Making a new plan…" : "Regenerate unlocked"}</button><p className="summary-hint">Locked activities stay where they are.</p></>}
            {session.phase === "running" && <><div className="now-card"><small>RIGHT NOW</small>{active ? <><strong>{active.title}</strong><div className="now-time" aria-live="off">{remainingLabel}</div><p>{remainingMs === 0 ? "Time is up. Mark it done or move it later." : session.timerStartedAt ? "One thing at a time." : "Paused. Resume when you’re ready."}</p><button className="button light full" type="button" onClick={toggleTimer}>{session.timerStartedAt ? "Pause timer" : "Resume timer"}</button><button className="focus-launch" type="button" onClick={() => setFocusOpen(true)}>Open focus view →</button></> : <><strong>All activities handled</strong><p>Ready to finish your block?</p></>}</div><details className="rescue-details"><summary>Plans changed? Fit the rest <span>⌄</span></summary><p>How much time should the unfinished activities take?</p><div className="rescue-choices">{[15, 30, 60].map((value) => <button type="button" key={value} onClick={() => shortenRest(value, Date.now())}>{value} min</button>)}</div><small>Completed steps and your must-dos stay in the plan.</small>{rescueMessage && <p className="rescue-message" role="status">{rescueMessage}</p>}{previousRescue && <button className="rescue-undo" type="button" onClick={undoShortenRest}>Undo change</button>}</details><button className="button dark full" type="button" onClick={finishBlock}>Finish this block <span>→</span></button><button className="button light full" type="button" onClick={session.reminders ? () => setSession({ ...session, reminders: false, updatedAt: Date.now() }) : enableReminders}>{session.reminders ? "Reminders on · turn off" : "Enable reminders"}</button><p className="summary-hint">Reminders work while this page is open.</p></>}
            {session.phase === "complete" && <button className="button dark full" type="button" onClick={newPlan}>Plan another block <span>→</span></button>}
            {account.auth && <button className="share-button" type="button" disabled={storage.sync[session.id]?.status !== "saved" && Boolean(storage.sync[session.id])} onClick={() => void storage.deletePlan(session.id)}>Delete saved plan</button>}<button className="share-button" type="button" onClick={sharePlan}>↗ Share this plan</button><button className="reset-shortcut" type="button" onClick={() => openReset(Date.now())}>✳ &nbsp; Take a short reset</button>{reminderMessage && <p className="summary-hint" role="status">{reminderMessage}</p>}
          </div>
          {session.phase === "complete" && !feedbackSkipped && <div className="feedback-card">{session.feedback ? <><span className="feedback-heart">♡</span><h2>Thanks for checking in.</h2><p>Your feedback helps shape future suggestions when personalization is enabled.</p><div className="feedback-done">✓ &nbsp;Feedback saved</div></> : <form onSubmit={saveFeedback}><small>A QUICK CHECK-IN</small><h2>How did it feel?</h2><p>Help your next plan feel more like you. This check-in is optional.</p><fieldset className="completion-list"><legend>Which activities did you complete?</legend>{session.items.map(item => <label key={item.id}><input type="checkbox" checked={item.status === "done"} onChange={event => updateItem(item.id,current => ({...current,status:event.target.checked ? "done" : "skipped"}),Date.now())} />{item.title}</label>)}</fieldset><div className="rating"><strong>Did this plan fit your day?</strong><div>{[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} className={fit === value ? "selected" : ""} aria-label={"Fit " + value + " out of 5"} aria-pressed={fit === value} onClick={() => setFit(value)}>{value}</button>)}</div><span>Not quite <b>Perfectly</b></span></div><div className="rating"><strong>How was your energy?</strong><div>{[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} className={energyRating === value ? "selected" : ""} aria-label={"Energy " + value + " out of 5"} aria-pressed={energyRating === value} onClick={() => setEnergyRating(value)}>{value}</button>)}</div><span>Low <b>High</b></span></div><div className="rating"><strong>Would you do a day like this again?</strong><div className="choice"><button type="button" className={reuse === true ? "selected" : ""} onClick={() => setReuse(true)}>Yes</button><button type="button" className={reuse === false ? "selected" : ""} onClick={() => setReuse(false)}>Not today</button></div></div><label className="text-field"><span>What would you change next time?</span><textarea rows={3} maxLength={1000} value={changes} onChange={event => setChanges(event.target.value)} /></label><button type="button" className="button light full" onClick={() => setFeedbackSkipped(true)}>Skip check-in</button><button className="button dark full" type="submit" disabled={!fit || !energyRating || reuse === null}>Save check-in <span>→</span></button></form>}</div>}
          <div className="gentle-note">♡ &nbsp; A plan is a guide, not a test. Change course whenever you need.</div>
          </aside>
        </div>
      </div>}
    </main>
    <footer><strong>autopilot<span>.</span></strong><span>Less deciding. More living.</span><span>Made for the in-between moments.</span></footer>
    {editing && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(null); }}><form className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-title" onSubmit={saveEdit}><div className="modal-head"><div><small>MAKE IT YOURS</small><h2 id="edit-title">Edit activity</h2></div><button type="button" aria-label="Close editor" onClick={() => setEditing(null)}>×</button></div><label><span>Activity</span><input autoFocus maxLength={80} required value={editing.title} onChange={(event) => setEditing({ ...editing, title: event.target.value })} /></label><label><span>Details</span><textarea rows={3} maxLength={180} required value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} /></label><p>Your edited activity will stay locked in this plan.</p><div className="modal-actions"><button className="button light" type="button" onClick={() => setEditing(null)}>Cancel</button><button className="button dark" type="submit">Save changes ✓</button></div></form></div>}
    {focusOpen && session?.phase === "running" && <div className="focus-overlay" ref={focusOverlayRef} role="dialog" aria-modal="true" aria-labelledby="focus-title"><button className="focus-close" type="button" autoFocus aria-label="Close focus view" onClick={() => setFocusOpen(false)}>×</button><div className="focus-content"><div className="focus-mark">✳</div><p className="eyebrow">ONE THING AT A TIME</p>{active ? <><h2 id="focus-title">{active.title}</h2><p className="focus-description">{active.description}</p><div className="focus-clock" aria-live="off">{remainingLabel}</div><p className="focus-status">{remainingMs === 0 ? "Ready for the next step?" : session.timerStartedAt ? "You can pause whenever you need." : "Take your time. The timer is paused."}</p><div className="focus-actions"><button className="button dark" type="button" onClick={() => updateItem(active.id, (item) => ({ ...item, status: "done" }), Date.now())}>Done, next →</button><button className="button light" type="button" onClick={toggleTimer}>{session.timerStartedAt ? "Pause" : "Resume"}</button></div><div className="focus-secondary">{session.items.filter((item) => item.status === "pending").length > 1 && <button type="button" onClick={() => moveLater(active.id)}>Move later</button>}<button type="button" onClick={() => updateItem(active.id, (item) => ({ ...item, status: "skipped" }), Date.now())}>Skip this</button></div></> : <><h2 id="focus-title">You made it through.</h2><p className="focus-description">Every step counts, even the ones you changed.</p><button className="button dark" type="button" onClick={finishBlock}>Finish this block →</button></>}<span className="focus-progress">{handled} of {session.items.length} activities handled</span></div></div>}
  </div>;
}
