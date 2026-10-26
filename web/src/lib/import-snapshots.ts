import { timeToMinutes } from './local-planner';
import type { Session } from './product-types';

/** Pause device timers and project legacy catalog items onto the saved-item schema. */
export function pauseImported(value: Session, timestamp = Date.now()): Session {
  const active = value.items.find(item => item.id === value.activeItemId && item.status === 'pending') ?? value.items.find(item => item.status === 'pending');
  const activityDuration = active ? (timeToMinutes(active.end_time) - timeToMinutes(active.start_time)) * 60000 : 0;
  const maximum = Number.isFinite(activityDuration) ? Math.min(Math.max(0, activityDuration), 24 * 60 * 60000) : 0;
  const elapsed = Number.isFinite(value.timerElapsedMs) ? Math.max(0, value.timerElapsedMs ?? 0) : 0;
  const running = value.timerStartedAt && Number.isFinite(value.timerStartedAt) ? Math.max(0, timestamp - value.timerStartedAt) : 0;
  return {
    ...value,
    items: value.items.map(({id,title,description,start_time,end_time,locked,status}) => ({id,title,description,start_time,end_time,locked,status})),
    timerStartedAt: undefined,
    reminders: false,
    timerElapsedMs: Math.min(maximum, elapsed + running),
  };
}

/** Persist before POST so a lost response or reload reuses the identical import payload. */
export function prepareGuestImport(owner: string, value: Session, timestamp = Date.now(), storage: Pick<Storage,'getItem'|'setItem'> = localStorage): Session {
  const key = `autopilot-import-v1:${owner}:${value.id}`;
  try {
    const stored = storage.getItem(key);
    if (stored) {
      const snapshot = JSON.parse(stored) as Session;
      if (snapshot.id !== value.id || !Array.isArray(snapshot.items)) throw new Error('Invalid import snapshot');
      return snapshot;
    }
    const snapshot = pauseImported(value, timestamp);
    storage.setItem(key, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    throw new Error('Could not prepare a recoverable import in browser storage. Guest plans remain on this device; enable storage and retry.');
  }
}
