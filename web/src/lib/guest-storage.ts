import { EMPTY_SIGNALS, type Personalization, type PlanEngine, type Session } from './product-types';
export const GUEST_STORE = 'autopilot-product-v1';
export type GuestState = { session: Session | null; history: Session[]; personalizationEnabled?: boolean; learningResetAt?: number; engine?: PlanEngine };
export function readGuest(): GuestState {
  try {
    const value = JSON.parse(localStorage.getItem(GUEST_STORE) ?? 'null');
    const session = value?.session && Array.isArray(value.session.items) ? value.session as Session : null;
    const history: Session[] = Array.isArray(value?.history) ? value.history.filter((entry: Session) => entry && Array.isArray(entry.items)).slice(0,20) : [];
    if (session?.phase === 'complete' && !history.some(entry => entry.id === session.id)) history.unshift(session);
    return { session, history, personalizationEnabled: value?.personalizationEnabled ?? true, learningResetAt: value?.learningResetAt ?? 0, engine: value?.engine === 'ai' ? 'ai' : 'curated' };
  } catch { return { session: null, history: [], engine: 'curated' }; }
}
export function writeGuest(state: GuestState) { try { localStorage.setItem(GUEST_STORE, JSON.stringify(state)); } catch { return false; } return true; }
export function guestSignals(history: Session[], resetAt = 0): Personalization {
  const entries = history.filter(entry => entry.feedback && (entry.feedback?.submittedAt ?? entry.createdAt) > resetAt);
  const positive = entries.filter(entry => entry.feedback!.fit >= 4 && entry.feedback!.reuse);
  const favorite_titles = [...new Set(positive.flatMap(entry => entry.items.filter(item => item.status === 'done').map(item => item.title)))].slice(0,20);
  const avoided_titles = [...new Set(entries.filter(entry => entry.feedback!.fit <= 2 || !entry.feedback!.reuse).flatMap(entry => entry.items.filter(item => item.status === 'skipped').map(item => item.title)))].filter(title => !favorite_titles.includes(title)).slice(0,20);
  const counts = positive.reduce<Record<string,number>>((all, entry) => ({...all, [entry.mode]: (all[entry.mode] ?? 0)+1}), {});
  return { ...EMPTY_SIGNALS, favorite_titles, avoided_titles, preferred_day_type: positive.length ? positive.sort((a,b) => counts[b.mode]-counts[a.mode])[0].mode : null, feedback_count: entries.length };
}
