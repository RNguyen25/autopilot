import { expect, test, type Page, type Route } from '@playwright/test';
import type { SavedPlan } from '../src/lib/product-types';
import type { Comment, Post, PostDraft, SocialProfile } from '../src/lib/social-api';

const authURL = process.env.NEXT_PUBLIC_SUPABASE_URL;
test.skip(!process.env.E2E_AUTH || !authURL, 'Build with the documented mocked Supabase test configuration to run community feed scenarios.');

const WEB_PORT = process.env.E2E_WEB_PORT ?? '3003';
const headers = { 'access-control-allow-origin': `http://127.0.0.1:${WEB_PORT}`, 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-allow-headers': 'authorization,apikey,content-type,x-client-info,x-supabase-api-version', 'content-type': 'application/json' };
const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '55555555-5555-4555-8555-555555555555';
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, headers, body: JSON.stringify(body) });
const ownerOf = (route: Route) => JSON.parse(Buffer.from(route.request().headers().authorization!.split(' ')[1].split('.')[1], 'base64url').toString()).sub as string;

/** Mocks Supabase Auth, the account API and the social API, keeping posts, comments and follows in memory. */
async function mockSocial(page: Page) {
  const profiles = new Map<string, SocialProfile>([
    [userB, { user_id: userB, handle: 'marisol', display_name: 'Marisol' }],
    [userC, { user_id: userC, handle: 'theo.k', display_name: 'Theo' }],
  ]);
  const likes = new Map<string, Set<string>>();
  const follows = new Set<string>();
  const followKey = (a: string, b: string) => `${a}>${b}`;
  type Stored = Omit<Post, 'likes' | 'liked' | 'mine' | 'following' | 'comments' | 'latest_comment'>;
  const stored: Stored[] = [
    { id: '33333333-3333-4333-8333-333333333333', kind: 'block', stage: 'complete', template: 'poster', caption: 'Errand blitz done. 5/5 finished. #errandblitz #autopilot',
      card: { mode: 'errands', date: '2026-11-11', start: '09:00', end: '10:30', minutes: 90, total: 5, done: 5, items: [{ title: 'Pick up package', status: 'done' }, { title: 'Pharmacy', status: 'done' }], fit: 5 },
      photo: null, created_at: new Date(Date.now() - 3_600_000).toISOString(), author: profiles.get(userB)! },
    { id: '44444444-4444-4444-8444-444444444444', kind: 'block', stage: 'planned', template: 'ticket', caption: 'Goal grind loading.',
      card: { mode: 'focus', date: '2026-11-11', start: '13:00', end: '15:00', minutes: 120, total: 1, done: 0, items: [{ title: 'Write', status: 'pending' }] },
      photo: null, created_at: new Date(Date.now() - 7_200_000).toISOString(), author: profiles.get(userC)! },
  ];
  type StoredComment = { id: string; post_id: string; user_id: string; body: string; created_at: string };
  const comments: StoredComment[] = [
    { id: 'c1111111-1111-4111-8111-111111111111', post_id: stored[0].id, user_id: userC, body: 'Pharmacy line was wild today.', created_at: new Date(Date.now() - 3_000_000).toISOString() },
    { id: 'c2222222-2222-4222-8222-222222222222', post_id: stored[0].id, user_id: userB, body: 'Worth it though!', created_at: new Date(Date.now() - 2_000_000).toISOString() },
  ];
  const uploads: { draft: PostDraft; photo: boolean; photoType: string }[] = [];
  const followRequests: { method: string; target: string }[] = [];
  const plans = new Map<string, SavedPlan>();
  const commentView = (c: StoredComment, owner: string): Comment => {
    const post = stored.find((p) => p.id === c.post_id);
    return { id: c.id, post_id: c.post_id, body: c.body, created_at: c.created_at, author: profiles.get(c.user_id)!, mine: c.user_id === owner, can_delete: c.user_id === owner || post?.author.user_id === owner };
  };
  const view = (post: Stored, owner: string): Post => {
    const thread = comments.filter((c) => c.post_id === post.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { ...post, likes: likes.get(post.id)?.size ?? 0, liked: likes.get(post.id)?.has(owner) ?? false, mine: post.author.user_id === owner,
      following: follows.has(followKey(owner, post.author.user_id)), comments: thread.length, latest_comment: thread[0] ? commentView(thread[0], owner) : null };
  };
  const followerCount = (id: string) => [...follows].filter((key) => key.endsWith(`>${id}`)).length;

  await page.route('**/health', (route) => json(route, { status: 'ok', source: 'demo', ai_available: false }));
  await page.route(`${authURL}/auth/v1/**`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (route.request().url().includes('/logout')) return route.fulfill({ status: 204, headers });
    const email = route.request().postDataJSON()?.email ?? 'a@example.com';
    const user = { id: userA, email, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: new Date().toISOString() };
    const token = [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: userA, exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated', email })).toString('base64url'), 'mock-signature'].join('.');
    return json(route, { access_token: token, refresh_token: 'mock-refresh', expires_in: 3600, token_type: 'bearer', user });
  });
  await page.route('**/me', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return json(route, { profile: { user_id: userA, display_name: '', preferences: { day_type: 'lazy', energy: 'low', budget: 'free', place: 'anywhere', must_dos: [] }, personalization_enabled: true, learning_reset_at: null, revision: 1, updated_at: new Date().toISOString() }, personalization: { favorite_titles: [], avoided_titles: [], feedback_notes: [], preferred_day_type: null, feedback_count: 0 } });
  });
  await page.route('**/saved-plans**', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.method() === 'GET') return json(route, { plans: [...plans.values()] });
    const body = request.postDataJSON();
    const id = body.id ?? new URL(request.url()).pathname.split('/')[2];
    const record: SavedPlan = { id, schema_version: 1, session: body.session, revision: (plans.get(id)?.revision ?? 0) + 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    plans.set(id, record);
    return json(route, record);
  });
  await page.route('**/social/me', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const owner = ownerOf(route);
    if (request.method() === 'PUT') {
      const body = request.postDataJSON();
      if ([...profiles.values()].some((p) => p.handle === body.handle && p.user_id !== owner)) return json(route, { error: 'That handle is taken. Try another.' }, 409);
      profiles.set(owner, { user_id: owner, handle: body.handle, display_name: body.display_name });
    }
    return json(route, { profile: profiles.get(owner) ?? null });
  });
  await page.route('**/social/profiles/*', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const owner = ownerOf(route);
    const handle = new URL(route.request().url()).pathname.split('/')[3];
    const profile = [...profiles.values()].find((p) => p.handle === handle);
    if (!profile) return json(route, { error: 'No account uses that handle.' }, 404);
    return json(route, { profile, mine: profile.user_id === owner, posts: stored.filter((p) => p.author.user_id === profile.user_id).length,
      followers: followerCount(profile.user_id), following: [...follows].filter((key) => key.startsWith(`${profile.user_id}>`)).length, is_following: follows.has(followKey(owner, profile.user_id)) });
  });
  await page.route('**/social/suggestions', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const owner = ownerOf(route);
    return json(route, { profiles: [...profiles.values()].filter((p) => p.user_id !== owner && !follows.has(followKey(owner, p.user_id))).map((p) => ({ ...p, following: false })) });
  });
  await page.route('**/follows/*', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const owner = ownerOf(route);
    const url = new URL(request.url());
    const target = url.pathname.split('/')[2];
    if (request.method() === 'GET') {
      const direction = url.searchParams.get('direction');
      const ids = [...follows].map((key) => key.split('>')).filter(([a, b]) => (direction === 'followers' ? b === target : a === target)).map(([a, b]) => (direction === 'followers' ? a : b));
      return json(route, { profiles: ids.map((id) => ({ ...profiles.get(id)!, following: follows.has(followKey(owner, id)) })) });
    }
    followRequests.push({ method: request.method(), target });
    if (request.method() === 'PUT') follows.add(followKey(owner, target)); else follows.delete(followKey(owner, target));
    return json(route, { following: request.method() === 'PUT', followers: followerCount(target) });
  });
  await page.route('**/comments/*', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const owner = ownerOf(route);
    const id = new URL(request.url()).pathname.split('/')[2];
    const comment = comments.find((c) => c.id === id);
    if (!comment || !commentView(comment, owner).can_delete) return json(route, { error: 'Comment not found, or it is not yours to delete.' }, 404);
    comments.splice(comments.indexOf(comment), 1);
    return route.fulfill({ status: 204, headers });
  });
  await page.route(/\/posts(\/|\?|$)/, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const owner = ownerOf(route);
    const url = new URL(request.url());
    const [, , id, sub] = url.pathname.split('/');
    if (sub === 'like') {
      const set = likes.get(id) ?? new Set<string>();
      if (request.method() === 'PUT') set.add(owner); else set.delete(owner);
      likes.set(id, set);
      return json(route, { likes: set.size, liked: set.has(owner) });
    }
    if (sub === 'comments') {
      if (request.method() === 'POST') {
        const comment = { id: crypto.randomUUID(), post_id: id, user_id: owner, body: request.postDataJSON().body.trim(), created_at: new Date().toISOString() };
        comments.push(comment);
        return json(route, commentView(comment, owner), 201);
      }
      const thread = comments.filter((c) => c.post_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at));
      return json(route, { comments: thread.map((c) => commentView(c, owner)), next: null });
    }
    if (request.method() === 'DELETE') {
      const index = stored.findIndex((post) => post.id === id && post.author.user_id === owner);
      if (index < 0) return json(route, { error: 'Post not found.' }, 404);
      stored.splice(index, 1);
      return route.fulfill({ status: 204, headers });
    }
    if (request.method() === 'POST') {
      const type = request.headers()['content-type'] ?? '';
      let draft: PostDraft;
      let photo = false;
      let photoType = '';
      if (type.startsWith('multipart/form-data')) {
        const raw = request.postDataBuffer()!.toString('latin1');
        draft = JSON.parse(raw.match(/name="post"\r\n\r\n([\s\S]*?)\r\n--/)![1]);
        const part = raw.match(/name="photo"; filename="[^"]*"\r\nContent-Type: ([^\r]+)\r\n\r\n([\s\S]*?)\r\n--/);
        photo = Boolean(part && part[2].length > 100);
        photoType = part?.[1] ?? '';
      } else draft = request.postDataJSON();
      uploads.push({ draft, photo, photoType });
      const post = { ...draft, id: crypto.randomUUID(), created_at: new Date().toISOString(), author: profiles.get(owner)!, photo: photo ? { url: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 5"><rect width="4" height="5" fill="teal"/></svg>', width: 800, height: 1000 } : null };
      stored.unshift(post);
      return json(route, view(post, owner), 201);
    }
    const handle = url.searchParams.get('handle');
    const following = url.searchParams.get('scope') === 'following';
    const visible = stored.filter((post) => (!handle || post.author.handle === handle) && (!following || post.author.user_id === owner || follows.has(followKey(owner, post.author.user_id))));
    return json(route, { posts: visible.map((post) => view(post, owner)), next: null });
  });
  /** Someone else comments on a post, as if from another browser. */
  const commentAs = (user: string, postId: string, body: string) => comments.push({ id: crypto.randomUUID(), post_id: postId, user_id: user, body, created_at: new Date().toISOString() });
  return { uploads, stored, likes, comments, follows, followRequests, commentAs };
}

async function login(page: Page) {
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Account / sign in' }).click();
  await page.getByLabel('Email', { exact: true }).fill('a@example.com');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await expect(page.getByText('Signed in as a@example.com', { exact: true })).toBeVisible();
}
async function makePlan(page: Page) {
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await page.locator('input[type=time]').nth(0).fill('14:00');
  await page.locator('input[type=time]').nth(1).fill('16:00');
  await page.getByRole('button', { name: 'Make my plan' }).click();
  await expect(page.getByRole('heading', { name: 'Here’s your plan.' })).toBeVisible();
}

test('the feed asks guests to sign in', async ({ page }) => {
  await mockSocial(page);
  await page.goto('/plan');
  await page.getByRole('button', { name: 'Feed', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to see the feed' })).toBeVisible();
});

test('claim a handle, post a block with a template and photo, like, browse a profile and delete', async ({ page }) => {
  const api = await mockSocial(page);
  await login(page);
  await makePlan(page);
  const titles = await page.locator('.activity-card h3').allTextContents();

  await page.getByRole('button', { name: 'Feed', exact: true }).click();
  await page.getByRole('textbox', { name: 'Handle' }).fill('marisol');
  await page.getByRole('button', { name: 'Claim handle' }).click();
  await expect(page.getByText('That handle is taken. Try another.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Handle' }).fill('Sunny.Days');
  await page.getByRole('textbox', { name: /Display name/ }).fill('Sunny');
  await page.getByRole('button', { name: 'Claim handle' }).click();
  await expect(page.getByRole('heading', { name: 'Feed.' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Post by @marisol' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Recent posters' }).getByText('marisol')).toBeVisible();

  // Compose from the running plan: template, fresh caption, photo.
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await page.getByRole('button', { name: 'Post to the feed' }).click();
  const composer = page.getByRole('dialog', { name: 'Share to the feed' });
  await expect(composer.getByRole('button', { name: 'This block', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(composer.locator('.composer-stage b')).toHaveText('Planned');
  await composer.getByRole('button', { name: 'Stamp' }).click();
  const caption = composer.getByRole('textbox', { name: /Caption/ });
  const first = await caption.inputValue();
  expect(first).toContain('#autopilot');
  await composer.getByRole('button', { name: 'New caption' }).click();
  await expect(caption).not.toHaveValue(first);
  const photo = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 400 } });
  await composer.locator('input[type=file]').setInputFiles({ name: 'garden.png', mimeType: 'image/png', buffer: photo });
  await expect(composer.getByRole('img', { name: 'Your photo, ready to post' })).toBeVisible();
  await composer.getByRole('button', { name: 'Share post' }).click();
  await expect(composer).toBeHidden();

  const mine = page.getByRole('article', { name: 'Post by @sunny.days' });
  await expect(mine).toBeVisible();
  const upload = api.uploads[0];
  expect(upload).toMatchObject({ photo: true, photoType: 'image/jpeg', draft: { kind: 'block', stage: 'planned', template: 'stamp' } });
  expect(upload.draft.card).toMatchObject({ mode: 'lazy', start: '14:00', end: '16:00', minutes: 120, total: titles.length, done: 0 });
  expect(upload.draft.card.items.map((item) => item.title)).toEqual(titles.slice(0, 8));

  // Likes: the button, and a double tap on the media.
  const theirs = page.getByRole('article', { name: 'Post by @marisol' });
  await theirs.getByRole('button', { name: 'Like', exact: true }).click();
  await expect(theirs.getByRole('button', { name: 'Unlike' })).toHaveAttribute('aria-pressed', 'true');
  await expect(theirs.getByText('1 like', { exact: true })).toBeVisible();
  await theirs.getByRole('button', { name: 'Unlike' }).click();
  await expect(theirs.getByText('0 likes', { exact: true })).toBeVisible();
  await mine.locator('.ig-media').dblclick();
  await expect(mine.getByRole('button', { name: 'Unlike' })).toBeVisible();

  // Profile grid opens a post.
  await theirs.getByRole('button', { name: /marisol/ }).click();
  await expect(page.getByRole('heading', { name: '@marisol' })).toBeVisible();
  await page.getByRole('list', { name: 'Posts by @marisol' }).getByRole('button').first().click();
  await expect(page.getByRole('dialog', { name: 'Post' }).getByText('Errand blitz done.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Close post' }).click();
  await page.getByRole('button', { name: 'Feed', exact: true }).last().click();

  // Only your own posts can be deleted.
  await expect(theirs.getByRole('button', { name: 'Post options' })).toHaveCount(0);
  await mine.getByRole('button', { name: 'Post options' }).click();
  await mine.getByRole('button', { name: 'Delete post' }).click();
  await expect(mine).toHaveCount(0);
  expect(api.stored.some((post) => post.author.handle === 'sunny.days')).toBe(false);
});

test('a running day can be shared from Your days and the feed fits a phone', async ({ page }) => {
  const api = await mockSocial(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole('button', { name: 'Feed', exact: true }).click();
  await page.getByRole('textbox', { name: 'Handle' }).fill('sunny');
  await page.getByRole('button', { name: 'Claim handle' }).click();
  await makePlan(page);
  await page.getByRole('button', { name: 'Start this block' }).click();
  await page.locator('.activity-row').first().getByRole('button', { name: 'Mark done' }).click();
  const current = await page.locator('.now-card strong').textContent();

  await page.getByRole('button', { name: /Your days/ }).click();
  await page.getByRole('button', { name: 'Post about today' }).click();
  const composer = page.getByRole('dialog', { name: 'Share to the feed' });
  await expect(composer.getByRole('button', { name: 'Today', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(composer.locator('.composer-stage b')).toHaveText('In progress');
  await composer.getByRole('button', { name: 'Share post' }).click();
  await expect(page.getByRole('article', { name: 'Post by @sunny' })).toBeVisible();
  expect(api.uploads[0]).toMatchObject({ photo: false, draft: { kind: 'day', stage: 'progress', template: 'checklist', card: { blocks: 1, done: 1, current } } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

async function claimHandle(page: Page, handle: string) {
  await page.getByRole('button', { name: 'Feed', exact: true }).click();
  await page.getByRole('textbox', { name: 'Handle' }).fill(handle);
  await page.getByRole('button', { name: 'Claim handle' }).click();
  await expect(page.getByRole('heading', { name: 'Feed.' })).toBeVisible();
}

test('follow from a post, filter the Following feed, and browse follower lists', async ({ page }) => {
  const api = await mockSocial(page);
  await login(page);
  await claimHandle(page, 'sunny');
  // Following nobody yet, the feed opens on Everyone.
  await expect(page.getByRole('group', { name: 'Whose posts to show' }).getByRole('button', { name: 'Everyone', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const marisol = page.getByRole('article', { name: 'Post by @marisol' });
  const theo = page.getByRole('article', { name: 'Post by @theo.k' });
  await expect(theo).toBeVisible();

  await marisol.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(marisol.getByRole('button', { name: 'Follow', exact: true })).toHaveCount(0);
  expect(api.followRequests).toEqual([{ method: 'PUT', target: userB }]);

  const scope = page.getByRole('group', { name: 'Whose posts to show' });
  await scope.getByRole('button', { name: 'Following', exact: true }).click();
  await expect(marisol).toBeVisible();
  await expect(theo).toHaveCount(0);

  // Suggestions offer people you don't follow yet.
  const suggested = page.getByRole('list', { name: 'Suggested accounts' });
  await expect(suggested.getByRole('listitem').filter({ hasText: 'marisol' }).getByRole('button', { name: 'Following', exact: true })).toBeVisible();
  const theoSuggestion = suggested.getByRole('listitem').filter({ hasText: 'theo.k' });
  await theoSuggestion.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(theoSuggestion.getByRole('button', { name: 'Following', exact: true })).toBeVisible();
  await expect(theo).toBeVisible();

  // A profile shows counts that open the follower list, and a Following button that unfollows.
  await marisol.getByRole('button', { name: /^marisol/ }).click();
  await expect(page.getByRole('heading', { name: '@marisol' })).toBeVisible();
  await page.getByRole('button', { name: '1 followers' }).click();
  const list = page.getByRole('dialog', { name: 'Followers of @marisol' });
  await expect(list.getByText('sunny', { exact: true })).toBeVisible();
  await expect(list.getByRole('button', { name: /Follow/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close list' }).click();
  await page.getByRole('button', { name: 'Following', exact: true, pressed: true }).click();
  await expect(page.getByRole('button', { name: 'Follow', exact: true, pressed: false })).toBeVisible();
  await expect(page.getByRole('button', { name: '0 followers' })).toBeVisible();
  expect(api.followRequests.at(-1)).toEqual({ method: 'DELETE', target: userB });
});

test('comment inline and in the sheet, and remove comments on your own post', async ({ page }) => {
  const api = await mockSocial(page);
  await login(page);
  await claimHandle(page, 'sunny');
  const marisol = page.getByRole('article', { name: 'Post by @marisol' });
  await expect(marisol.getByRole('button', { name: 'View all 2 comments' })).toBeVisible();
  await expect(marisol.getByText('Worth it though!')).toBeVisible();

  await marisol.getByRole('textbox', { name: "Add a comment to @marisol's post" }).fill('Nice errands!');
  await marisol.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(marisol.getByText('Nice errands!')).toBeVisible();
  await expect(marisol.getByRole('button', { name: 'View all 3 comments' })).toBeVisible();

  // The sheet: caption first, comments oldest first; only your own comment is deletable on someone else's post.
  await marisol.getByRole('button', { name: 'Comments (3)' }).click();
  const sheet = page.getByRole('dialog', { name: 'Comments' });
  const thread = sheet.getByRole('list', { name: 'Comments' }).getByRole('listitem');
  await expect(thread).toHaveCount(3);
  await expect(thread.first()).toContainText('Pharmacy line was wild today.');
  await expect(sheet.getByRole('button', { name: /Delete comment/ })).toHaveCount(1);
  await sheet.getByRole('textbox', { name: 'Write a comment' }).fill('Second thought: same.');
  await sheet.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(thread).toHaveCount(4);
  await sheet.getByRole('button', { name: 'Delete comment by @sunny' }).first().click();
  await expect(thread).toHaveCount(3);
  await expect(sheet.getByText('Nice errands!')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close comments' }).click();
  await expect(marisol.getByRole('button', { name: 'View all 3 comments' })).toBeVisible();

  // On your own post you can remove anyone's comment.
  await makePlan(page);
  await page.getByRole('button', { name: 'Post to the feed' }).click();
  await page.getByRole('dialog', { name: 'Share to the feed' }).getByRole('button', { name: 'Share post' }).click();
  const mine = page.getByRole('article', { name: 'Post by @sunny' });
  await expect(mine).toBeVisible();
  api.commentAs(userC, api.stored[0].id, 'Looks like a fun afternoon.');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(mine.getByText('Looks like a fun afternoon.')).toBeVisible();
  await mine.getByRole('button', { name: 'Comments (1)' }).click();
  await sheet.getByRole('button', { name: 'Delete comment by @theo.k' }).click();
  await expect(sheet.getByText('No comments yet.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Close comments' }).click();
  await expect(mine.getByText('Looks like a fun afternoon.')).toHaveCount(0);
  expect(api.comments.some((c) => c.body === 'Looks like a fun afternoon.')).toBe(false);
});
