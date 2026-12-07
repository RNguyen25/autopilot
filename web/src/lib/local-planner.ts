import type { MustDo } from "./product-types";
import type { Activity } from "./plans";

export type DayMode = "lazy" | "focus" | "recovery" | "social" | "errands" | "active";
export type Budget = "free" | "low" | "flexible";
export type Energy = "low" | "medium" | "high";
export type Place = "anywhere" | "home" | "outside";

type Idea = {
  title: string;
  description: string;
  cost?: "low";
  energy?: "medium" | "high";
  place?: "home" | "outside";
};

export const MODES: { id: DayMode; name: string; short: string; description: string; symbol: string; tone: string }[] = [
  { id: "lazy", name: "Lazy day", short: "Slow down", description: "Easy, low-pressure moments that still feel like a day well spent.", symbol: "✳", tone: "lavender" },
  { id: "focus", name: "Goal grind", short: "Get into flow", description: "Protect your attention and make real progress on what matters.", symbol: "↗", tone: "blue" },
  { id: "recovery", name: "Recovery", short: "Reset gently", description: "Rest, recharge, and leave some room to breathe.", symbol: "☾", tone: "peach" },
  { id: "social", name: "Social", short: "Connect more", description: "Make time for people without overplanning every minute.", symbol: "✺", tone: "pink" },
  { id: "errands", name: "Errand blitz", short: "Clear the list", description: "Turn scattered to-dos into one calm, practical route.", symbol: "✓", tone: "mint" },
  { id: "active", name: "Active recovery", short: "Move lightly", description: "A little motion, fresh air, and enough space to recover.", symbol: "⌁", tone: "yellow" },
];

const CATALOG: Record<DayMode, Idea[]> = {
  lazy: [
    { title: "Make a warm drink", description: "Put the kettle on and take a few unhurried minutes." },
    { title: "Step outside", description: "Get some fresh air with no destination in mind.", place: "outside" },
    { title: "Read a few pages", description: "Pick up something you actually want to read." },
    { title: "Tidy one small space", description: "Reset a corner, then call it enough." },
    { title: "Put on a playlist", description: "Listen to music and let your mind wander." },
    { title: "Take a slow walk", description: "Go around the block at your own pace.", place: "outside" },
    { title: "Make a simple snack", description: "Choose something easy and enjoy it away from a screen." },
    { title: "Write a little", description: "Capture a thought, idea, or memory without a goal." },
    { title: "Stretch and reset", description: "Move gently and check in with how you feel." },
    { title: "Watch something short", description: "Enjoy one episode or a favorite clip, guilt-free." },
  ],
  focus: [
    { title: "Choose one priority", description: "Write down the one outcome that would make this block count." },
    { title: "Deep work sprint", description: "Silence distractions and make a focused first pass." },
    { title: "Make the next move", description: "Continue the most useful task while the momentum is there." },
    { title: "Short screen break", description: "Stand up, drink water, and let your attention reset." },
    { title: "Clear one blocker", description: "Handle the small task holding up the bigger one." },
    { title: "Review your progress", description: "Note what is done and the easiest next step." },
    { title: "Finish a loose end", description: "Close out one open loop before moving on." },
    { title: "Quiet planning", description: "Organize tomorrow's first step while today is fresh." },
  ],
  recovery: [
    { title: "Take a real pause", description: "Sit somewhere comfortable and let yourself stop." },
    { title: "Hydrate and breathe", description: "Drink some water and take a few slow breaths." },
    { title: "Gentle stretch", description: "Release tension without turning it into a workout." },
    { title: "Rest your eyes", description: "Step away from screens for a little while." },
    { title: "Make something comforting", description: "Prepare tea or a simple bite that feels good." },
    { title: "Take a restorative walk", description: "Walk slowly and notice what is around you.", place: "outside" },
    { title: "Listen and unwind", description: "Choose calming music or a familiar podcast." },
    { title: "Journal a check-in", description: "Write a few lines about what you need right now." },
  ],
  social: [
    { title: "Reach out to someone", description: "Send a warm message and make a simple plan." },
    { title: "Catch up together", description: "Give a friend your full attention for a while." },
    { title: "Take a shared walk", description: "Meet up outside and let the conversation flow.", place: "outside" },
    { title: "Call a friend", description: "Make a low-pressure call to someone you miss." },
    { title: "Make a shared playlist", description: "Trade a few favorite songs with someone." },
    { title: "Grab a coffee", description: "Find a nearby spot and catch up in person.", cost: "low", place: "outside" },
    { title: "Cook or snack together", description: "Keep it easy and enjoy the company.", cost: "low" },
    { title: "Send a thoughtful note", description: "Tell someone one specific thing you appreciate." },
  ],
  errands: [
    { title: "Sort your errand list", description: "Group the stops that belong together." },
    { title: "Handle the quick task", description: "Start with one useful win to build momentum." },
    { title: "Make your first stop", description: "Take care of the nearest practical errand." },
    { title: "Reset and refuel", description: "Take a short break before the next stop." },
    { title: "Clear a small admin task", description: "Send a message, make a booking, or file a form." },
    { title: "Finish the last stop", description: "Wrap up what fits and leave the rest for later." },
    { title: "Put things away", description: "Give the things you brought home a place." },
    { title: "Check off the wins", description: "See what got done and note anything that remains." },
  ],
  active: [
    { title: "Ease into movement", description: "Start with a few light stretches." },
    { title: "Walk somewhere green", description: "Get outside and move at a comfortable pace.", place: "outside" },
    { title: "Take a water break", description: "Pause, hydrate, and notice your energy." },
    { title: "Gentle mobility", description: "Move through an easy range of motion." },
    { title: "Try a relaxed ride", description: "Cycle or roll somewhere nearby without a pace goal.", energy: "medium", place: "outside" },
    { title: "Find a new route", description: "Explore a different block or path on foot.", place: "outside" },
    { title: "Cool down", description: "Slow your breathing and stretch what feels tight." },
    { title: "Rest and refuel", description: "Finish with a snack and a little quiet time." },
  ],
};

const OPENERS: Record<DayMode, string> = {
  lazy: "Make a warm drink",
  focus: "Deep work sprint",
  recovery: "Take a real pause",
  social: "Reach out to someone",
  errands: "Sort your errand list",
  active: "Ease into movement",
};

export function normalizeActivityTitle(title: string): string {
  return Array.from(title).map((character) => {
    // Go's unicode.ToLower applies simple lowercasing to U+0130, while JS's
    // full lowercase expands it to i + combining dot.
    if (character === "\u0130") return "i";
    if (/[\p{L}\p{N}]/u.test(character)) return character.toLowerCase();
    if (/[\p{P}\p{S}\s]/u.test(character)) return " ";
    return "";
  }).join("").replace(/\s+/g, " ").trim();
}

const key = normalizeActivityTitle;

export function timeToMinutes(time: string): number {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(minutes: number): string {
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
}

export function formatTime(time: string): string {
  const minutes = timeToMinutes(time);
  if (!Number.isFinite(minutes)) return time;
  const hours = Math.floor(minutes / 60);
  return String(hours % 12 || 12) + ":" + String(minutes % 60).padStart(2, "0") + (hours < 12 ? " am" : " pm");
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return String(minutes) + " min";
  return String(hours) + " hr" + (remainder ? " " + String(remainder) + " min" : "");
}

export function parsePriorities(input: string): string[] {
  const seen = new Set<string>();
  return input.split(/[\n,]+/).map((item) => item.trim()).filter((item) => {
    const normalized = key(item);
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  }).slice(0, 4);
}

export type LocalPlanOptions = {
  mode: DayMode;
  startTime: string;
  endTime: string;
  seed: number;
  lockedActivities?: Activity[];
  excludedTitles?: string[];
  previousTitles?: string[];
  priorities?: string[];
  favoriteTitles?: string[];
  avoidedTitles?: string[];
  mustDos?: MustDo[];
  budget?: Budget;
  energy?: Energy;
  place?: Place;
  minimumMinutes?: 15 | 30;
};

/** A bounded set for instant, repeatable swaps. The current suggestion is the
 * first option, so a complete cycle returns to it without resetting the plan. */
export function activityAlternatives(options: Pick<LocalPlanOptions, 'mode' | 'budget' | 'energy' | 'place' | 'excludedTitles'>, current: Activity, otherTitles: string[]): Activity[] {
  const excluded = new Set([...(options.excludedTitles ?? []), ...otherTitles].map(key));
  const ideas = CATALOG[options.mode].filter(idea => !excluded.has(key(idea.title)) && key(idea.title) !== key(current.title)
    && (options.budget !== 'free' || !idea.cost) && (options.energy !== 'low' || !idea.energy)
    && (!idea.place || !options.place || options.place === 'anywhere' || idea.place === options.place));
  return [current, ...ideas.map(({ title, description }) => ({ title, description, start_time: current.start_time, end_time: current.end_time }))];
}

export function generateLocalPlan(options: LocalPlanOptions): Activity[] {
  const start = timeToMinutes(options.startTime), end = timeToMinutes(options.endTime);
  const minimum = options.minimumMinutes ?? 30;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end-start < minimum || end-start > 480) throw new Error(`Choose a same-day block between ${minimum} minutes and 8 hours.`);
  const locked = (options.lockedActivities ?? []).map(({title,description,start_time,end_time}) => ({title,description,start_time,end_time})).sort((a,b) => timeToMinutes(a.start_time)-timeToMinutes(b.start_time));
  const gaps: {start:number;end:number;must:MustDo[]}[] = [];
  let cursor = start;
  for (const item of locked) {
    const from = timeToMinutes(item.start_time), to = timeToMinutes(item.end_time);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < cursor || to <= from || to > end) throw new Error("Locked activities overlap or fall outside this block.");
    if (from > cursor) gaps.push({start:cursor,end:from,must:[]});
    cursor = to;
  }
  if (cursor < end) gaps.push({start:cursor,end,must:[]});
  const mustDos = options.mustDos ?? (options.priorities ?? []).map(title => ({title,duration_minutes:15}));
  if (mustDos.length > 4 || mustDos.some(item => !item.title.trim() || Array.from(item.title.trim()).length > 120 || /\p{Cc}/u.test(item.title) || !key(item.title) || !Number.isInteger(item.duration_minutes) || item.duration_minutes < 1 || item.duration_minutes > 480)) throw new Error("Add up to four must-dos, each with a 1–120 character title and 1–480 minutes.");
  const hardExcluded = new Set((options.excludedTitles ?? []).map(key));
  if (new Set(mustDos.map(task => key(task.title))).size !== mustDos.length) throw new Error("Use each must-do title only once, including differences in capitalization or spacing.");
  const pending: MustDo[] = [];
  for (const task of mustDos) {
    if (hardExcluded.has(key(task.title))) throw new Error(`“${task.title}” is excluded from this plan. Start a new plan or change that must-do.`);
    const fixed = locked.find(item => key(item.title) === key(task.title));
    if (fixed) { if (timeToMinutes(fixed.end_time)-timeToMinutes(fixed.start_time) !== task.duration_minutes) throw new Error(`The locked duration for “${task.title}” differs from its must-do duration. Unlock it or adjust the duration.`); }
    else pending.push(task);
  }
  // Backtrack across gaps so a greedy small-task placement cannot strand a larger task.
  function place(index:number): boolean {
    if (index === pending.length) return true;
    for (const gap of gaps) {
      if (gap.end-gap.start-gap.must.reduce((sum,item) => sum+item.duration_minutes,0) < pending[index].duration_minutes) continue;
      gap.must.push(pending[index]); if (place(index+1)) return true; gap.must.pop();
    }
    return false;
  }
  if (!place(0)) throw new Error("Your must-dos do not fit in the time available around locked activities. Add time, reduce a duration, or unlock an activity.");
  const excluded = new Set([...(options.excludedTitles ?? []),...(options.avoidedTitles ?? [])].map(key));
  const previous = new Set((options.previousTitles ?? []).map(key));
  const favorites = new Set((options.favoriteTitles ?? []).map(key));
  const used = new Set([...locked.map(item => key(item.title)),...mustDos.map(item => key(item.title))]);
  const catalogExcluded = new Set([...excluded, ...locked.map(item => key(item.title)), ...mustDos.map(item => key(item.title))]);
  const ideas = CATALOG[options.mode].filter(idea => !catalogExcluded.has(key(idea.title)) && (options.budget !== "free" || !idea.cost) && (options.energy !== "low" || !idea.energy) && (!idea.place || !options.place || options.place === "anywhere" || idea.place === options.place));
  const offset = Math.abs(options.seed)%Math.max(ideas.length,1);
  const ordered = [...ideas.slice(offset),...ideas.slice(0,offset)];
  ordered.sort((a,b) => Number(favorites.has(key(b.title)))-Number(favorites.has(key(a.title))) || Number(previous.has(key(a.title)))-Number(previous.has(key(b.title))));
  const result: Activity[] = [...locked];
  for (const gap of gaps) {
    const tasks = gap.must;
    const requiredMinutes = tasks.reduce((sum,item) => sum+item.duration_minutes,0);
    const slack = gap.end-gap.start-requiredMinutes;
    const slots = tasks.length+1;
    const padding = Math.floor(slack/slots), extra = slack%slots;
    const spans: {start:number;end:number}[] = [];
    let position = gap.start;
    for (let index=0;index<tasks.length;index++) {
      const task = tasks[index];
      const taskStart = position + padding + (index < extra ? 1 : 0);
      if (taskStart > position) spans.push({start:position,end:taskStart});
      result.push({title:task.title,description:"Make room for what matters to you.",start_time:minutesToTime(taskStart),end_time:minutesToTime(taskStart+task.duration_minutes)});
      position = taskStart+task.duration_minutes;
    }
    if (position < gap.end) spans.push({start:position,end:gap.end});
    for (const span of spans) {
      const remaining = span.end-span.start;
      if (!remaining) continue;
      if (!ordered.length) throw new Error("No ideas remain for the open time. Change preferences or start a new plan.");
      const count = Math.min(8,Math.max(1,Math.round(remaining/42)),Math.max(1,Math.floor(remaining/15)));
      let fillPosition = span.start;
      for (let index=0;index<count;index++) {
        const opener = fillPosition === start && !locked.length && !tasks.length ? ordered.find(idea => idea.title === OPENERS[options.mode] && !previous.has(key(idea.title)) && !used.has(key(idea.title))) : undefined;
        const idea = opener ?? ordered.find(item => !used.has(key(item.title))) ?? ordered[index%ordered.length];
        const duration = Math.floor(remaining/count)+(index < remaining%count ? 1 : 0);
        result.push({title:idea.title,description:idea.description,start_time:minutesToTime(fillPosition),end_time:minutesToTime(fillPosition+duration)}); fillPosition += duration; used.add(key(idea.title));
      }
    }
  }
  if (result.length > 64) throw new Error("This plan would contain more than 64 activities. Reduce locked activities or use a shorter block.");
  return result.sort((a,b) => a.start_time.localeCompare(b.start_time));
}
