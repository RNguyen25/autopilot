import { activityAlternatives, generateLocalPlan, minutesToTime, normalizeActivityTitle, timeToMinutes } from './local-planner';
import { generatePlan, type Activity } from './plans';
import type { Group } from './group-api';
import type { Item, MustDo } from './product-types';

const titleKey = normalizeActivityTitle;
export const fixedGroupItem = (item: Item) => item.locked || item.status === 'done';
export const requiredGroupItem = (group: Group, item: Item) =>
  (group.session.mustDos ?? []).some(task => titleKey(task.title) === titleKey(item.title));
const duration = (item: Item) => timeToMinutes(item.end_time) - timeToMinutes(item.start_time);

function withItems(group: Group, items: Item[]): Group {
  const ids = new Set(items.map(item => item.id));
  return {
    ...group,
    session: { ...group.session, items, updatedAt: Date.now() },
    assignments: Object.fromEntries(Object.entries(group.assignments).filter(([id]) => ids.has(id))),
  };
}

/** Keep the original objects for anchors, so progress and assignment IDs survive. */
function applyActivities(group: Group, activities: Activity[], mustDos: MustDo[], source: 'curated' | 'ai'): Group {
  const session = group.session;
  const key = (item: Pick<Item, 'title' | 'description' | 'start_time' | 'end_time'>) =>
    JSON.stringify([item.title, item.description, item.start_time, item.end_time]);
  const old = new Map(session.items.map(item => [key(item), item]));
  const items = activities.map(activity => old.get(key(activity)) ?? {
    ...activity, id: crypto.randomUUID(), locked: false, status: 'pending' as const,
  });
  return withItems({ ...group, session: { ...session, source, mustDos, priorities: mustDos.map(task => task.title).join(', ') } }, items);
}

/** Curated generation is shared with solo planning and needs no AI service. */
export function regenerateGroup(group: Group, mustDos = group.session.mustDos ?? [], seed = Date.now()): Group {
  const session = group.session;
  const fixed = session.items.filter(fixedGroupItem);
  const activities = generateLocalPlan({
    mode: session.mode, startTime: session.start, endTime: session.end, seed,
    lockedActivities: fixed, mustDos, budget: session.budget, energy: session.energy,
    place: session.place, excludedTitles: session.excludedTitles, minimumMinutes: 15,
    previousTitles: session.items.filter(item => !fixedGroupItem(item)).map(item => item.title),
  });
  return applyActivities(group, activities, mustDos, 'curated');
}

/** AI groups regenerate their open time through the API, like solo AI plans.
 * Failures are thrown rather than quietly replaced with curated ideas. */
export async function regenerateGroupWithAI(group: Group, mustDos = group.session.mustDos ?? [], signal?: AbortSignal): Promise<Group> {
  const session = group.session;
  const fixed = session.items.filter(fixedGroupItem);
  const result = await generatePlan({
    startTime: session.start, endTime: session.end, mode: 'ai', dayType: session.mode,
    lockedActivities: fixed.map(({ title, description, start_time, end_time }) => ({ title, description, start_time, end_time })),
    excludedTitles: session.excludedTitles ?? [],
    previousTitles: session.items.filter(item => !fixedGroupItem(item)).map(item => item.title),
    preferences: { energy: session.energy, budget: session.budget, place: session.place ?? 'anywhere', must_dos: mustDos },
  }, signal);
  return applyActivities(group, result.activities, mustDos, 'ai');
}

/** Adjacent moves cannot shift an anchor or change anyone's activity duration. */
export function moveGroupItem(group: Group, id: string, direction: -1 | 1): Group {
  const items = [...group.session.items];
  const index = items.findIndex(item => item.id === id), other = index + direction;
  if (index < 0 || other < 0 || other >= items.length) throw new Error('That activity cannot move further.');
  if (fixedGroupItem(items[index]) || fixedGroupItem(items[other])) throw new Error('Unlock the neighboring activity or change its completed status before moving across it.');
  const from = Math.min(index, other), to = Math.max(index, other);
  const start = timeToMinutes(items[from].start_time), end = items[to].end_time;
  const first = items[to], second = items[from];
  const middle = minutesToTime(start + duration(first));
  items[from] = { ...first, start_time: minutesToTime(start), end_time: middle };
  items[to] = { ...second, start_time: middle, end_time: end };
  return withItems(group, items);
}

export function removeGroupItem(group: Group, id: string): Group {
  const items = [...group.session.items], index = items.findIndex(item => item.id === id);
  if (index < 0) throw new Error('Activity unavailable.');
  if (fixedGroupItem(items[index]) || requiredGroupItem(group, items[index])) throw new Error('Unlock this activity, mark it unfinished or remove its must-do first.');
  const canExpand = (item?: Item) => item && !fixedGroupItem(item) && !requiredGroupItem(group, item);
  if (canExpand(items[index + 1])) items[index + 1] = { ...items[index + 1], start_time: items[index].start_time };
  else if (canExpand(items[index - 1])) items[index - 1] = { ...items[index - 1], end_time: items[index].end_time };
  else throw new Error('Keep an unlocked, unfinished activity beside this one to fill its time. You can also regenerate the open time.');
  items.splice(index, 1);
  return withItems(group, items);
}

/** Split an editable block rather than silently extending the shared time window. */
export function addGroupItem(group: Group, after: string, task: MustDo, description: string): Group {
  const items = [...group.session.items], index = items.findIndex(item => item.id === after);
  if (items.length >= 64) throw new Error('A group plan can have up to 64 activities.');
  if (index < 0 || fixedGroupItem(items[index]) || requiredGroupItem(group, items[index])) throw new Error('Choose an unlocked, unfinished activity that is not a must-do.');
  if (!task.title.trim() || Array.from(task.title.trim()).length > 120 || /\p{Cc}/u.test(task.title) || !description.trim() || description.length > 2000) throw new Error('Give the activity a title and details.');
  if (!Number.isInteger(task.duration_minutes) || task.duration_minutes < 1 || task.duration_minutes >= duration(items[index])) throw new Error('Choose fewer minutes than the activity you are taking time from.');
  const end = items[index].end_time, start = minutesToTime(timeToMinutes(end) - task.duration_minutes);
  items[index] = { ...items[index], end_time: start };
  items.splice(index + 1, 0, { id: crypto.randomUUID(), title: task.title.trim(), description: description.trim(), start_time: start, end_time: end, locked: false, status: 'pending' });
  return withItems(group, items);
}

export type GroupSwapCycles = Map<string, { signature: string; options: Activity[] }>;
export function swapGroupItem(group: Group, id: string, cycles: GroupSwapCycles): Group {
  const item = group.session.items.find(item => item.id === id);
  if (!item || fixedGroupItem(item) || requiredGroupItem(group, item)) return group;
  const session = group.session;
  const others = session.items.filter(value => value.id !== id).map(value => value.title);
  const signature = JSON.stringify([session.id, session.mode, session.budget, session.energy, session.place, session.excludedTitles, others, item.start_time, item.end_time]);
  let cycle = cycles.get(id);
  if (!cycle || cycle.signature !== signature || !cycle.options.some(value => value.title === item.title && value.description === item.description)) {
    cycle = { signature, options: activityAlternatives(session, item, others) };
    cycles.set(id, cycle);
  }
  const index = cycle.options.findIndex(value => value.title === item.title && value.description === item.description);
  const next = cycle.options[(index + 1) % cycle.options.length];
  return withItems(group, session.items.map(value => value.id === id ? { ...value, title: next.title, description: next.description } : value));
}

function validWindow(start: string, end: string) {
  const from = timeToMinutes(start), until = timeToMinutes(end);
  if (!Number.isFinite(from) || !Number.isFinite(until) || until - from < 15 || until - from > 480) throw new Error('Choose a same-day group plan from 15 minutes to 8 hours.');
  return { from, until };
}

/** Resize open activities proportionally. Must dos keep their chosen durations;
 * locked and completed activities keep their exact times and contents. */
export function changeGroupWindow(group: Group, start: string, end: string): Group {
  const { from, until } = validWindow(start, end);
  const mustDos = group.session.mustDos ?? [];
  let cursor = from, pending: Item[] = [];
  const items: Item[] = [];
  function fill(to: number) {
    const span = to - cursor;
    const required = pending.map(item => mustDos.find(task => titleKey(task.title) === titleKey(item.title))?.duration_minutes);
    const minimum = required.reduce<number>((sum, value) => sum + (value ?? 1), 0);
    const flexible = pending.reduce((sum, item, i) => sum + (required[i] === undefined ? duration(item) : 0), 0);
    if (span < minimum || (!flexible && span !== minimum)) throw new Error('That time range does not fit around locked, completed or required activities. Choose more time or unlock an activity.');
    const extra = span - minimum;
    let allocated = 0;
    const lengths = pending.map((item, i) => {
      const length = required[i] ?? 1 + Math.floor(extra * duration(item) / flexible);
      allocated += length; return length;
    });
    let remaining = span - allocated;
    for (let i = 0; remaining > 0 && i < pending.length; i++) if (required[i] === undefined) { lengths[i]++; remaining--; }
    for (let i = 0; i < pending.length; i++) {
      items.push({ ...pending[i], start_time: minutesToTime(cursor), end_time: minutesToTime(cursor + lengths[i]) }); cursor += lengths[i];
    }
    pending = [];
  }
  for (const item of group.session.items) {
    if (!fixedGroupItem(item)) { pending.push(item); continue; }
    const anchorStart = timeToMinutes(item.start_time), anchorEnd = timeToMinutes(item.end_time);
    if (anchorStart < cursor || anchorEnd > until) throw new Error('Locked and completed activities must stay inside the new time range. Unlock or mark an activity unfinished before moving it.');
    fill(anchorStart); items.push(item); cursor = anchorEnd;
  }
  fill(until);
  return withItems({ ...group, session: { ...group.session, start, end } }, items);
}

export function changeGroupItemTime(group: Group, id: string, start: string, end: string): Group {
  const items = [...group.session.items], index = items.findIndex(item => item.id === id);
  if (index < 0) throw new Error('Activity unavailable.');
  const from = timeToMinutes(start), until = timeToMinutes(end);
  if (!Number.isFinite(from) || !Number.isFinite(until) || until <= from) throw new Error('Choose an end time after the activity starts.');
  const previous = items[index - 1], next = items[index + 1];
  if (previous && start !== previous.end_time) {
    if (fixedGroupItem(previous) || requiredGroupItem(group, previous) || from <= timeToMinutes(previous.start_time)) throw new Error('This change would overwrite a neighboring locked, completed or required activity.');
    items[index - 1] = { ...previous, end_time: start };
  }
  if (next && end !== next.start_time) {
    if (fixedGroupItem(next) || requiredGroupItem(group, next) || until >= timeToMinutes(next.end_time)) throw new Error('This change would overwrite a neighboring locked, completed or required activity.');
    items[index + 1] = { ...next, start_time: end };
  }
  const windowStart = index === 0 ? start : group.session.start, windowEnd = index === items.length - 1 ? end : group.session.end;
  validWindow(windowStart, windowEnd);
  const original = items[index]; items[index] = { ...original, start_time: start, end_time: end };
  const mustDos = (group.session.mustDos ?? []).map(task => titleKey(task.title) === titleKey(original.title) ? { ...task, duration_minutes: until - from } : task);
  return withItems({ ...group, session: { ...group.session, start: windowStart, end: windowEnd, mustDos } }, items);
}
