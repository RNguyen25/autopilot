import type { PostCard, PostKind, PostStage, PostTemplate } from '../social-api';

/** The accounts you can sign in as in mock mode. The last one has no handle yet, to try first-time setup. */
export const MOCK_USERS = [
  { id: 'd0c0ffee-0000-4000-8000-000000000001', email: 'dev@autopilot.test', handle: 'dev.tester', display_name: 'Dev Tester', note: 'Follows a few people' },
  { id: 'd0c0ffee-0000-4000-8000-000000000002', email: 'marisol@autopilot.test', handle: 'marisol', display_name: 'Marisol Reyes', note: 'Errand queen' },
  { id: 'd0c0ffee-0000-4000-8000-000000000003', email: 'theo@autopilot.test', handle: 'theo.k', display_name: 'Theo K.', note: 'Goal grinder' },
  { id: 'd0c0ffee-0000-4000-8000-000000000004', email: 'juniper@autopilot.test', handle: 'juniper.wren', display_name: 'Juniper Wren', note: 'Lazy-day expert' },
  { id: 'd0c0ffee-0000-4000-8000-000000000005', email: 'ash@autopilot.test', handle: 'ash_runs', display_name: 'Ash', note: 'Active recovery' },
  { id: 'd0c0ffee-0000-4000-8000-000000000006', email: 'new@autopilot.test', handle: null, display_name: '', note: 'No handle yet' },
] as const;
export type MockUser = (typeof MOCK_USERS)[number];

/** A flat, poster-style "photo" so seeded photo posts have something to show. */
function poster(bg: string, a: string, b: string, c: string, label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="${bg}"/><circle cx="600" cy="260" r="170" fill="${a}" stroke="#111" stroke-width="18"/><path d="M80 760 L330 380 L560 760 Z" fill="${b}" stroke="#111" stroke-width="18" stroke-linejoin="round"/><rect x="420" y="560" width="300" height="300" fill="${c}" stroke="#111" stroke-width="18" transform="rotate(12 570 710)"/><path d="M60 140 q60 -70 120 0 t120 0 t120 0" fill="none" stroke="#111" stroke-width="22" stroke-linecap="round"/><text x="60" y="940" font-family="Impact, Arial Black, sans-serif" font-size="88" fill="#111">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

type SeedPost = { id: string; user: number; minutesAgo: number; kind: PostKind; stage: PostStage; template: PostTemplate; caption: string; card: PostCard; photo?: string };

const date = (minutesAgo: number, now: number) => {
  const d = new Date(now - minutesAgo * 60000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Seed posts, comments, follows and likes. Times are relative to when the mock was first created. */
export function seedPosts(now: number): SeedPost[] {
  const d = (m: number) => date(m, now);
  return [
    { id: 'f0c0ffee-0000-4000-8000-000000000001', user: 1, minutesAgo: 25, kind: 'block', stage: 'complete', template: 'stamp', caption: 'Errand blitz done. 5/5 finished. Fit: 5/5. #errandblitz #autopilot',
      card: { mode: 'errands', date: d(25), start: '09:00', end: '10:30', minutes: 90, total: 5, done: 5, fit: 5, items: [{ title: 'Pick up package', status: 'done' }, { title: 'Pharmacy run', status: 'done' }, { title: 'Return library books', status: 'done' }, { title: 'Groceries', status: 'done' }, { title: 'Drop off dry cleaning', status: 'done' }] } },
    { id: 'f0c0ffee-0000-4000-8000-000000000002', user: 2, minutesAgo: 70, kind: 'block', stage: 'progress', template: 'checklist', caption: '2 of 4 down. Now: Outline chapter three. #goalgrind #autopilot',
      card: { mode: 'focus', date: d(70), start: '13:00', end: '15:00', minutes: 120, total: 4, done: 2, current: 'Outline chapter three', items: [{ title: 'Inbox to zero', status: 'done' }, { title: 'Review notes', status: 'done' }, { title: 'Outline chapter three', status: 'pending' }, { title: 'Draft intro', status: 'pending' }] } },
    { id: 'f0c0ffee-0000-4000-8000-000000000003', user: 3, minutesAgo: 140, kind: 'block', stage: 'complete', template: 'poster', caption: 'Closed out 2 hr of lazy day. 3 of 3 actually happened. #lazyday #autopilot',
      card: { mode: 'lazy', date: d(140), start: '10:00', end: '12:00', minutes: 120, total: 3, done: 3, fit: 4, items: [{ title: 'Slow breakfast', status: 'done' }, { title: 'Read on the porch', status: 'done' }, { title: 'Nap, no alarm', status: 'done' }] },
      photo: poster('#ff7bac', '#ffd60a', '#00a6a6', '#fff8e7', 'PORCH HOURS') },
    { id: 'f0c0ffee-0000-4000-8000-000000000004', user: 4, minutesAgo: 210, kind: 'block', stage: 'planned', template: 'ticket', caption: 'Active recovery loading: 3 things between 5:00 pm–6:00 pm. No overthinking. #activerecovery #autopilot',
      card: { mode: 'active', date: d(210), start: '17:00', end: '18:00', minutes: 60, total: 3, done: 0, items: [{ title: 'Easy jog', status: 'pending' }, { title: 'Stretch', status: 'pending' }, { title: 'Foam roll', status: 'pending' }] } },
    { id: 'f0c0ffee-0000-4000-8000-000000000005', user: 1, minutesAgo: 60 * 26, kind: 'day', stage: 'complete', template: 'checklist', caption: 'Day wrapped: 3 blocks, 9 activities, 5 hr well spent. Fit: 4/5. #errandblitz #autopilot',
      card: { mode: 'errands', date: d(60 * 26), blocks: 3, minutes: 300, total: 11, done: 9, fit: 4, items: [{ title: 'Bank', status: 'done' }, { title: 'Hardware store', status: 'done' }, { title: 'Call landlord', status: 'skipped' }, { title: 'Meal prep', status: 'done' }, { title: 'Laundry', status: 'done' }] } },
    { id: 'f0c0ffee-0000-4000-8000-000000000006', user: 2, minutesAgo: 60 * 30, kind: 'block', stage: 'complete', template: 'stamp', caption: 'Block complete ✓ 4 activities done. #goalgrind #autopilot',
      card: { mode: 'focus', date: d(60 * 30), start: '08:00', end: '10:00', minutes: 120, total: 4, done: 4, fit: 5, items: [{ title: 'Deep work sprint', status: 'done' }, { title: 'Walk break', status: 'done' }, { title: 'Second sprint', status: 'done' }, { title: 'Plan tomorrow', status: 'done' }] },
      photo: poster('#00a6a6', '#ff4b1f', '#ffd60a', '#ff7bac', 'DESK DONE') },
    { id: 'f0c0ffee-0000-4000-8000-000000000007', user: 0, minutesAgo: 60 * 50, kind: 'block', stage: 'complete', template: 'ticket', caption: 'Social done. 3/3 finished. #socialday #autopilot',
      card: { mode: 'social', date: d(60 * 50), start: '18:00', end: '20:00', minutes: 120, total: 3, done: 3, fit: 5, items: [{ title: 'Call Sam', status: 'done' }, { title: 'Dinner with friends', status: 'done' }, { title: 'Board game', status: 'done' }] } },
    { id: 'f0c0ffee-0000-4000-8000-000000000008', user: 3, minutesAgo: 60 * 75, kind: 'block', stage: 'planned', template: 'poster', caption: 'Recovery loading: 3 things between 7:00 pm–8:30 pm. #recovery #autopilot',
      card: { mode: 'recovery', date: d(60 * 75), start: '19:00', end: '20:30', minutes: 90, total: 3, done: 0, items: [{ title: 'Warm bath', status: 'pending' }, { title: 'Herbal tea', status: 'pending' }, { title: 'Journal', status: 'pending' }] } },
  ];
}

/** [post index, user index, body, minutes after the post] */
export const SEED_COMMENTS: [number, number, string, number][] = [
  [0, 0, 'Five for five! Teach me your ways.', 6],
  [0, 3, 'The dry cleaning always gets skipped for me 😅', 12],
  [1, 1, 'Chapter three is the hardest one. You got this.', 8],
  [2, 4, 'Nap with no alarm is elite.', 20],
  [2, 0, 'Saving this plan for Sunday.', 33],
  [3, 2, 'See you on the trail!', 5],
  [6, 1, 'Board game night is the best kind of plan.', 40],
];
/** [follower index, followee index] */
export const SEED_FOLLOWS: [number, number][] = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [3, 0], [3, 1], [4, 3], [2, 4]];
/** [post index, user index] */
export const SEED_LIKES: [number, number][] = [[0, 0], [0, 2], [0, 3], [1, 0], [2, 0], [2, 1], [2, 4], [3, 1], [5, 0], [5, 2], [6, 1], [6, 2]];
