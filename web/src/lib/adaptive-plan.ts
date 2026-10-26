import type { MustDo } from "./product-types";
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
  items: T[], start: string, minutes: number, priorities: string[], mustDos?: MustDo[],
): { items: T[]; end: string; dropped: string[]; firstPendingId?: string } {
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 180) {
    throw new Error("Choose 15 minutes to 3 hours for the rest of your plan.");
  }
  const handled = items.filter((item) => item.status !== "pending");
  const pending = items.filter((item) => item.status === "pending");
  if (!pending.length) throw new Error("There are no unfinished activities to adjust.");

  const mustDo = new Set(priorities.map(normalized));
  const essential = (item: T) => item.locked || mustDo.has(normalized(item.title));
  const exact = new Map((mustDos ?? []).map(item => [normalized(item.title),item.duration_minutes]));
  const requiredMinutes = pending.reduce((sum,item) => sum+(exact.get(normalized(item.title)) ?? (item.locked ? timeToMinutes(item.end_time)-timeToMinutes(item.start_time) : 0)),0);
  if (requiredMinutes > minutes) throw new Error("That is too short for your must-do durations and locked activities. Choose more time or finish one first.");
  const capacity = Math.floor((minutes-requiredMinutes)/10)+pending.filter(item => exact.has(normalized(item.title)) || item.locked).length;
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

  const blockStart = timeToMinutes(start);
  let cursor = blockStart;
  if (!Number.isFinite(cursor)) throw new Error("This plan has an invalid start time.");
  const revisedHandled = handled.map((item) => {
    const duration = timeToMinutes(item.end_time) - timeToMinutes(item.start_time);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("This plan has an invalid activity time.");
    const next = { ...item, start_time: minutesToTime(cursor), end_time: minutesToTime(cursor + duration) } as T;
    cursor += duration;
    return next;
  });
  if (cursor + minutes > 1439) throw new Error("This plan would run past midnight. Choose a shorter time.");

  const fixedDuration = (item: T) => exact.get(normalized(item.title)) ?? (item.locked ? timeToMinutes(item.end_time)-timeToMinutes(item.start_time) : undefined);
  const flexibleCount = kept.filter(item => fixedDuration(item) === undefined).length;
  const spare = minutes-kept.reduce((sum,item) => sum+(fixedDuration(item) ?? 0),0);
  if (!flexibleCount && spare > 0) throw new Error("Your fixed activities use less than this time. Choose their exact combined duration or unlock an activity.");
  const base = flexibleCount ? Math.floor(spare/flexibleCount) : 0;
  const extra = flexibleCount ? spare%flexibleCount : 0;
  let flexibleIndex = 0;
  const revisedPending = kept.map((item) => {
    const fixed = fixedDuration(item);
    const duration = fixed ?? base + (flexibleIndex++ < extra ? 1 : 0);
    const next = { ...item, start_time: minutesToTime(cursor), end_time: minutesToTime(cursor + duration) } as T;
    cursor += duration;
    return next;
  });
  const totalDuration = cursor - blockStart;
  if (totalDuration > 480) {
    throw new Error("This adjustment would make your block longer than 8 hours. Choose less time for the unfinished activities.");
  }
  if (totalDuration < 15) {
    throw new Error("An adjusted block must include at least 15 minutes. Choose more time for the unfinished activities.");
  }
  return { items: [...revisedHandled, ...revisedPending], end: minutesToTime(cursor), dropped, firstPendingId: revisedPending[0]?.id };
}
