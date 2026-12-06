"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { generatePlan, getApiHealth, type Activity, type PlanMode } from "@/lib/plans";
import { fitRemaining } from "@/lib/adaptive-plan";
import AccountPanel from "@/components/AccountPanel";
import { MOCK_MODE } from "@/lib/dev-mock/mock-mode";
import { useAccount, type Account } from "@/hooks/use-account";
import { usePlanStorage } from "@/hooks/use-plan-storage";
import { GROUP_SHARE_KEY } from "@/lib/group-api";
import type { Item, Session, MustDo } from "@/lib/product-types";
import WellbeingStudio from "@/components/WellbeingStudio";
import { Composer } from "@/components/social/Composer";
import { Feed } from "@/components/social/Feed";
import { useSocial } from "@/hooks/use-social";
import { sessionsOnDay } from "@/lib/post-templates";
import type { PostKind } from "@/lib/social-api";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Lock, PenLine, RefreshCw, Shuffle, Sparkles } from "lucide-react";
import { ThinkingShimmer } from "@/components/agents/loading-states/thinking-shimmer";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { Button } from "@/components/motion/button/base";
import { StatefulButton } from "@/components/motion/button/stateful";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { Input } from "@/components/motion/input";
import { NumberTicker } from "@/components/motion/number-ticker";
import { BrandMark } from "@/components/site-chrome";
import { DisplayText } from "@/components/brut/display-text";
import { cn } from "@/lib/utils";
import { claudeModelLabel, useDevAi } from "@/lib/dev-ai";
import { DEV_TOOLS } from "@/lib/dev-tools";
import {
  MODES, formatDuration, formatTime, generateLocalPlan, minutesToTime, parsePriorities,
  normalizeActivityTitle, timeToMinutes, type Budget, type DayMode, type Energy, type Place,
} from "@/lib/local-planner";

type Editor = { id: string; title: string; description: string };
const itemKey = (item: Activity) => [item.start_time, item.end_time, item.title, item.description].join("|");
const id = () => crypto.randomUUID();
const BTN = "brut-btn";
// Dev-only mock login, split into its own chunk that production never requests.
const MockAccountPanel = lazy(() => import("@/components/MockAccountPanel"));
const modeInfo = (mode: DayMode) => MODES.find((item) => item.id === mode) ?? MODES[0];
const normalizedTitle = normalizeActivityTitle;
function isValidMustDoTitle(title: string) {
  const trimmed = title.trim();
  return Array.from(trimmed).length >= 1 && Array.from(trimmed).length <= 120 && !/\p{Cc}/u.test(trimmed) && normalizedTitle(trimmed) !== "";
}
function restoreMustDos(value: unknown, legacyTitles = ""): MustDo[] {
  if (Array.isArray(value) && value.length) {
    return value.flatMap((item) => {
      if (typeof item !== "object" || item === null || Array.isArray(item)) return [];
      const mustDo = item as Partial<MustDo>;
      if (typeof mustDo.title !== "string" || typeof mustDo.duration_minutes !== "number") return [];
      return [{ title: mustDo.title, duration_minutes: mustDo.duration_minutes }];
    }).slice(0, 4);
  }
  return parsePriorities(legacyTitles).map((title) => ({ title, duration_minutes: 15 }));
}
function suggestedTimes() {
  const now = new Date();
  let next = Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 15) * 15;
  if (next + 120 > 24 * 60) next = 9 * 60;
  const time = (value: number) => String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
  return { start: time(next), end: time(next + 120) };
}

export default function Home() {
  const account = useAccount();
  return <>{MOCK_MODE ? <Suspense fallback={<div className="account-shell" />}><MockAccountPanel account={account} /></Suspense> : <AccountPanel account={account} />}{account.ready ? <Planner key={account.auth?.user.id ?? "guest"} account={account} /> : <p role="status" className="workspace-loading"><ThinkingShimmer>Loading your workspace…</ThinkingShimmer></p>}</>;
}

function Planner({account}: {account: Account}) {
  const router = useRouter();
  const storage = usePlanStorage(account);
  const social = useSocial(account);
  const [composer, setComposer] = useState<{ open: boolean; kind: PostKind }>({ open: false, kind: "block" });
  const {session, setSession, history, setHistory, ready} = storage;
  const [tab, setTab] = useState<"plan" | "reset" | "history" | "feed">("plan");
  const [start, setStart] = useState("14:00");
  const [end, setEnd] = useState("16:00");
  const [mode, setMode] = useState<DayMode>("lazy");
  const [mustDos, setMustDos] = useState<MustDo[]>([]);
  const [budget, setBudget] = useState<Budget>("free");
  const [energy, setEnergy] = useState<Energy>("low");
  const [place, setPlace] = useState<Place>("anywhere");
  const [useAI, setUseAI] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [clientKeysAllowed, setClientKeysAllowed] = useState(false);
  const devAi = useDevAi();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Editor | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState("");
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
    const taskList = saved ? restoreMustDos(saved.mustDos, saved.priorities ?? "") : defaults?.must_dos ?? [];
    if (saved) {
      setMode(saved.mode); setStart(saved.start); setEnd(saved.end); setMustDos(taskList);
      setBudget(saved.budget ?? "free"); setEnergy(saved.energy ?? "low"); setPlace(saved.place ?? "anywhere"); setUseAI(saved.source === "ai"); storage.setEngine(saved.source === "ai" ? "ai" : "curated");
    } else {
      const times = suggestedTimes(); setStart(times.start); setEnd(times.end);
      if (defaults) { setMode(defaults.day_type); setEnergy(defaults.energy); setBudget(defaults.budget); setPlace(defaults.place); }
      setMustDos(taskList); setUseAI(storage.engine === "ai");
    }
    },0);
    return () => window.clearTimeout(hydrate);
    // Hydrate once per account workspace; editing a plan must not overwrite the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => {
    const controller = new AbortController();
    void getApiHealth(controller.signal)
      .then((health) => { setAiAvailable(health.ai_available); setClientKeysAllowed(health.client_ai_keys); })
      .catch(() => { setAiAvailable(false); setClientKeysAllowed(false); });
    return () => controller.abort();
    // Re-check when the dev Claude key changes so a freshly started API is picked up.
  }, [devAi.apiKey]);
  // A developer Claude key (dev tools panel) makes AI ideas available through the local API.
  const devClaude = DEV_TOOLS && clientKeysAllowed && devAi.apiKey !== "";
  const aiReady = aiAvailable || devClaude;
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
  const preferences = {day_type: mode,energy,budget,place,must_dos:mustDos};
  const mustDoTitleKeys = new Set<string>();
  const mustDosValid = mustDos.length <= 4 && mustDos.every((item) => {
    const titleKey = normalizedTitle(item.title);
    const valid = isValidMustDoTitle(item.title) && !mustDoTitleKeys.has(titleKey) && Number.isInteger(item.duration_minutes) && item.duration_minutes >= 1 && item.duration_minutes <= 480;
    mustDoTitleKeys.add(titleKey);
    return valid;
  });
  const mustDosFit = mustDos.reduce((sum, item) => sum + (Number.isInteger(item.duration_minutes) ? item.duration_minutes : 0), 0) <= minutes;
  const canCreatePlan = valid && mustDosValid && mustDosFit;
  const requiredKeys = new Set((session ? restoreMustDos(session.mustDos, session.priorities) : []).map((item) => normalizedTitle(item.title)));
  const isRequiredActivity = (item: Item) => requiredKeys.has(normalizedTitle(item.title));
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
  const todaySessions = sessionsOnDay([session, ...history]);
  function openComposer(kind: PostKind) { setFocusOpen(false); setComposer({ open: true, kind }); }
  const handleEditOpenChange = useCallback((open: boolean) => {
    if (!open) setEditOpen(false);
  }, []);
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
      const savedMustDos = existing ? restoreMustDos(existing.mustDos, existing.priorities ?? "") : mustDos;
      const vetoedTitles = new Set(vetoes.map(normalizedTitle));
      const selectedMustDos = savedMustDos.filter((item) => !vetoedTitles.has(normalizedTitle(item.title)));
      if (!selectedMustDos.every((item) => isValidMustDoTitle(item.title) && Number.isInteger(item.duration_minutes) && item.duration_minutes >= 1 && item.duration_minutes <= 480)) {
        throw new Error("Each must-do needs a title of 1–120 characters and a duration from 1 to 480 minutes.");
      }
      const lockedKeys = new Set(fixed.map((item) => normalizedTitle(item.title)));
      const fixedMinutes = fixed.reduce((sum, item) => sum + timeToMinutes(item.end_time) - timeToMinutes(item.start_time), 0);
      const unmatchedMustDos = selectedMustDos.filter((item) => !lockedKeys.has(normalizedTitle(item.title)));
      const unmatchedMustDoMinutes = unmatchedMustDos.reduce((sum, item) => sum + item.duration_minutes, 0);
      for (const required of selectedMustDos) {
        const lock = fixed.find((item) => normalizedTitle(item.title) === normalizedTitle(required.title));
        if (lock && timeToMinutes(lock.end_time) - timeToMinutes(lock.start_time) !== required.duration_minutes) {
          throw new Error(`The locked duration for “${required.title}” differs from its must-do duration. Unlock it or adjust the duration.`);
        }
      }
      if (unmatchedMustDoMinutes > selectedMinutes - fixedMinutes) {
        throw new Error("Your must-dos take longer than the time left after locked activities. Shorten a duration or choose a longer block.");
      }
      const ai = !quick && useAI;
      if (ai && !aiReady) throw new Error("AI needs a running API with an OpenAI key. Choose Curated for an instant plan.");
      const requestedMustDos = selectedMustDos;
      const result: { activities: Activity[]; source: PlanMode } = ai
        ? await generatePlan({ startTime: selectedStart, endTime: selectedEnd, lockedActivities: fixed, excludedTitles: vetoes, previousTitles: previous, mode: "ai", dayType: selectedMode,
          preferences: {energy,budget,place,must_dos: requestedMustDos}, personalization: storage.enabled ? {favorite_titles:favorites,avoided_titles:avoided} : undefined }, request.signal)
        : { activities: generateLocalPlan({
          mode: selectedMode, startTime: selectedStart, endTime: selectedEnd, seed: Date.now() + Math.floor(Math.random() * 1000),
          lockedActivities: fixed, excludedTitles: vetoes, previousTitles: previous,
          mustDos: requestedMustDos, favoriteTitles: favorites, avoidedTitles: avoided, budget, energy, place,
        }), source: "demo" };
      const activities = result.activities;
      if (request.signal.aborted) return;
      const old = new Map(retained.map((item) => [itemKey(item), item]));
      const items: Item[] = activities.map((activity) => old.get(itemKey(activity)) ?? { ...activity, id: id(), locked: false, status: "pending" });
      setSession({
        id: existing?.id ?? id(), createdAt: existing?.createdAt ?? Date.now(),
        mode: selectedMode, start: selectedStart, end: selectedEnd, phase: "review",
        items, priorities: requestedMustDos.map((item) => item.title).join("\n"), mustDos: requestedMustDos, budget, energy, place, excludedTitles: vetoes, updatedAt: Date.now(),
        source: result.source === "demo" ? "curated" : "ai",
      });
      if (quick) { setMode(selectedMode); setStart(selectedStart); setEnd(selectedEnd); setUseAI(false); storage.setEngine("curated"); }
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
    if (!session || item.locked || isRequiredActivity(item)) return;
    void buildPlan(session.items.filter((candidate) => candidate.id !== item.id), [item.title], [], session);
  }
  function regenerate() {
    if (!session) return;
    void buildPlan(session.items.filter((item) => item.locked), [], session.items.filter((item) => !item.locked).map((item) => item.title), session);
  }
  function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !session) return;
    if (!isValidMustDoTitle(editing.title) || !editing.description.trim()) {
      setEditError("Enter a valid activity title and description.");
      return;
    }
    const original = session.items.find((item) => item.id === editing.id);
    if (!original) return;
    const title = editing.title.trim();
    const titleKey = normalizedTitle(title);
    if (titleKey !== normalizedTitle(original.title) && (session.excludedTitles ?? []).some((excluded) => normalizedTitle(excluded) === titleKey)) {
      setEditError("That title was already excluded from this plan. Choose a different title.");
      return;
    }
    if (session.items.some((item) => item.id !== editing.id && normalizedTitle(item.title) === titleKey)) {
      setEditError("Another activity already uses that title.");
      return;
    }
    const updatedMustDos = restoreMustDos(session.mustDos, session.priorities).map((item) =>
      normalizedTitle(item.title) === normalizedTitle(original.title) ? { ...item, title } : item);
    if (new Set(updatedMustDos.map((item) => normalizedTitle(item.title))).size !== updatedMustDos.length) {
      setEditError("Another must-do already uses that title.");
      return;
    }
    setSession({
      ...session,
      items: session.items.map((item) => item.id === editing.id
        ? { ...item, title, description: editing.description.trim(), locked: true } : item),
      mustDos: updatedMustDos,
      priorities: updatedMustDos.map((item) => item.title).join("\n"),
      updatedAt: Date.now(),
    });
    setMustDos(updatedMustDos);
    setEditError("");
    setEditOpen(false);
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
    setMustDos(defaults?.must_dos ?? []);
    setPlace(defaults?.place ?? "anywhere"); if (defaults) {setMode(defaults.day_type);setBudget(defaults.budget);setEnergy(defaults.energy);} setFeedbackSkipped(false);
    setSession(null); setTab("plan"); setError(""); setEditOpen(false); setFocusOpen(false); setRescueMessage(""); setPreviousRescue(null);
    setFit(0); setEnergyRating(0); setReuse(null);
  }
  function reopen(entry: Session) {
    setFeedbackSkipped(false); setChanges(""); setFit(0); setEnergyRating(0); setReuse(null); setMustDos(restoreMustDos(entry.mustDos, entry.priorities ?? ""));
    setSession(entry); setMode(entry.mode); setStart(entry.start); setEnd(entry.end);
    setBudget(entry.budget ?? "free"); setEnergy(entry.energy ?? "low"); setPlace(entry.place ?? "anywhere");
    setUseAI(entry.source === "ai"); storage.setEngine(entry.source === "ai" ? "ai" : "curated");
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
  function shareWithGroup() {
    if (!session || !account.auth) return;
    try { sessionStorage.setItem(GROUP_SHARE_KEY + account.auth.user.id, JSON.stringify(session)); router.push("/groups"); }
    catch { setReminderMessage("Browser storage is unavailable. Open Groups to create a shared schedule."); }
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
      <button className="brand" type="button" onClick={() => setTab("plan")}><BrandMark className="brand-icon" /><span>autopilot<span className="brand-dot">.</span></span></button>
      <nav aria-label="Main navigation"><button type="button" className={tab === "plan" ? "active" : ""} onClick={() => setTab("plan")}>Plan</button><button type="button" className={tab === "reset" ? "active" : ""} onClick={() => openReset(Date.now())}>Reset</button><button type="button" className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>Your days{history.length > 0 && <span className="nav-count">{history.length}</span>}</button><button type="button" className={tab === "feed" ? "active" : ""} onClick={() => setTab("feed")}>Feed</button><Link href="/groups">Groups</Link></nav>
      <span className="header-status"><i /> Made for real life</span>
    </header>

    <main>
      {storage.error && <div className="sync-banner" role="status">{storage.error}{!ready && <button type="button" onClick={() => void storage.initialize()}>Retry loading account</button>}</div>}
      {ready && <details className="learning-panel"><summary>{account.auth ? "Account defaults & personalization" : "Personalization on this device"}</summary><p>Learn from your check-ins to suggest activities and a pace you like.</p><label><input type="checkbox" checked={storage.enabled} onChange={storage.toggleLearning} /> Use feedback to personalize suggestions</label><p>Favorites: {storage.signals.favorite_titles.join(", ") || "None yet"}</p><p>Avoided: {storage.signals.avoided_titles.join(", ") || "None yet"}</p><p>{storage.signals.feedback_count} check-ins · Preferred pace: {storage.signals.preferred_day_type ? modeInfo(storage.signals.preferred_day_type).name : "Still learning"}</p><button className="button light" type="button" onClick={() => void storage.resetLearning()}>Reset learning</button>{account.auth && <><p>Saved defaults: {storage.me?.profile.preferences ? `${modeInfo(storage.me.profile.preferences.day_type).name}, ${storage.me.profile.preferences.energy} energy, ${storage.me.profile.preferences.budget} budget, ${storage.me.profile.preferences.place}` : "Loading…"}</p><button className="button light" type="button" onClick={() => void storage.profileChange({preferences})}>Save current choices as defaults</button>{storage.guestCount > 0 && <><p>{storage.guestCount} guest plans are available on this device. Importing keeps the originals and pauses timers and reminders.</p><button className="button dark" type="button" onClick={() => void storage.importGuest()}>Import guest plans</button></>}</>}</details>}
      {account.auth && Object.entries(storage.sync).map(([id,state]) => <div className="sync-banner" role="status" key={id}><AnimatedBadge size="sm" status={state.status === "saved" ? "success" : state.status === "pending" ? "loading" : "warning"} className="border-[2.5px] border-ink bg-paper text-ink" /><span>{state.status === "saved" ? "Plan saved" : state.status === "pending" ? "Saving plan…" : state.message}</span>{state.status === "error" && <button type="button" onClick={() => storage.retry(id)}>Retry save</button>}{state.status === "conflict" && <><button type="button" onClick={() => void storage.resolveConflict(id,true)}>Save my version over latest</button><button type="button" onClick={() => void storage.resolveConflict(id,false)}>Use latest saved version</button></>}</div>)}

      {!ready ? <div className="loading-state" role="status"><span>✳</span><ThinkingShimmer>Picking up where you left off…</ThinkingShimmer></div> : tab === "reset" ? <WellbeingStudio planActivity={active?.title} /> : tab === "feed" ? <Feed social={social} onCompose={() => openComposer(session ? "block" : "day")} /> : tab === "history" ? <section className="history-view animate-in">
        <p className="eyebrow">THE DAYS YOU MADE YOURS</p>
        <div className="history-head"><div><h1>Your days<span>.</span></h1><p>Small blocks, well spent. {account.auth ? "Your saved plans follow your account; open one to share it." : "Your plans stay on this device; open one to share it."}</p></div><div className="history-actions">{account.auth && todaySessions.length > 0 && <Button variant="secondary" size="lg" className={BTN} onClick={() => openComposer("day")}>Post about today</Button>}<Button size="lg" className={BTN} onClick={newPlan}>Make a new plan <ArrowRight className="size-4" aria-hidden="true" /></Button></div></div>
        {completedDays.length > 0 && <div className="insight-strip"><div><strong><NumberTicker value={completedDays.length} /></strong><span>Blocks finished</span></div><div><strong>{totalActivities ? Math.round(totalDone / totalActivities * 100) + "%" : "—"}</strong><span>Activities done</span></div><div><strong>{favoriteMode ? modeInfo(favoriteMode).name : "Still learning"}</strong><span>Your favorite pace</span></div></div>}
        {history.length ? <div className="history-grid">{history.map((entry) => <button className="history-card" type="button" key={entry.id} onClick={() => reopen(entry)}>
          <span className={"history-symbol tone-" + modeInfo(entry.mode).tone}>{modeInfo(entry.mode).symbol}</span>
          <small>{new Date(entry.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}{entry.phase !== "complete" ? " · " + (entry.phase === "review" ? "Draft" : "In progress") : ""}</small>
          <strong>{modeInfo(entry.mode).name}</strong><span>{formatTime(entry.start)} – {formatTime(entry.end)}</span>
          <span className="history-foot">{entry.items.filter((item) => item.status === "done").length} of {entry.items.length} done <b>↗</b></span>
        </button>)}</div> : <div className="empty-state"><span>✳</span><h2>A fresh start looks good on you.</h2><p>Your first plan will appear here when you start a new one.</p><Button size="lg" className={BTN} onClick={newPlan}>Plan your time <ArrowRight className="size-4" aria-hidden="true" /></Button></div>}
      </section> : !session ? <div className="setup-view animate-in">
        <section className="intro">
          <p className="eyebrow">A LITTLE LESS DECIDING</p>
          <DisplayText lines={[{ text: "Make room for", solid: true }, "what matters."]} />
          <p className="hero-copy">Your free time has potential. Pick a feeling, set a time, and we’ll take care of what comes next.</p>
          <div className="quick-start"><Button size="lg" className={BTN} disabled={working} onClick={quickPlan}><Sparkles className="size-4" aria-hidden="true" /> Pick for me <ArrowRight className="size-4" aria-hidden="true" /></Button><span>A simple 60-minute plan shaped by your choices.</span></div>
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
            <div className="must-do-editor">
              <div className="must-do-heading"><span className="field-title">WHAT MUST GET DONE?</span><button type="button" onClick={() => setMustDos((items) => [...items, { title: "", duration_minutes: 15 }])} disabled={mustDos.length >= 4}>+ Add a must-do</button></div>
              {mustDos.length === 0 ? <p className="must-do-empty">Add up to four required activities. Each starts at 15 minutes; adjust the time for each one.</p> : <div className="must-do-list">{mustDos.map((item, index) => <div className="must-do-row" key={index}>
                <label><span>Activity {index + 1}</span><input type="text" aria-label={`Must-do ${index + 1}`} maxLength={120} placeholder={mode === "errands" ? "e.g. Pick up package" : mode === "focus" ? "e.g. Draft the proposal" : "e.g. Call Sam"} value={item.title} onChange={(event) => setMustDos((items) => items.map((current, currentIndex) => currentIndex === index ? { ...current, title: event.target.value } : current))} /></label>
                <label className="must-do-duration"><span>Minutes</span><input type="number" aria-label={`Duration for must-do ${index + 1} in minutes`} min={1} max={480} step={1} value={Number.isFinite(item.duration_minutes) ? item.duration_minutes : ""} onChange={(event) => setMustDos((items) => items.map((current, currentIndex) => currentIndex === index ? { ...current, duration_minutes: event.target.value === "" ? Number.NaN : Number(event.target.value) } : current))} /></label>
                <button className="must-do-remove" type="button" aria-label={`Remove must-do ${index + 1}`} onClick={() => setMustDos((items) => items.filter((_, currentIndex) => currentIndex !== index))}>×</button>
              </div>)}</div>}
              {!mustDosValid && <p className="must-do-note invalid">Add a title of 1–120 characters and a whole duration from 1 to 480 minutes for each must-do.</p>}
              {mustDosValid && !mustDosFit && <p className="must-do-note invalid">Your must-dos need more time than this block. Shorten a duration or choose a longer block.</p>}
            </div>
            <details className="personal-details"><summary>More preferences <span>⌄</span></summary><div className="preference"><span className="field-title">ENERGY RIGHT NOW</span><div className="segmented">{(["low", "medium", "high"] as Energy[]).map((value) => <button type="button" key={value} className={energy === value ? "selected" : ""} onClick={() => setEnergy(value)}>{value}</button>)}</div></div><div className="preference"><span className="field-title">BUDGET</span><div className="segmented">{(["free", "low", "flexible"] as Budget[]).map((value) => <button type="button" key={value} className={budget === value ? "selected" : ""} onClick={() => setBudget(value)}>{value === "low" ? "under $25" : value}</button>)}</div></div><div className="preference"><span className="field-title">WHERE?</span><div className="segmented">{(["anywhere", "home", "outside"] as Place[]).map((value) => <button type="button" key={value} className={place === value ? "selected" : ""} onClick={() => setPlace(value)}>{value}</button>)}</div></div></details>
            <div className="preference"><span className="field-title">PLAN ENGINE</span><div className="source-options" role="group" aria-label="Choose plan engine"><button type="button" className={!useAI ? "selected" : ""} aria-pressed={!useAI} onClick={() => { setUseAI(false); storage.setEngine("curated"); }}><span>✳</span><strong>Curated</strong><small>Works without an API key</small></button><button type="button" className={useAI ? "selected" : ""} aria-pressed={useAI} disabled={!aiReady} onClick={() => { setUseAI(true); storage.setEngine("ai"); }}><span>✦</span><strong>AI ideas</strong><small>{devClaude ? `Claude ${claudeModelLabel(devAi.model)} · ${devAi.effort} effort` : aiAvailable ? "Uses your day type and preferences" : "Needs a running API and OpenAI key"}</small></button></div>{!aiReady && <p className="source-note" role="status">AI is unavailable until the API is running with OPENAI_API_KEY{DEV_TOOLS ? " or a Claude key from the dev panel" : ""}. Curated plans work on this device.</p>}{devClaude && <p className="source-note" role="status">Using your dev Claude key through the local API.</p>}</div>
            {error && <p className="error" role="alert">{error}</p>}
            <StatefulButton type="submit" size="lg" className={cn(BTN, "generate")} disabled={!canCreatePlan} state={working ? "loading" : "idle"} loadingText="Making your plan…" icon={<ArrowRight className="size-4" aria-hidden="true" />}>Make my plan</StatefulButton>
            <p className="privacy-note">♙ &nbsp;{account.auth ? "Plans save to your account." : "Your guest plans stay on this device."}</p>
          </form>
          <div className="side-quote"><span>“</span><p>Less time deciding.<br />More time actually doing.</p></div>
        </aside>
      </div> : <div className="session-view animate-in">
        <div className="session-top"><button type="button" className="back-link" onClick={newPlan}>← &nbsp; New plan</button><span>{new Date(session.createdAt).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</span></div>
        <div className="session-heading"><div><p className="eyebrow">YOUR DAY, YOUR WAY</p><h1>{session.phase === "complete" ? "A day well spent" : session.phase === "running" ? "You’re in motion" : "Here’s your plan"}<span>.</span></h1><p>{session.phase === "review" ? "Make it feel right, then start when you’re ready." : session.phase === "running" ? "One thing at a time. You’ve got this." : "Take a breath and see what you made happen."}</p></div><div className={"session-mode tone-" + modeInfo(session.mode).tone}><span>{modeInfo(session.mode).symbol}</span><div><strong>{modeInfo(session.mode).name}</strong><small>{formatTime(session.start)} – {formatTime(session.end)} · {session.source === "ai" ? "AI" : "Curated"}</small></div></div></div>
        <div className="session-layout">
          <section className="timeline-panel" aria-labelledby="timeline-title"><div className="panel-heading"><div><small>THE FLOW</small><h2 id="timeline-title">Your timeline</h2></div><span>{formatDuration(timeToMinutes(session.end) - timeToMinutes(session.start))}</span></div>
            <div className="timeline">{session.items.map((item, index) => <article className={"activity-row" + (item.status === "pending" ? "" : " is-" + item.status)} key={item.id}>
              <div className="activity-time"><time dateTime={item.start_time}>{formatTime(item.start_time)}</time><i /></div>
              <div className="activity-card"><div className="activity-meta"><span className={"activity-number tone-" + modeInfo(session.mode).tone}>{String(index + 1).padStart(2, "0")}</span><span>{formatDuration(timeToMinutes(item.end_time) - timeToMinutes(item.start_time))}</span></div><h3>{item.title}</h3><p>{item.description}</p>
                {session.phase === "review" ? <div className="activity-actions"><button type="button" onClick={() => updateItem(item.id, (current) => ({ ...current, locked: !current.locked }), Date.now())}>{item.locked ? <><Check aria-hidden="true" /> Locked</> : <><Lock aria-hidden="true" /> Lock</>}</button><button type="button" onClick={() => { setEditError(""); setEditing({ id: item.id, title: item.title, description: item.description }); setEditOpen(true); }}><PenLine aria-hidden="true" /> Edit</button><button type="button" disabled={item.locked || isRequiredActivity(item) || working} onClick={() => swap(item)}><Shuffle aria-hidden="true" /> Swap</button></div> : <div className="activity-actions"><button type="button" className={item.status === "done" ? "selected-action" : ""} onClick={() => updateItem(item.id, (current) => ({ ...current, status: current.status === "done" ? "pending" : "done" }), Date.now())}>✓ {item.status === "done" ? "Done" : "Mark done"}</button><button type="button" className={item.status === "skipped" ? "selected-action" : ""} onClick={() => updateItem(item.id, (current) => ({ ...current, status: current.status === "skipped" ? "pending" : "skipped" }), Date.now())}>{item.status === "skipped" ? "Skipped" : "Skip"}</button>{session.phase === "running" && active?.id === item.id && session.items.filter((candidate) => candidate.status === "pending").length > 1 && <button type="button" onClick={() => moveLater(item.id)}>↪ Move later</button>}</div>}
              </div>
            </article>)}<div className="timeline-end"><time dateTime={session.end}>{formatTime(session.end)}</time><span>End of your block</span></div></div>
            {error && <p className="error" role="alert">{error}</p>}
          </section>
          <aside className="summary-side"><div className="summary-card"><small>AT A GLANCE</small><div className="progress-display"><div className="progress-ring" style={{ background: "conic-gradient(var(--highlight) " + progress + "%, var(--muted) 0)" }}><span>{progress}%</span></div><div><strong>{session.phase === "review" ? "Ready when you are" : session.phase === "complete" ? "Nicely done" : "Keep going"}</strong><p>{session.phase === "review" ? "A little structure goes a long way." : completed + " of " + session.items.length + " activities done"}</p></div></div><div className="summary-stats"><div><strong><NumberTicker value={session.items.length} /></strong><span>Activities</span></div><div><strong>{formatDuration(timeToMinutes(session.end) - timeToMinutes(session.start))}</strong><span>Free time</span></div></div>
            {session.phase === "review" && <><Button size="lg" className={cn(BTN, "full")} onClick={startBlock}>Start this block <ArrowRight className="size-4" aria-hidden="true" /></Button><Button variant="secondary" size="lg" className={cn(BTN, "full")} onClick={regenerate} disabled={working}><RefreshCw className={cn("size-4", working && "animate-spin")} aria-hidden="true" />{working ? "Making a new plan…" : "Regenerate unlocked"}</Button><p className="summary-hint">Locked activities stay where they are.</p></>}
            {session.phase === "running" && <><div className="now-card"><small>RIGHT NOW</small>{active ? <><strong>{active.title}</strong><div className="now-time" aria-live="off">{remainingLabel}</div><p>{remainingMs === 0 ? "Time is up. Mark it done or move it later." : session.timerStartedAt ? "One thing at a time." : "Paused. Resume when you’re ready."}</p><Button variant="secondary" className={cn(BTN, "full")} onClick={toggleTimer}>{session.timerStartedAt ? "Pause timer" : "Resume timer"}</Button><button className="focus-launch" type="button" onClick={() => setFocusOpen(true)}>Open focus view →</button></> : <><strong>All activities handled</strong><p>Ready to finish your block?</p></>}</div><details className="rescue-details"><summary>Plans changed? Fit the rest <span>⌄</span></summary><p>How much time should the unfinished activities take?</p><div className="rescue-choices">{[15, 30, 60].map((value) => <button type="button" key={value} onClick={() => shortenRest(value, Date.now())}>{value} min</button>)}</div><small>Completed steps and your must-dos stay in the plan.</small>{rescueMessage && <p className="rescue-message" role="status">{rescueMessage}</p>}{previousRescue && <button className="rescue-undo" type="button" onClick={undoShortenRest}>Undo change</button>}</details><Button size="lg" className={cn(BTN, "full")} onClick={finishBlock}>Finish this block <ArrowRight className="size-4" aria-hidden="true" /></Button><button className="button light full" type="button" onClick={session.reminders ? () => setSession({ ...session, reminders: false, updatedAt: Date.now() }) : enableReminders}>{session.reminders ? "Reminders on · turn off" : "Enable reminders"}</button><p className="summary-hint">Reminders work while this page is open.</p></>}
            {session.phase === "complete" && <Button size="lg" className={cn(BTN, "full")} onClick={newPlan}>Plan another block <ArrowRight className="size-4" aria-hidden="true" /></Button>}
            {account.auth && <button className="share-button" type="button" disabled={storage.sync[session.id]?.status !== "saved" && Boolean(storage.sync[session.id])} onClick={() => void storage.deletePlan(session.id)}>Delete saved plan</button>}{account.auth && !account.mock && <button className="share-button" type="button" onClick={shareWithGroup}>✺ Make a group from this plan</button>}{account.auth && <Button variant="secondary" size="lg" className={cn(BTN, "full post-to-feed")} onClick={() => openComposer("block")}>Post to the feed</Button>}<button className="share-button" type="button" onClick={sharePlan}>↗ Share this plan</button><button className="reset-shortcut" type="button" onClick={() => openReset(Date.now())}>✳ &nbsp; Take a short reset</button>{reminderMessage && <p className="summary-hint" role="status">{reminderMessage}</p>}
          </div>
          {session.phase === "complete" && !feedbackSkipped && <div className="feedback-card">{session.feedback ? <><span className="feedback-heart">♡</span><h2>Thanks for checking in.</h2><p>Your feedback helps shape future suggestions when personalization is enabled.</p><div className="feedback-done">✓ &nbsp;Feedback saved</div>{account.auth && <Button size="lg" className={cn(BTN, "full share-checkin")} onClick={() => openComposer("block")}>Share how it went <ArrowRight className="size-4" aria-hidden="true" /></Button>}</> : <form onSubmit={saveFeedback}><small>A QUICK CHECK-IN</small><h2>How did it feel?</h2><p>Help your next plan feel more like you. This check-in is optional.</p><fieldset className="completion-list"><legend>Which activities did you complete?</legend>{session.items.map(item => <label key={item.id}><input type="checkbox" checked={item.status === "done"} onChange={event => updateItem(item.id,current => ({...current,status:event.target.checked ? "done" : "skipped"}),Date.now())} />{item.title}</label>)}</fieldset><div className="rating"><strong>Did this plan fit your day?</strong><div>{[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} className={fit === value ? "selected" : ""} aria-label={"Fit " + value + " out of 5"} aria-pressed={fit === value} onClick={() => setFit(value)}>{value}</button>)}</div><span>Not quite <b>Perfectly</b></span></div><div className="rating"><strong>How was your energy?</strong><div>{[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} className={energyRating === value ? "selected" : ""} aria-label={"Energy " + value + " out of 5"} aria-pressed={energyRating === value} onClick={() => setEnergyRating(value)}>{value}</button>)}</div><span>Low <b>High</b></span></div><div className="rating"><strong>Would you do a day like this again?</strong><div className="choice"><button type="button" className={reuse === true ? "selected" : ""} onClick={() => setReuse(true)}>Yes</button><button type="button" className={reuse === false ? "selected" : ""} onClick={() => setReuse(false)}>Not today</button></div></div><label className="text-field"><span>What would you change next time?</span><textarea rows={3} maxLength={1000} value={changes} onChange={event => setChanges(event.target.value)} /></label><button type="button" className="button light full" onClick={() => setFeedbackSkipped(true)}>Skip check-in</button><button className="button dark full" type="submit" disabled={!fit || !energyRating || reuse === null}>Save check-in <span>→</span></button></form>}</div>}
          <div className="gentle-note">♡ &nbsp; A plan is a guide, not a test. Change course whenever you need.</div>
          </aside>
        </div>
      </div>}
    </main>
    <footer><strong>autopilot<span>.</span></strong><span>Less deciding. More living.</span><span>Made for the in-between moments. <Link href="/">About Autopilot</Link></span></footer>
    <Composer open={composer.open} onOpenChange={(open) => setComposer((current) => ({ ...current, open }))} social={social} session={session} daySessions={todaySessions} initialKind={composer.kind} onPosted={() => setTab("feed")} />
    <CenterMorphModal open={editOpen && editing !== null} onOpenChange={handleEditOpenChange}>
      <CenterMorphModalContent ariaLabel="Edit activity" closeButtonLabel="Close editor" className="brut-modal max-w-[28rem]" backdropClassName="brut-backdrop">
        {editing && <form className="edit-modal" onSubmit={saveEdit}>
          <div className="modal-head"><div><small>MAKE IT YOURS</small><h2 id="edit-title">Edit activity</h2></div></div>
          <Input label="Activity" maxLength={120} required value={editing.title} onChange={(title) => setEditing((current) => current && { ...current, title })} classNames={{ root: "modal-field", label: "modal-label", field: "brut-field" }} />
          <label><span>Details</span><textarea rows={3} maxLength={2000} required value={editing.description} onChange={(event) => { const description = event.target.value; setEditing((current) => current && { ...current, description }); }} /></label>
          <p>Your edited activity will stay locked in this plan.</p>
          {editError && <p className="error" role="alert">{editError}</p>}
          <div className="modal-actions"><Button variant="secondary" className={BTN} onClick={() => setEditOpen(false)}>Cancel</Button><Button type="submit" className={BTN}>Save changes <Check className="size-4" aria-hidden="true" /></Button></div>
        </form>}
      </CenterMorphModalContent>
    </CenterMorphModal>
    {focusOpen && session?.phase === "running" && <div className="focus-overlay" ref={focusOverlayRef} role="dialog" aria-modal="true" aria-labelledby="focus-title"><button className="focus-close" type="button" autoFocus aria-label="Close focus view" onClick={() => setFocusOpen(false)}>×</button><div className="focus-content"><div className="focus-mark">✳</div><p className="eyebrow">ONE THING AT A TIME</p>{active ? <><h2 id="focus-title">{active.title}</h2><p className="focus-description">{active.description}</p><div className="focus-clock" aria-live="off">{remainingLabel}</div><p className="focus-status">{remainingMs === 0 ? "Ready for the next step?" : session.timerStartedAt ? "You can pause whenever you need." : "Take your time. The timer is paused."}</p><div className="focus-actions"><button className="button dark" type="button" onClick={() => updateItem(active.id, (item) => ({ ...item, status: "done" }), Date.now())}>Done, next →</button><button className="button light" type="button" onClick={toggleTimer}>{session.timerStartedAt ? "Pause" : "Resume"}</button></div><div className="focus-secondary">{session.items.filter((item) => item.status === "pending").length > 1 && <button type="button" onClick={() => moveLater(active.id)}>Move later</button>}<button type="button" onClick={() => updateItem(active.id, (item) => ({ ...item, status: "skipped" }), Date.now())}>Skip this</button></div></> : <><h2 id="focus-title">You made it through.</h2><p className="focus-description">Every step counts, even the ones you changed.</p><button className="button dark" type="button" onClick={finishBlock}>Finish this block →</button></>}<span className="focus-progress">{handled} of {session.items.length} activities handled</span></div></div>}
  </div>;
}
