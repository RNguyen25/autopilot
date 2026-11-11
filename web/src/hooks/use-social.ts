'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addComment as apiAddComment, createPost, deleteComment as apiDeleteComment, deletePost, getProfileSummary, getSocialProfile, getSuggestions,
  listComments, listFollows, listPosts, saveSocialProfile, setFollow, setLike,
  type Comment, type CommentCursor, type FeedCursor, type FeedScope, type FollowProfile, type Post, type PostDraft, type ProfileSummary, type SocialProfile,
} from '../lib/social-api';
import type { Account } from './use-account';

export type FeedStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Community feed state for the signed-in account. The planner remounts per
 * account, so nothing here can leak between accounts on a shared device.
 */
export function useSocial(account: Account) {
  const owner = account.auth?.user.id ?? null;
  const token = useRef(account.auth?.access_token);
  // Declared first, so the loaders below always read the latest (refreshed) token.
  useEffect(() => { token.current = account.auth?.access_token; }, [account.auth?.access_token]);
  const abort = useRef<AbortController | null>(null);
  const [profile, setProfile] = useState<SocialProfile | null | undefined>(undefined);
  const [profileError, setProfileError] = useState('');
  const [mine, setMine] = useState<ProfileSummary | null>(null);
  const [scope, setScopeState] = useState<FeedScope | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [next, setNext] = useState<FeedCursor | null>(null);
  const [status, setStatus] = useState<FeedStatus>('idle');
  const [error, setError] = useState('');
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0);
  const [suggestions, setSuggestions] = useState<FollowProfile[]>([]);

  const signal = () => (abort.current ??= new AbortController()).signal;
  useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    return () => controller.abort();
  }, []);

  const loadProfile = useCallback(async () => {
    if (!token.current) return;
    try {
      const value = await getSocialProfile(token.current, signal());
      let summary: ProfileSummary | null = null;
      if (value.profile) summary = await getProfileSummary(token.current, signal(), value.profile.handle);
      setProfile(value.profile); setMine(summary); setProfileError('');
      // Like Instagram, open on the people you follow, once you follow anyone.
      setScopeState((current) => current ?? (summary && summary.following > 0 ? 'following' : 'everyone'));
    } catch (cause) {
      if (signal().aborted) return;
      setProfileError(cause instanceof Error ? cause.message : 'Your community profile could not load.');
    }
  }, []);
  useEffect(() => { if (owner) void loadProfile(); }, [owner, loadProfile]);

  const load = useCallback(async (more: boolean) => {
    if (!token.current || !scope) return;
    setStatus('loading'); setError('');
    try {
      const page = await listPosts(token.current, signal(), { cursor: more ? next : null, scope });
      setPosts((current) => {
        if (!more) return page.posts;
        const seen = new Set(current.map((post) => post.id));
        return [...current, ...page.posts.filter((post) => !seen.has(post.id))];
      });
      setNext(page.next); setStatus('ready'); setLoadedOnce(true); setLoadedAt(Date.now());
    } catch (cause) {
      if (signal().aborted) return;
      setStatus('error'); setError(cause instanceof Error ? cause.message : 'The feed could not load.');
    }
  }, [next, scope]);

  const setScope = useCallback((value: FeedScope) => {
    setScopeState(value); setPosts([]); setNext(null); setLoadedOnce(false);
  }, []);

  const loadSuggestions = useCallback(async () => {
    if (!token.current) return;
    try { setSuggestions((await getSuggestions(token.current, signal())).profiles); } catch { /* suggestions are optional */ }
  }, []);

  const saveHandle = useCallback(async (handle: string, displayName: string) => {
    const value = await saveSocialProfile(token.current!, signal(), handle, displayName);
    setProfile(value.profile); setProfileError('');
    setMine((current) => (current ? { ...current, profile: value.profile } : { profile: value.profile, followers: 0, following: 0, posts: 0, is_following: false, mine: true }));
    setScopeState((current) => current ?? 'everyone');
    // Your earlier posts show the new handle right away.
    setPosts((current) => current.map((post) => (post.mine ? { ...post, author: value.profile } : post)));
    return value.profile;
  }, []);

  const publish = useCallback(async (draft: PostDraft, photo?: Blob | null) => {
    const post = await createPost(token.current!, signal(), draft, photo);
    setPosts((current) => [post, ...current.filter((item) => item.id !== post.id)]);
    setMine((current) => current && { ...current, posts: current.posts + 1 });
    return post;
  }, []);

  const like = useCallback(async (post: Post, liked: boolean) => {
    const apply = (likes: number, value: boolean) => setPosts((current) => current.map((item) => (item.id === post.id ? { ...item, likes, liked: value } : item)));
    apply(Math.max(0, post.likes + (liked === post.liked ? 0 : liked ? 1 : -1)), liked);
    try {
      const result = await setLike(token.current!, signal(), post.id, liked);
      apply(result.likes, result.liked);
      return result;
    } catch (cause) {
      apply(post.likes, post.liked);
      setError(cause instanceof Error ? cause.message : 'That like did not save.');
      return null;
    }
  }, []);

  const remove = useCallback(async (post: Post) => {
    await deletePost(token.current!, signal(), post.id);
    setPosts((current) => current.filter((item) => item.id !== post.id));
    setMine((current) => current && { ...current, posts: Math.max(0, current.posts - 1) });
  }, []);

  /** Follow or unfollow, updating every post by that author and your own following count. */
  const follow = useCallback(async (userId: string, value: boolean) => {
    const apply = (following: boolean) => {
      setPosts((current) => current.map((post) => (post.author.user_id === userId ? { ...post, following } : post)));
      setSuggestions((current) => current.map((item) => (item.user_id === userId ? { ...item, following } : item)));
      setMine((current) => current && { ...current, following: Math.max(0, current.following + (following ? 1 : -1)) });
    };
    apply(value);
    try { return await setFollow(token.current!, signal(), userId, value); }
    catch (cause) {
      apply(!value);
      setError(cause instanceof Error ? cause.message : 'That follow did not save.');
      return null;
    }
  }, []);

  const comments = useCallback((postId: string, cursor?: CommentCursor | null) => listComments(token.current!, signal(), postId, cursor), []);
  const addComment = useCallback(async (postId: string, body: string) => {
    const comment = await apiAddComment(token.current!, signal(), postId, body);
    setPosts((current) => current.map((post) => (post.id === postId ? { ...post, comments: post.comments + 1, latest_comment: comment } : post)));
    return comment;
  }, []);
  /** `latestAfter` is the newest comment left once this one is gone, when the caller knows it. */
  const removeComment = useCallback(async (postId: string, comment: Comment, latestAfter: Comment | null) => {
    await apiDeleteComment(token.current!, signal(), comment.id);
    setPosts((current) => current.map((post) => (post.id === postId ? {
      ...post, comments: Math.max(0, post.comments - 1), latest_comment: post.latest_comment?.id === comment.id ? latestAfter : post.latest_comment,
    } : post)));
  }, []);

  const refresh = useCallback(() => load(false), [load]);
  const loadMore = useCallback(() => load(true), [load]);
  const profilePosts = useCallback((handle: string, cursor?: FeedCursor | null) => listPosts(token.current!, signal(), { handle, cursor, limit: 18 }), []);
  const profileSummary = useCallback((handle: string) => getProfileSummary(token.current!, signal(), handle), []);
  const followList = useCallback((userId: string, direction: 'followers' | 'following') => listFollows(token.current!, signal(), userId, direction), []);

  return {
    signedIn: Boolean(owner), configured: account.configured, mock: account.mock, profile, profileError, loadProfile, mine,
    scope, setScope, posts, next, status, error, loadedOnce, loadedAt, refresh, loadMore,
    saveHandle, publish, like, remove, follow, suggestions, loadSuggestions,
    comments, addComment, removeComment, profilePosts, profileSummary, followList,
  };
}
export type Social = ReturnType<typeof useSocial>;
