import type { Activity } from "./plans";
import { minutesToTime, timeToMinutes } from "./local-planner";

export type ReflowItem = Activity & {
  id: string;
  locked: boolean;
  status: "pending" | "done" | "skipped";
};

const normalized = (value: string) => value.trim().toLocaleLowerCase();

/** Fit unfinished activities into a shorter block without losing completed work or must-dos. */
export function fitRemaining<T extends ReflowItem>(
  items: T[], start: string, minutes: number, priorities: string[],
): { items: T[]; end: string; dropped: string[]; firstPendingId?: string } {
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 180) {
    throw new Error("Choose 15 minutes to 3 hours for the rest of your plan.");
  }
  const handled = items.filter((item) => item.status !== "pending");
  const pending = items.filter((item) => item.status === "pending");
  if (!pending.length) throw new Error("There are no unfinished activities to adjust.");

  const mustDo = new Set(priorities.map(normalized));
  const essential = (item: T) => item.locked || mustDo.has(normalized(item.title));
  const capacity = Math.floor(minutes / 10);
  if (pending.filter(essential).length > capacity) {
    throw new Error("That is too short for your must-dos. Choose more time or finish one first.");
  }

  const kept = [...pending];
  const dropped: string[] = [];
  while (kept.length > capacity) {
    let removable = -1;
    for (let index = kept.length - 1; index >= 0; index--) {
      if (!essential(kept[index])) { removable = index; break; }
    }
    if (removable < 0) break;
    dropped.unshift(kept[removable].title);
    kept.splice(removable, 1);
  }
  if (!kept.length) throw new Error("No activities fit the time left.");

  let cursor = timeToMinutes(start);
  if (!Number.isFinite(cursor)) throw new Error("This plan has an invalid start time.");
  const revisedHandled = handled.map((item) => {
    const duration = timeToMinutes(item.end_time) - timeToMinutes(item.start_time);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("This plan has an invalid activity time.");
    const next = { ...item, start_time: minutesToTime(cursor), end_time: minutesToTime(cursor + duration) } as T;
    cursor += duration;
    return next;
  });
  if (cursor + minutes > 1439) throw new Error("This plan would run past midnight. Choose a shorter time.");

  const base = Math.floor(minutes / kept.length);
  const extra = minutes % kept.length;
  const revisedPending = kept.map((item, index) => {
    const duration = base + (index < extra ? 1 : 0);
    const next = { ...item, start_time: minutesToTime(cursor), end_time: minutesToTime(cursor + duration) } as T;
    cursor += duration;
    return next;
  });
  return { items: [...revisedHandled, ...revisedPending], end: minutesToTime(cursor), dropped, firstPendingId: revisedPending[0]?.id };
}
