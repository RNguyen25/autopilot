import { API, AccountError } from './account-api';
import { MOCK_DATA_MODE, mockRequest } from './dev-mock/mock-mode';
import type { DayMode } from './local-planner';

export type PostKind = 'block' | 'day';
export type PostStage = 'planned' | 'progress' | 'complete';
export type PostTemplate = 'ticket' | 'poster' | 'checklist' | 'stamp';
export type CardItem = { title: string; status: 'pending' | 'done' | 'skipped' };
/** The plan snapshot an automatic template renders. Mirrors the API and database checks. */
export type PostCard = {
  mode: DayMode; date: string; minutes: number; total: number; done: number; items: CardItem[];
  start?: string; end?: string; blocks?: number; current?: string; fit?: number;
};
export type SocialProfile = { user_id: string; handle: string; display_name: string };
export type Comment = { id: string; post_id: string; body: string; created_at: string; author: SocialProfile; mine: boolean; can_delete: boolean };
export type Post = {
  id: string; kind: PostKind; stage: PostStage; template: PostTemplate; caption: string; card: PostCard;
  photo: { url: string; width: number; height: number } | null;
  created_at: string; author: SocialProfile; likes: number; liked: boolean; mine: boolean;
  /** Whether you follow this post's author. */
  following: boolean; comments: number; latest_comment: Comment | null;
};
export type FollowProfile = SocialProfile & { following: boolean };
export type ProfileSummary = { profile: SocialProfile; followers: number; following: number; posts: number; is_following: boolean; mine: boolean };
export type CommentCursor = { after: string; after_id: string };
export type CommentPage = { comments: Comment[]; next: CommentCursor | null };
export type FeedScope = 'everyone' | 'following';
export type FeedCursor = { before: string; before_id: string };
export type FeedPage = { posts: Post[]; next: FeedCursor | null };
export type PostDraft = { kind: PostKind; stage: PostStage; template: PostTemplate; caption: string; card: PostCard };

/** Like accountRequest, but social conflicts (a taken handle, a missing one) keep the server's own message. */
async function socialRequest<T>(path: string, token: string, signal: AbortSignal, init: { method?: string; json?: unknown; form?: FormData } = {}): Promise<T> {
  // Dev builds without Supabase answer from the in-browser mock instead.
  if (MOCK_DATA_MODE) return mockRequest<T>(path, token, init, signal);
  const timeout = AbortSignal.timeout(init.form ? 45000 : 20000);
  let response: Response;
  try {
    response = await fetch(API + path, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
      signal: AbortSignal.any([signal, timeout]),
      cache: 'no-store',
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new AccountError('The community feed could not be reached. Check your connection and try again.', 0);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new AccountError(typeof data.error === 'string' ? data.error : 'The community feed is unavailable right now. Try again.', response.status);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const getSocialProfile = (token: string, signal: AbortSignal) => socialRequest<{ profile: SocialProfile | null }>('/social/me', token, signal);
export const saveSocialProfile = (token: string, signal: AbortSignal, handle: string, displayName: string) =>
  socialRequest<{ profile: SocialProfile }>('/social/me', token, signal, { method: 'PUT', json: { handle, display_name: displayName } });

export function listPosts(token: string, signal: AbortSignal, options: { cursor?: FeedCursor | null; handle?: string; limit?: number; scope?: FeedScope } = {}) {
  const query = new URLSearchParams();
  if (options.scope === 'following') query.set('scope', 'following');
  if (options.limit) query.set('limit', String(options.limit));
  if (options.cursor) { query.set('before', options.cursor.before); query.set('before_id', options.cursor.before_id); }
  if (options.handle) query.set('handle', options.handle);
  const suffix = query.size ? `?${query}` : '';
  return socialRequest<FeedPage>(`/posts${suffix}`, token, signal);
}

export function createPost(token: string, signal: AbortSignal, draft: PostDraft, photo?: Blob | null) {
  if (!photo) return socialRequest<Post>('/posts', token, signal, { method: 'POST', json: draft });
  const form = new FormData();
  form.append('post', JSON.stringify(draft));
  form.append('photo', photo, 'photo.jpg');
  return socialRequest<Post>('/posts', token, signal, { method: 'POST', form });
}

export const deletePost = (token: string, signal: AbortSignal, id: string) => socialRequest<void>(`/posts/${id}`, token, signal, { method: 'DELETE' });
export const setLike = (token: string, signal: AbortSignal, id: string, liked: boolean) =>
  socialRequest<{ likes: number; liked: boolean }>(`/posts/${id}/like`, token, signal, { method: liked ? 'PUT' : 'DELETE' });

export function listComments(token: string, signal: AbortSignal, postId: string, cursor?: CommentCursor | null) {
  const query = cursor ? `?${new URLSearchParams(cursor)}` : '';
  return socialRequest<CommentPage>(`/posts/${postId}/comments${query}`, token, signal);
}
export const addComment = (token: string, signal: AbortSignal, postId: string, body: string) =>
  socialRequest<Comment>(`/posts/${postId}/comments`, token, signal, { method: 'POST', json: { body } });
export const deleteComment = (token: string, signal: AbortSignal, id: string) => socialRequest<void>(`/comments/${id}`, token, signal, { method: 'DELETE' });
export const setFollow = (token: string, signal: AbortSignal, userId: string, follow: boolean) =>
  socialRequest<{ following: boolean; followers: number }>(`/follows/${userId}`, token, signal, { method: follow ? 'PUT' : 'DELETE' });
export const listFollows = (token: string, signal: AbortSignal, userId: string, direction: 'followers' | 'following') =>
  socialRequest<{ profiles: FollowProfile[] }>(`/follows/${userId}?direction=${direction}`, token, signal);
export const getProfileSummary = (token: string, signal: AbortSignal, handle: string) => socialRequest<ProfileSummary>(`/social/profiles/${handle}`, token, signal);
export const getSuggestions = (token: string, signal: AbortSignal) => socialRequest<{ profiles: FollowProfile[] }>('/social/suggestions', token, signal);

export const HANDLE_PATTERN = /^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$/;
export const validHandle = (handle: string) => HANDLE_PATTERN.test(handle) && !handle.includes('..');
