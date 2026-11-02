'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccountError, accountRequest, createSavedPlan, listPlans, loadMe, updateMe, updateSavedPlan } from '../lib/account-api';
import { guestSignals, readGuest, writeGuest } from '../lib/guest-storage';
import { prepareGuestImport } from '../lib/import-snapshots';
import { readAccountPlanEngine, writeAccountPlanEngine } from '../lib/plan-engine-storage';
export { pauseImported } from '../lib/import-snapshots';
import { EMPTY_SIGNALS, type Me, type PlanEngine, type Preferences, type SavedPlan, type Session } from '../lib/product-types';
import type { Account } from './use-account';

type SyncState = { status: 'pending' | 'saved' | 'error' | 'conflict'; message?: string };
// Unsaved work stays scoped to its owner in memory through sign-out/account changes.
const retainedDrafts = new Map<string, Map<string, Session>>();
const retainedRevisions = new Map<string,Map<string,number|null>>();
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([key,item]) => [key,canonical(item)])) : value;
const fingerprint = (value: Session) => JSON.stringify(canonical(value));
export function usePlanStorage(account: Account) {
  const owner = account.auth?.user.id ?? 'guest';
  const token = useRef(account.auth?.access_token);
  token.current = account.auth?.access_token;
  const [session, setSession] = useState<Session | null>(null);
  const [history, setHistory] = useState<Session[]>([]);
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [sync, setSync] = useState<Record<string, SyncState>>({});
  const [enabled, setEnabled] = useState(true);
  const [engine, setEngine] = useState<PlanEngine>('curated');
  const [resetAt, setResetAt] = useState(0);
  const [guestCount, setGuestCount] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const remote = useRef(new Map<string, SavedPlan>());
  const drafts = useRef(retainedDrafts.get(owner) ?? new Map<string, Session>());
  const running = useRef(new Set<string>());
  const profileEpoch = useRef(0);
  const baseRevisions = useRef(retainedRevisions.get(owner) ?? new Map<string,number|null>());
  const blocked = useRef(new Set<string>());
  const journalKey = `autopilot-pending-v1:${owner}`;
  const persistPending = useCallback(() => {
    if (owner === 'guest') return;
    try { localStorage.setItem(journalKey,JSON.stringify([...drafts.current].map(([id,session]) => ({id,session,revision:baseRevisions.current.get(id) ?? null})))); }
    catch { setError('Browser recovery storage is unavailable. Keep this page open until pending plans save.'); }
  }, [journalKey,owner]);

  const refreshMe = useCallback(async () => {
    if (!token.current || !controller.current) return;
    const epoch = ++profileEpoch.current;
    const value = await loadMe(token.current, controller.current.signal);
    if (!controller.current.signal.aborted && epoch === profileEpoch.current) { setMe(value); setEnabled(value.profile.personalization_enabled); }
  }, []);
  const flush = useCallback(async (planId: string) => {
    const abort = controller.current;
    if (!token.current || !abort || abort.signal.aborted || running.current.has(planId) || blocked.current.has(planId)) return;
    running.current.add(planId);
    try {
      while (drafts.current.has(planId) && !abort.signal.aborted) {
        const draft = drafts.current.get(planId)!;
        persistPending();
        setSync(current => ({...current, [planId]: {status: 'pending'}}));
        const existing = remote.current.get(planId);
        const saved = existing ? await updateSavedPlan(draft, existing.revision, token.current!, abort.signal) : await createSavedPlan(draft, token.current!, abort.signal);
        if (abort.signal.aborted) return;
        remote.current.set(planId, saved); baseRevisions.current.set(planId,saved.revision);
        // A repeated POST can return an older saved version; queue the latest draft as a revisioned update.
        if (!existing && fingerprint(saved.session) !== fingerprint(draft)) continue;
        if (fingerprint(drafts.current.get(planId)!) === fingerprint(draft)) drafts.current.delete(planId);
        setSync(current => ({...current, [planId]: {status: drafts.current.has(planId) ? 'pending' : 'saved'}}));
        persistPending();
        if (draft.feedback) void refreshMe().catch(() => {});
      }
    } catch (cause) {
      if (abort.signal.aborted) return;
      blocked.current.add(planId);
      setSync(current => ({...current, [planId]: { status: cause instanceof AccountError && (cause.status === 409 || cause.status === 404) ? 'conflict' : 'error', message: cause instanceof Error ? cause.message : 'Save failed. Your changes are retained.' }}));
    } finally { running.current.delete(planId); }
  }, [refreshMe,persistPending]);

  const initialize = useCallback(async () => {
    const abort = controller.current!;
    setError('');
    if (owner === 'guest') {
      const saved = readGuest(); setSession(saved.session); setHistory(saved.history); setEnabled(saved.personalizationEnabled ?? true); setResetAt(saved.learningResetAt ?? 0); setEngine(saved.engine ?? 'curated'); setReady(true); return;
    }
    setEngine(readAccountPlanEngine(owner) ?? 'curated');
    retainedDrafts.set(owner, drafts.current); retainedRevisions.set(owner,baseRevisions.current);
    const guest = readGuest(); setGuestCount(new Set([...(guest.session ? [guest.session.id] : []), ...guest.history.map(entry => entry.id)]).size);
    try {
      const [profile, values] = await Promise.all([loadMe(token.current!, abort.signal), listPlans(token.current!, abort.signal)]);
      if (abort.signal.aborted) return;
      setMe(profile); setEnabled(profile.profile.personalization_enabled);
      remote.current = new Map(values.plans.map(value => [value.id, value]));
      // Only pending drafts for this exact owner are restored; saved history always comes from the API.
      try {
        const journal: {id:string;session:Session;revision:number|null}[] = JSON.parse(localStorage.getItem(journalKey) ?? '[]');
        for (const entry of journal) {
          if (!entry.session || entry.id !== entry.session.id || !Array.isArray(entry.session.items)) continue;
          drafts.current.set(entry.id, entry.session); baseRevisions.current.set(entry.id,entry.revision);
          const current = remote.current.get(entry.id);
          if (current && entry.revision !== current.revision && fingerprint(current.session) !== fingerprint(entry.session)) {
            blocked.current.add(entry.id);
            setSync(state => ({...state,[entry.id]:{status:'conflict',message:'This plan changed while you were away. Your recovered draft is retained.'}}));
          }
        }
      } catch { setError('Could not read pending draft recovery data.'); }
      for (const [id,draft] of drafts.current) {
        const saved = remote.current.get(id);
        if ((!saved && baseRevisions.current.get(id) != null) || (saved && saved.revision !== baseRevisions.current.get(id) && fingerprint(saved.session) !== fingerprint(draft))) {
          blocked.current.add(id); setSync(state => ({...state,[id]:{status:'conflict',message:'This plan changed while you were away. Your recovered draft is retained.'}}));
        }
      }
      const all = new Map(values.plans.map(value => [value.id, value.session]));
      for (const [id, draft] of drafts.current) all.set(id, draft);
      setHistory([...all.values()].sort((a,b) => b.createdAt-a.createdAt)); setSession(null); setReady(true);
      for (const id of drafts.current.keys()) void flush(id);
    } catch(cause) { if (!abort.signal.aborted) { setError(cause instanceof Error ? cause.message : 'Could not load your account.'); } }
  }, [owner, flush,journalKey]);
  useEffect(() => {
    controller.current = new AbortController();
    void initialize();
    return () => { controller.current?.abort(); };
  }, [initialize]);
  useEffect(() => {
    if (!ready) return;
    if (owner === 'guest') {
      if (!writeGuest({session, history, personalizationEnabled: enabled, learningResetAt: resetAt, engine})) setError('Browser storage is unavailable. Keep this page open to retain this guest plan.');
      return;
    }
    writeAccountPlanEngine(owner, engine);
    const plans = new Map(history.map(value => [value.id,value]));
    if (session) plans.set(session.id, session);
    for (const [id, plan] of plans) {
      const saved = remote.current.get(id);
      if (!saved || fingerprint(saved.session) !== fingerprint(plan)) {
        if (!drafts.current.has(id)) baseRevisions.current.set(id,saved?.revision ?? null);
        drafts.current.set(id, plan); persistPending(); void flush(id);
      }
    }
  }, [session, history, ready, owner, enabled, resetAt, engine, flush,persistPending]);
  async function importGuest() {
    const abort = controller.current!;
    if (!token.current || !ready) return;
    setError('');
    const guest = readGuest();
    const entries = new Map(guest.history.map(value => [value.id,value]));
    if (guest.session) entries.set(guest.session.id, guest.session);
    try {
      for (const [id, value] of entries) {
        if (remote.current.has(id)) continue;
        const snapshot = prepareGuestImport(owner, value);
        let saved: SavedPlan;
        try { saved = await createSavedPlan(snapshot, token.current, abort.signal); }
        catch (cause) {
          if (abort.signal.aborted) return;
          // An earlier POST may have committed before its response was lost. Never overwrite it.
          if (!(cause instanceof AccountError) || cause.status !== 409) throw cause;
          saved = await accountRequest<SavedPlan>(`/saved-plans/${id}`,token.current,abort.signal);
        }
        if (abort.signal.aborted) return;
        remote.current.set(id, saved); setHistory(current => [saved.session,...current.filter(entry => entry.id !== id)]);
      }
      setGuestCount(0); setError('Guest plans imported. The original guest data remains on this device.');
    } catch(cause) { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Import failed. Guest plans are still on this device; retry safely.'); }
  }
  async function profileChange(change: {preferences?: Preferences; personalization_enabled?: boolean}) {
    if (!me || !token.current) return;
    const epoch = ++profileEpoch.current;
    try { const value = await updateMe(token.current, controller.current!.signal, me.profile.revision, change); if (!controller.current!.signal.aborted && epoch === profileEpoch.current) { setMe(value); setEnabled(value.profile.personalization_enabled); setError('Account preferences saved.'); } }
    catch(cause) {
      if (controller.current!.signal.aborted) return;
      if (cause instanceof AccountError && cause.status === 409) {
        try {
          await refreshMe();
          if (!controller.current!.signal.aborted) setError('Account defaults changed elsewhere. Your current choices are retained. Review saved defaults and save again.');
        } catch {
          if (!controller.current!.signal.aborted) setError('Could not refresh account defaults. Your choices are retained; retry when connected.');
        }
      } else setError(cause instanceof Error ? cause.message : 'Preferences could not be saved.');
    }
  }
  async function resetLearning() {
    if (owner === 'guest') { setResetAt(Date.now()); return; }
    const epoch = ++profileEpoch.current;
    try { const value = await accountRequest<Me>('/me/personalization', token.current!, controller.current!.signal, 'DELETE'); if (!controller.current!.signal.aborted && epoch === profileEpoch.current) { setMe(value); setError('Learning reset. Your plans, check-ins, and defaults are retained.'); } }
    catch(cause) { if (!controller.current!.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not reset learning.'); }
  }
  async function resolveConflict(id: string, keepMine: boolean) {
    const abort = controller.current!;
    try {
      const saved = await accountRequest<SavedPlan>(`/saved-plans/${id}`, token.current!, abort.signal);
      if (abort.signal.aborted) return;
      remote.current.set(id,saved); baseRevisions.current.set(id,saved.revision); blocked.current.delete(id);
      if (keepMine) { void flush(id); }
      else { drafts.current.delete(id); persistPending(); setHistory(current => current.map(entry => entry.id === id ? saved.session : entry)); setSession(current => current?.id === id ? saved.session : current); setSync(current => ({...current,[id]:{status:'saved'}})); }
    } catch(cause) {
      if (abort.signal.aborted) return;
      if (cause instanceof AccountError && cause.status === 404) {
        remote.current.delete(id); baseRevisions.current.set(id,null); blocked.current.delete(id);
        if (keepMine) void flush(id);
        else { drafts.current.delete(id); persistPending(); setHistory(current => current.filter(entry => entry.id !== id)); setSession(current => current?.id === id ? null : current); setSync(current => {const next={...current}; delete next[id]; return next;}); }
      } else setError(cause instanceof Error ? cause.message : 'Could not reload plan.');
    }
  }
  async function deletePlan(id: string) {
    const saved = remote.current.get(id);
    if (!saved || drafts.current.has(id)) { setError('Save or resolve pending changes before deleting this plan.'); return; }
    const abort = controller.current!;
    try {
      await accountRequest<void>(`/saved-plans/${id}?revision=${saved.revision}`,token.current!,abort.signal,'DELETE');
      if (abort.signal.aborted) return;
      remote.current.delete(id); setHistory(current => current.filter(entry => entry.id !== id)); setSession(current => current?.id === id ? null : current); setSync(current => {const next={...current};delete next[id];return next;});
    } catch(cause) { if (!abort.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not delete this plan.'); }
  }
  return { session,setSession,history: history.map(entry => session?.id === entry.id ? session : entry),setHistory,ready,me,error,sync,enabled,engine,setEngine, guestCount, importGuest, profileChange,resetLearning, initialize,deletePlan,
    signals: owner === 'guest' ? guestSignals(history,resetAt) : me?.personalization ?? EMPTY_SIGNALS,
    toggleLearning: () => owner === 'guest' ? setEnabled(value => !value) : void profileChange({personalization_enabled: !enabled}),
    retry: (id: string) => { blocked.current.delete(id); void flush(id); }, resolveConflict,
  };
}
