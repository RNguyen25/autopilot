export type Activity = {
  title: string;
  description: string;
  start_time: string;
  end_time: string;
};

type Draft = Pick<Activity, "title" | "description">;

const catalog: Draft[] = [
  { title: "Ease into it", description: "Take a breath, get comfortable, and choose one small intention." },
  { title: "Make a cozy drink", description: "A small pause can make the whole block feel different." },
  { title: "Tidy one little corner", description: "Pick one surface. Stop when the time is up." },
  { title: "Step outside", description: "Fresh air and a short walk, at your own pace." },
  { title: "Read a few pages", description: "Enjoy something that has nothing to do with a deadline." },
  { title: "Put on a playlist", description: "Let a favorite album set the pace for a while." },
  { title: "Stretch and reset", description: "Move gently; there is nothing to accomplish here." },
  { title: "Make a simple snack", description: "Something easy and satisfying, no big production." },
  { title: "Write a quick note", description: "Get a thought out of your head and onto a page." },
  { title: "Enjoy a screen break", description: "Put your phone aside and let your mind wander." },
  { title: "Take care of one tiny task", description: "Choose something you can finish without a big setup." },
  { title: "Wind down", description: "Leave a few calm minutes before the rest of your day." },
];

const toMinute = (time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};

const toTime = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

function fillGap(start: number, end: number, excluded: string[]): Activity[] {
  const blocked = new Set(excluded.map((title) => title.trim().toLowerCase()));
  const pool = catalog.filter((item) => !blocked.has(item.title.toLowerCase()));
  if (pool.length === 0) throw new Error("No activities remain after those vetoes. Start a fresh plan.");
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const available = end - start;
  let count = Math.ceil(available / 45);
  if (available >= 75) count = Math.max(count, 3);
  count = Math.min(count, pool.length);
  const chosen: Draft[] = [];
  const take = (title: string) => {
    const index = pool.findIndex((item) => item.title === title);
    return index < 0 ? undefined : pool.splice(index, 1)[0];
  };
  if (count > 1) {
    const opener = take("Ease into it");
    if (opener) chosen.push(opener);
  }
  const closer = count >= 3 ? take("Wind down") : undefined;
  while (chosen.length < count) {
    if (closer && chosen.length === count - 1) chosen.push(closer);
    else chosen.push(pool.shift()!);
  }
  const base = Math.floor(available / count);
  const remainder = available % count;
  let cursor = start;
  return chosen.map((item, index) => {
    const stop = cursor + base + (index < remainder ? 1 : 0);
    const result = { ...item, start_time: toTime(cursor), end_time: toTime(stop) };
    cursor = stop;
    return result;
  });
}

export function generateDemo(start: string, end: string, locked: Activity[], excluded: string[]): Activity[] {
  const blockStart = toMinute(start), blockEnd = toMinute(end);
  const count = blockEnd - blockStart;
  if (count < 30 || count > 480) throw new Error("Choose a same-day block between 30 minutes and 8 hours.");
  const sorted = [...locked].sort((a, b) => a.start_time.localeCompare(b.start_time));
  const result: Activity[] = [];
  let cursor = blockStart;
  for (const item of sorted) {
    const itemStart = toMinute(item.start_time), itemEnd = toMinute(item.end_time);
    if (itemStart < cursor || itemEnd > blockEnd || itemEnd <= itemStart) throw new Error("Locked activities do not fit this block.");
    if (itemStart > cursor) result.push(...fillGap(cursor, itemStart, excluded));
    result.push(item);
    cursor = itemEnd;
  }
  if (cursor < blockEnd) result.push(...fillGap(cursor, blockEnd, excluded));
  return result;
}
