import { AccountError } from '../account-api';
import type { Me, Preferences, SavedPlan, Session } from '../product-types';
import type { Comment, FollowProfile, Post, PostCard, PostDraft, SocialProfile } from '../social-api';
import { MOCK_USERS, SEED_COMMENTS, SEED_FOLLOWS, SEED_LIKES, seedPosts } from './mock-data';
import type { MockInit } from './mock-mode';

/*
 * An in-browser stand-in for the Go API and Supabase, used only in mock mode.
 * It answers the same paths with the same shapes and enforces the same rules
 * that matter for trying the app: you write only as yourself, a handle is
 * needed to post, comment or follow, authors can remove comments on their posts.
 * Data lives in localStorage so it survives reloads; "Reset mock data" clears it.
 */

const STORE_KEY = 'autopilot-dev-mock-v1';
const DEFAULT_PREFERENCES: Preferences = { day_type: 'lazy', energy: 'low', budget: 'free', place: 'anywhere', must_dos: [] };

type PostRecord = Omit<Post, 'likes' | 'liked' | 'mine' | 'following' | 'comments' | 'latest_comment' | 'author'> & { user_id: string };
type CommentRecord = { id: string; post_id: string; user_id: string; body: string; created_at: string };
type MeRecord = Me['profile'];
type Store = {
  version: 1;
  profiles: Record<string, SocialProfile>;
  me: Record<string, MeRecord>;
  plans: Record<string, Record<string, SavedPlan>>;
  posts: PostRecord[];
  likes: { post_id: string; user_id: string }[];
  comments: CommentRecord[];
  follows: { follower_id: string; followee_id: string; created_at: string }[];
};

let memory: Store | null = null;
const iso = (time: number) => new Date(time).toISOString();
const clone = <T,>(value: T): T => structuredClone(value);
const fail = (status: number, message: string): never => { throw new AccountError(message, status); };

function seed(): Store {
  const now = Date.now();
  const users = MOCK_USERS;
  const posts = seedPosts(now);
  const store: Store = { version: 1, profiles: {}, me: {}, plans: {}, posts: [], likes: [], comments: [], follows: [] };
  for (const user of users) if (user.handle) store.profiles[user.id] = { user_id: user.id, handle: user.handle, display_name: user.display_name };
  store.posts = posts.map((p) => ({ id: p.id, user_id: users[p.user].id, kind: p.kind, stage: p.stage, template: p.template, caption: p.caption, card: p.card,
    photo: p.photo ? { url: p.photo, width: 800, height: 1000 } : null, created_at: iso(now - p.minutesAgo * 60000) }));
  store.comments = SEED_COMMENTS.map(([post, user, body, after], i) => ({ id: `c0c0ffee-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, post_id: posts[post].id, user_id: users[user].id, body,
    created_at: iso(now - (posts[post].minutesAgo - after) * 60000) }));
  store.follows = SEED_FOLLOWS.map(([a, b]) => ({ follower_id: users[a].id, followee_id: users[b].id, created_at: iso(now - 86400000) }));
  store.likes = SEED_LIKES.map(([post, user]) => ({ post_id: posts[post].id, user_id: users[user].id }));
  return store;
}

function load(): Store {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Store) : null;
    memory = parsed?.version === 1 ? parsed : seed();
  } catch { memory = seed(); }
  return memory;
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(memory)); }
  catch { console.warn('Mock data is too large for localStorage (photos are big). It works until you reload.'); }
}

/** Clears every mock post, comment, follow, plan and handle, back to the seed. */
export function resetMockData() {
  memory = null;
  try { localStorage.removeItem(STORE_KEY); } catch { /* storage unavailable */ }
}

function viewerFrom(token: string) {
  const id = token.startsWith('mock.') ? token.slice(5) : '';
  if (!MOCK_USERS.some((user) => user.id === id)) fail(401, 'Sign in again to use account storage.');
  return id;
}
const requireHandle = (store: Store, uid: string, action: string) => store.profiles[uid] ?? fail(409, `Pick a handle before ${action}.`);

function meFor(store: Store, uid: string): Me {
  const profile = store.me[uid] ??= { user_id: uid, display_name: '', preferences: clone(DEFAULT_PREFERENCES), personalization_enabled: true, learning_reset_at: null, revision: 1, updated_at: iso(Date.now()) };
  const reset = profile.learning_reset_at ? Date.parse(profile.learning_reset_at) : 0;
  const checkIns = Object.values(store.plans[uid] ?? {}).filter((plan) => plan.session.feedback && (plan.session.feedback.submittedAt ?? 0) > reset)
    .sort((a, b) => (b.session.feedback?.submittedAt ?? 0) - (a.session.feedback?.submittedAt ?? 0));
  const feedback_notes: string[] = [];
  const seenNotes = new Set<string>();
  if (profile.personalization_enabled) {
    for (const plan of checkIns) {
      const note = compactFeedbackNote(plan.session.feedback?.changes ?? '');
      const key = note.toLowerCase();
      if (!note || seenNotes.has(key)) continue;
      seenNotes.add(key);
      feedback_notes.push(note);
      if (feedback_notes.length === 6) break;
    }
  }
  return { profile: clone(profile), personalization: { favorite_titles: [], avoided_titles: [], feedback_notes, preferred_day_type: null, feedback_count: profile.personalization_enabled ? checkIns.length : 0 } };
}

function compactFeedbackNote(value: string) {
  const note = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  const characters = Array.from(note);
  return characters.length > 240 ? `${characters.slice(0, 237).join('')}...` : note;
}

function commentView(store: Store, c: CommentRecord, uid: string): Comment {
  const post = store.posts.find((p) => p.id === c.post_id);
  return { id: c.id, post_id: c.post_id, body: c.body, created_at: c.created_at, author: clone(store.profiles[c.user_id]), mine: c.user_id === uid, can_delete: c.user_id === uid || post?.user_id === uid };
}
function postView(store: Store, p: PostRecord, uid: string): Post {
  const comments = store.comments.filter((c) => c.post_id === p.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { user_id, ...rest } = p;
  return {
    ...clone(rest), author: clone(store.profiles[user_id]), mine: user_id === uid,
    likes: store.likes.filter((l) => l.post_id === p.id).length, liked: store.likes.some((l) => l.post_id === p.id && l.user_id === uid),
    following: store.follows.some((f) => f.follower_id === uid && f.followee_id === user_id),
    comments: comments.length, latest_comment: comments[0] ? commentView(store, comments[0], uid) : null,
  };
}
function followProfiles(store: Store, uid: string, ids: string[]): FollowProfile[] {
  return ids.filter((id) => store.profiles[id]).map((id) => ({ ...clone(store.profiles[id]), following: store.follows.some((f) => f.follower_id === uid && f.followee_id === id) }));
}
const newest = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id);

async function photoFrom(blob: Blob) {
  const url = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); });
  const bitmap = await createImageBitmap(blob);
  const photo = { url, width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return photo;
}

export async function handleMock(path: string, token: string, init: MockInit): Promise<unknown> {
  const store = load();
  const uid = viewerFrom(token);
  const method = init.method ?? 'GET';
  const url = new URL(path, 'http://mock.local');
  const parts = url.pathname.split('/').filter(Boolean);
  const body = (init.json ?? {}) as Record<string, unknown>;
  const result = await route();
  save();
  return result === undefined ? undefined : clone(result);

  async function route(): Promise<unknown> {
    // ---- Account profile and saved plans ----
    if (url.pathname === '/me') {
      const me = meFor(store, uid);
      if (method === 'PATCH') {
        const profile = store.me[uid];
        if (body.expected_revision !== profile.revision) fail(409, 'Saved data changed elsewhere. Your unsaved changes are retained.');
        for (const key of ['display_name', 'preferences', 'personalization_enabled'] as const) if (key in body) (profile as Record<string, unknown>)[key] = body[key];
        profile.revision += 1; profile.updated_at = iso(Date.now());
        return meFor(store, uid);
      }
      return me;
    }
    if (url.pathname === '/me/personalization') {
      meFor(store, uid);
      store.me[uid].learning_reset_at = iso(Date.now()); store.me[uid].revision += 1;
      return meFor(store, uid);
    }
    if (parts[0] === 'saved-plans') {
      const plans = (store.plans[uid] ??= {});
      const id = parts[1];
      if (!id && method === 'GET') return { plans: Object.values(plans).sort((a, b) => b.updated_at.localeCompare(a.updated_at)) };
      if (!id && method === 'POST') {
        const session = body.session as Session;
        const existing = plans[body.id as string];
        if (existing) return existing;
        const now = iso(Date.now());
        return (plans[body.id as string] = { id: body.id as string, schema_version: 1, session, revision: 1, created_at: now, updated_at: now });
      }
      const plan = plans[id] ?? fail(404, 'Saved plan not found.');
      if (method === 'GET') return plan;
      if (method === 'DELETE') {
        if (Number(url.searchParams.get('revision')) !== plan.revision) fail(409, 'This record changed. Reload before saving again.');
        delete plans[id];
        return undefined;
      }
      if (body.expected_revision !== plan.revision) fail(409, 'This record changed. Reload before saving again.');
      return (plans[id] = { ...plan, session: body.session as Session, revision: plan.revision + 1, updated_at: iso(Date.now()) });
    }

    // ---- Community ----
    if (url.pathname === '/social/me') {
      if (method === 'PUT') {
        const handle = String(body.handle ?? '').trim().toLowerCase();
        const displayName = String(body.display_name ?? '').trim();
        if (!/^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$/.test(handle) || handle.includes('..') || displayName.length > 60) fail(400, 'Use a handle of 3–24 lowercase letters, numbers, underscores or dots, and a display name up to 60 characters.');
        if (Object.values(store.profiles).some((p) => p.handle === handle && p.user_id !== uid)) fail(409, 'That handle is taken. Try another.');
        store.profiles[uid] = { user_id: uid, handle, display_name: displayName };
      }
      return { profile: store.profiles[uid] ?? null };
    }
    if (url.pathname === '/social/suggestions') {
      const followed = new Set(store.follows.filter((f) => f.follower_id === uid).map((f) => f.followee_id));
      const ids = [...new Set([...store.posts].sort(newest).map((p) => p.user_id))].filter((id) => id !== uid && !followed.has(id)).slice(0, 5);
      return { profiles: followProfiles(store, uid, ids) };
    }
    if (parts[0] === 'social' && parts[1] === 'profiles') {
      const profile = Object.values(store.profiles).find((p) => p.handle === parts[2]) ?? fail(404, 'No account uses that handle.');
      return {
        profile, mine: profile.user_id === uid, posts: store.posts.filter((p) => p.user_id === profile.user_id).length,
        followers: store.follows.filter((f) => f.followee_id === profile.user_id).length, following: store.follows.filter((f) => f.follower_id === profile.user_id).length,
        is_following: store.follows.some((f) => f.follower_id === uid && f.followee_id === profile.user_id),
      };
    }
    if (url.pathname === '/posts' && method === 'GET') {
      let posts = [...store.posts].sort(newest);
      const handle = url.searchParams.get('handle');
      if (handle) {
        const owner = Object.values(store.profiles).find((p) => p.handle === handle) ?? fail(404, 'No account uses that handle.');
        posts = posts.filter((p) => p.user_id === owner.user_id);
      }
      if (url.searchParams.get('scope') === 'following') {
        const ids = new Set([uid, ...store.follows.filter((f) => f.follower_id === uid).map((f) => f.followee_id)]);
        posts = posts.filter((p) => ids.has(p.user_id));
      }
      const before = url.searchParams.get('before');
      const beforeId = url.searchParams.get('before_id') ?? '';
      if (before) posts = posts.filter((p) => p.created_at < before || (p.created_at === before && p.id < beforeId));
      const limit = Number(url.searchParams.get('limit') ?? 12);
      const page = posts.slice(0, limit);
      const last = page[page.length - 1];
      return { posts: page.map((p) => postView(store, p, uid)), next: posts.length > limit && last ? { before: last.created_at, before_id: last.id } : null };
    }
    if (url.pathname === '/posts' && method === 'POST') {
      requireHandle(store, uid, 'posting');
      let draft = body as unknown as PostDraft;
      let photo: PostRecord['photo'] = null;
      if (init.form) {
        draft = JSON.parse(String(init.form.get('post')));
        const file = init.form.get('photo');
        if (file instanceof Blob) photo = await photoFrom(file);
      }
      const record: PostRecord = { id: crypto.randomUUID(), user_id: uid, kind: draft.kind, stage: draft.stage, template: draft.template, caption: draft.caption.trim().slice(0, 2200), card: draft.card as PostCard, photo, created_at: iso(Date.now()) };
      store.posts.unshift(record);
      return postView(store, record, uid);
    }
    if (parts[0] === 'posts' && parts[1]) {
      const post = store.posts.find((p) => p.id === parts[1]) ?? fail(404, 'Post not found.');
      if (parts[2] === 'like') {
        store.likes = store.likes.filter((l) => !(l.post_id === post.id && l.user_id === uid));
        if (method === 'PUT') store.likes.push({ post_id: post.id, user_id: uid });
        return { likes: store.likes.filter((l) => l.post_id === post.id).length, liked: method === 'PUT' };
      }
      if (parts[2] === 'comments') {
        if (method === 'POST') {
          requireHandle(store, uid, 'commenting');
          const text = String(body.body ?? '').trim();
          if (text.length < 1 || text.length > 1000) fail(400, 'Write a comment of 1–1000 characters.');
          const record: CommentRecord = { id: crypto.randomUUID(), post_id: post.id, user_id: uid, body: text, created_at: iso(Date.now()) };
          store.comments.push(record);
          return commentView(store, record, uid);
        }
        const after = url.searchParams.get('after');
        const afterId = url.searchParams.get('after_id') ?? '';
        const all = store.comments.filter((c) => c.post_id === post.id).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
          .filter((c) => !after || c.created_at > after || (c.created_at === after && c.id > afterId));
        const page = all.slice(0, 40);
        const last = page[page.length - 1];
        return { comments: page.map((c) => commentView(store, c, uid)), next: all.length > 40 && last ? { after: last.created_at, after_id: last.id } : null };
      }
      if (post.user_id !== uid) fail(404, 'Post not found.');
      store.posts = store.posts.filter((p) => p.id !== post.id);
      store.likes = store.likes.filter((l) => l.post_id !== post.id);
      store.comments = store.comments.filter((c) => c.post_id !== post.id);
      return undefined;
    }
    if (parts[0] === 'comments' && parts[1]) {
      const comment = store.comments.find((c) => c.id === parts[1]);
      const post = comment && store.posts.find((p) => p.id === comment.post_id);
      if (!comment || (comment.user_id !== uid && post?.user_id !== uid)) fail(404, 'Comment not found, or it isn’t yours to delete.');
      store.comments = store.comments.filter((c) => c.id !== parts[1]);
      return undefined;
    }
    if (parts[0] === 'follows' && parts[1]) {
      const target = parts[1];
      if (method === 'GET') {
        const direction = url.searchParams.get('direction');
        const ids = store.follows.filter((f) => (direction === 'followers' ? f.followee_id === target : f.follower_id === target)).sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((f) => (direction === 'followers' ? f.follower_id : f.followee_id));
        return { profiles: followProfiles(store, uid, ids) };
      }
      if (target === uid) fail(400, 'You can’t follow yourself.');
      if (method === 'PUT') {
        requireHandle(store, uid, 'following anyone');
        if (!store.profiles[target]) fail(404, 'That account has no handle yet.');
        if (!store.follows.some((f) => f.follower_id === uid && f.followee_id === target)) store.follows.push({ follower_id: uid, followee_id: target, created_at: iso(Date.now()) });
      } else store.follows = store.follows.filter((f) => !(f.follower_id === uid && f.followee_id === target));
      return { following: method === 'PUT', followers: store.follows.filter((f) => f.followee_id === target).length };
    }
    return fail(404, 'Endpoint not found.');
  }
}
