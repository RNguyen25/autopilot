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

const key = (title: string) => title.trim().toLocaleLowerCase();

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
  return [...new Set(input.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean))].slice(0, 4);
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
  budget?: Budget;
  energy?: Energy;
  place?: Place;
};

export function generateLocalPlan(options: LocalPlanOptions): Activity[] {
  const start = timeToMinutes(options.startTime);
  const end = timeToMinutes(options.endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < 30 || end - start > 480) {
    throw new Error("Choose a same-day block between 30 minutes and 8 hours.");
  }

  const locked = [...(options.lockedActivities ?? [])].sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
  const excluded = new Set((options.excludedTitles ?? []).map(key));
  const previous = new Set((options.previousTitles ?? []).map(key));
  const favorites = new Set((options.favoriteTitles ?? []).map(key));
  const priorities = (options.priorities ?? []).filter((title) => !excluded.has(key(title)) && !locked.some((item) => key(item.title) === key(title))).slice(0, 4);

  const ideas = CATALOG[options.mode].filter((idea) =>
    !excluded.has(key(idea.title)) &&
    (options.budget !== "free" || !idea.cost) &&
    (options.energy !== "low" || !idea.energy) &&
    (!idea.place || !options.place || options.place === "anywhere" || idea.place === options.place)
  );
  if (ideas.length === 0 && priorities.length === 0) throw new Error("No ideas remain in this mode. Try another mode or start a new plan.");

  const result: Activity[] = [];
  const used = new Set(locked.map((item) => key(item.title)));
  let cursor = start;
  let ideaOffset = Math.abs(options.seed) % Math.max(ideas.length, 1);

  function fillGap(gapEnd: number) {
    const length = gapEnd - cursor;
    if (length <= 0) return;
    const maxCount = Math.max(1, Math.floor(length / 15));
    const count = Math.min(8, maxCount, Math.max(priorities.length, Math.round(length / 42), 1));
    const selected: Idea[] = [];
    while (priorities.length && selected.length < count) {
      const title = priorities.shift()!;
      selected.push({ title, description: options.mode === "focus" ? "Give this a clear, focused step." : options.mode === "errands" ? "Take care of this stop while you're already in motion." : "Make a little room for what matters to you." });
      used.add(key(title));
    }

    if (cursor === start && !locked.length && !selected.length) {
      const opener = ideas.find((idea) => idea.title === OPENERS[options.mode]);
      if (opener && !previous.has(key(opener.title)) && !used.has(key(opener.title))) {
        selected.push(opener);
        used.add(key(opener.title));
      }
    }

    const ordered = ideas.length ? [...ideas.slice(ideaOffset), ...ideas.slice(0, ideaOffset)] : [];
    ordered.sort((a, b) => Number(favorites.has(key(b.title))) - Number(favorites.has(key(a.title))));
    const fresh = ordered.filter((idea) => !previous.has(key(idea.title)) && !used.has(key(idea.title)));
    const remaining = ordered.filter((idea) => !used.has(key(idea.title)) && !fresh.includes(idea));
    const reusable = ordered.filter((idea) => used.has(key(idea.title)));
    for (const idea of [...fresh, ...remaining, ...reusable]) {
      if (selected.length >= count) break;
      selected.push(idea);
      used.add(key(idea.title));
    }
    if (!selected.length) throw new Error("No activities fit this block. Try another mode.");
    ideaOffset = (ideaOffset + selected.length + 1) % Math.max(ideas.length, 1);

    const base = Math.floor(length / selected.length);
    const remainder = length % selected.length;
    selected.forEach((idea, index) => {
      const next = cursor + base + (index < remainder ? 1 : 0);
      result.push({ title: idea.title, description: idea.description, start_time: minutesToTime(cursor), end_time: minutesToTime(next) });
      cursor = next;
    });
  }

  for (const item of locked) {
    const itemStart = timeToMinutes(item.start_time);
    const itemEnd = timeToMinutes(item.end_time);
    if (!Number.isFinite(itemStart) || !Number.isFinite(itemEnd) || itemStart < cursor || itemEnd <= itemStart || itemEnd > end) {
      throw new Error("A locked activity no longer fits this block. Unlock it or change the time.");
    }
    fillGap(itemStart);
    result.push(item);
    cursor = itemEnd;
  }
  fillGap(end);
  if (priorities.length) throw new Error("This block is too short for every priority. Try a longer block or fewer priorities.");
  return result;
}
