import { MODES, formatDuration, formatTime, timeToMinutes, type DayMode } from './local-planner';
import type { Session } from './product-types';
import type { PostCard, PostKind, PostStage, PostTemplate } from './social-api';

export const TEMPLATES: { id: PostTemplate; name: string }[] = [
  { id: 'ticket', name: 'Ticket' },
  { id: 'poster', name: 'Poster' },
  { id: 'checklist', name: 'Checklist' },
  { id: 'stamp', name: 'Stamp' },
];

export const STAGE_LABEL: Record<PostStage, string> = { planned: 'Planned', progress: 'In progress', complete: 'Done' };
export const modeOf = (mode: DayMode) => MODES.find((item) => item.id === mode) ?? MODES[0];

const TAGS: Record<DayMode, string> = { lazy: '#lazyday', focus: '#goalgrind', recovery: '#recovery', social: '#socialday', errands: '#errandblitz', active: '#activerecovery' };
const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
const pad = (n: number) => String(n).padStart(2, '0');
export const localDate = (time: number) => { const d = new Date(time); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const stageOf = (phase: Session['phase']): PostStage => (phase === 'review' ? 'planned' : phase === 'running' ? 'progress' : 'complete');
const items = (sessions: Session[]) => sessions.flatMap((s) => s.items).slice(0, 8).map((item) => ({ title: item.title, status: item.status }));
const activeTitle = (session: Session) => session.phase === 'running'
  ? (session.items.find((item) => item.id === session.activeItemId && item.status === 'pending') ?? session.items.find((item) => item.status === 'pending'))?.title
  : undefined;

/** One block, at the stage its phase is in. */
export function blockCard(session: Session): { stage: PostStage; card: PostCard } {
  const stage = stageOf(session.phase);
  const minutes = clamp(timeToMinutes(session.end) - timeToMinutes(session.start), 15, 1440);
  const card: PostCard = {
    mode: session.mode, date: localDate(session.createdAt), start: session.start, end: session.end, minutes,
    total: session.items.length, done: session.items.filter((item) => item.status === 'done').length, items: items([session]),
  };
  const current = activeTitle(session);
  if (stage === 'progress' && current) card.current = current;
  if (stage === 'complete' && session.feedback) card.fit = session.feedback.fit;
  return { stage, card };
}

/** Every block made on one calendar day. The stage is the furthest the whole day has honestly reached. */
export function dayCard(sessions: Session[]): { stage: PostStage; card: PostCard } | null {
  const day = sessions.slice(0, 20);
  if (!day.length) return null;
  const stage: PostStage = day.every((s) => s.phase === 'complete') ? 'complete' : day.some((s) => s.phase !== 'review') ? 'progress' : 'planned';
  const counts = new Map<DayMode, number>();
  for (const s of day) counts.set(s.mode, (counts.get(s.mode) ?? 0) + 1);
  const mode = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const total = clamp(day.reduce((sum, s) => sum + s.items.length, 0), 1, 640);
  const card: PostCard = {
    mode, date: localDate(day[0].createdAt), blocks: day.length,
    minutes: clamp(day.reduce((sum, s) => sum + timeToMinutes(s.end) - timeToMinutes(s.start), 0), 15, 1440),
    total, done: Math.min(total, day.reduce((sum, s) => sum + s.items.filter((item) => item.status === 'done').length, 0)), items: items(day),
  };
  const running = day.find((s) => s.phase === 'running');
  const current = running && activeTitle(running);
  if (stage === 'progress' && current) card.current = current;
  const fits = day.flatMap((s) => (s.feedback ? [s.feedback.fit] : []));
  if (stage === 'complete' && fits.length) card.fit = Math.round(fits.reduce((a, b) => a + b, 0) / fits.length);
  return { stage, card };
}

/** Sessions created on the same local day as `time`, newest first, without duplicates. */
export function sessionsOnDay(sessions: (Session | null)[], time = Date.now()) {
  const date = localDate(time);
  const seen = new Set<string>();
  return sessions.filter((s): s is Session => {
    if (!s || seen.has(s.id) || localDate(s.createdAt) !== date) return false;
    seen.add(s.id);
    return true;
  });
}

export function timeLabel(kind: PostKind, card: PostCard) {
  return kind === 'block' && card.start && card.end ? `${formatTime(card.start)} – ${formatTime(card.end)}` : `${card.blocks ?? 1} ${card.blocks === 1 ? 'block' : 'blocks'} · ${formatDuration(card.minutes)}`;
}
export function dateLabel(card: PostCard) {
  const [y, m, d] = card.date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Ready-made captions. `seed` cycles through the variants for the "new caption" button. */
export function captionFor(kind: PostKind, stage: PostStage, card: PostCard, seed = 0) {
  const mode = modeOf(card.mode);
  const name = mode.name.toLowerCase();
  const time = card.minutes ? formatDuration(card.minutes) : '';
  const first = card.items.find((item) => item.status === 'pending')?.title ?? card.items[0]?.title ?? 'something good';
  const fit = card.fit ? ` Fit: ${card.fit}/5.` : '';
  const span = kind === 'block' && card.start && card.end ? `${formatTime(card.start)}–${formatTime(card.end)}` : time;
  const blocks = card.blocks ?? 1;
  const variants: Record<PostKind, Record<PostStage, string[]>> = {
    block: {
      planned: [
        `${mode.name} loading: ${card.total} ${card.total === 1 ? 'thing' : 'things'} between ${span}. No overthinking.`,
        `Blocked out ${time} for a ${name}. First up: ${first}.`,
        `The plan is the plan. ${mode.name}, ${span}, starting with ${first}.`,
      ],
      progress: [
        `${card.done} of ${card.total} down.${card.current ? ` Now: ${card.current}.` : ''}`,
        `Mid-${name} check-in: ${card.done}/${card.total} done and still going.`,
        `In motion.${card.current ? ` ${card.current} is happening right now.` : ''} ${card.total - card.done} to go.`,
      ],
      complete: [
        `${mode.name} done. ${card.done}/${card.total} finished.${fit}`,
        `Closed out ${time} of ${name}. ${card.done} of ${card.total} actually happened.${fit}`,
        `Block complete ✓ ${span}, ${card.done} ${card.done === 1 ? 'activity' : 'activities'} done.${fit}`,
      ],
    },
    day: {
      planned: [
        `${blocks} ${blocks === 1 ? 'block' : 'blocks'} lined up today. ${time} of free time, spoken for.`,
        `Today's plan: ${blocks} ${blocks === 1 ? 'block' : 'blocks'}, ${card.total} activities, zero deciding.`,
        `Mapped out the day. Mostly ${name}, starting with ${first}.`,
      ],
      progress: [
        `${card.done} of ${card.total} done across ${blocks} ${blocks === 1 ? 'block' : 'blocks'} so far today.`,
        `Day in progress: ${card.done}/${card.total} and counting.${card.current ? ` Now: ${card.current}.` : ''}`,
        `Halfway-ish through today. ${card.total - card.done} left on the list.`,
      ],
      complete: [
        `Day wrapped: ${blocks} ${blocks === 1 ? 'block' : 'blocks'}, ${card.done} activities, ${time} well spent.${fit}`,
        `That's a day. ${card.done} of ${card.total} done.${fit}`,
        `Logged off for today ✓ ${card.done} things done across ${blocks} ${blocks === 1 ? 'block' : 'blocks'}.${fit}`,
      ],
    },
  };
  const options = variants[kind][stage];
  return `${options[((seed % options.length) + options.length) % options.length]} ${TAGS[card.mode]} #autopilot`;
}
