"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Grid3x3, Heart, ImageIcon, MessageCircle, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import type { Social } from "@/hooks/use-social";
import { cn } from "@/lib/utils";
import { photoRatio } from "@/lib/photo";
import { STAGE_LABEL } from "@/lib/post-templates";
import type { FeedCursor, Post, ProfileSummary, SocialProfile } from "@/lib/social-api";
import { CommentsSheet } from "./CommentsSheet";
import { FollowList, type FollowListTarget } from "./FollowList";
import { HandleForm } from "./HandleForm";
import { Avatar, FollowButton, PostCard } from "./PostCard";
import { TemplateCard } from "./TemplateCard";

const DAY = 86_400_000;

/** The community feed tab, laid out like Instagram: stories row, one-column feed, profile rail. */
export function Feed({ social, onCompose }: { social: Social; onCompose: () => void }) {
  const [profileHandle, setProfileHandle] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [followList, setFollowList] = useState<FollowListTarget | null>(null);
  const { refresh, loadedOnce, signedIn, scope, loadSuggestions } = social;

  useEffect(() => { if (signedIn && scope && !loadedOnce) void refresh(); }, [signedIn, scope, loadedOnce, refresh]);
  useEffect(() => { if (signedIn && social.profile) void loadSuggestions(); }, [signedIn, social.profile, loadSuggestions]);

  if (!social.configured) return <FeedGate title="Accounts are off here" body="The community feed needs accounts, which aren’t set up in this deployment. Planning still works on this device." />;
  if (!signedIn) return <FeedGate title="Sign in to see the feed" body={social.mock ? "Supabase isn’t set up yet, so pick a mock account from Dev login at the top of the page." : "Share your blocks and days with other Autopilot accounts, and cheer theirs on. Use Account / sign in at the top of the page."} />;
  if (social.profile === undefined) {
    return <section className="feed-view"><div className="loading-state" role="status"><span>✳</span><p>{social.profileError || "Opening the feed…"}</p>{social.profileError && <Button className="brut-btn" onClick={() => void social.loadProfile()}>Try again</Button>}</div></section>;
  }
  if (social.profile === null || editing) {
    return <section className="feed-view animate-in"><div className="feed-setup"><HandleForm social={social} title={social.profile ? "Edit your profile" : "Pick your handle"} onSaved={() => setEditing(false)} />{editing && <button type="button" className="share-button" onClick={() => setEditing(false)}>Cancel</button>}</div></section>;
  }

  const overlays = (
    <>
      <CommentsSheet post={social.posts.find((post) => post.id === commentsFor) ?? null} social={social} onClose={() => setCommentsFor(null)} onOpenProfile={setProfileHandle} />
      <FollowList target={followList} social={social} onClose={() => setFollowList(null)} onOpenProfile={setProfileHandle} />
    </>
  );
  if (profileHandle) {
    return <>
      <ProfileGrid key={profileHandle} social={social} handle={profileHandle} onBack={() => setProfileHandle(null)} onOpenProfile={setProfileHandle} onOpenList={setFollowList} />
      <FollowList target={followList} social={social} onClose={() => setFollowList(null)} onOpenProfile={setProfileHandle} />
    </>;
  }

  // Stories: other people who posted in the last day, most recent first.
  const recent: SocialProfile[] = [];
  for (const post of social.posts) {
    if (social.loadedAt - new Date(post.created_at).getTime() > DAY) break;
    if (!post.mine && !recent.some((item) => item.user_id === post.author.user_id)) recent.push(post.author);
  }
  const me = social.profile;
  // Someone new appears in your Following feed as soon as you follow them.
  async function followSuggested(userId: string, value: boolean) {
    const result = await social.follow(userId, value);
    if (result && value && social.scope === "following") void social.refresh();
  }
  const postActions = {
    onLike: (item: Post, liked: boolean) => void social.like(item, liked),
    onDelete: social.remove,
    onOpenProfile: setProfileHandle,
    onFollow: (item: Post, value: boolean) => void social.follow(item.author.user_id, value),
    onOpenComments: (item: Post) => setCommentsFor(item.id),
    onAddComment: async (item: Post, body: string) => { await social.addComment(item.id, body); },
  };

  return (
    <section className="feed-view animate-in">
      <div className="feed-layout">
        <div className="feed-main">
          <p className="eyebrow">THE COMMUNITY</p>
          <div className="feed-title"><h1>Feed<span>.</span></h1><button type="button" className="chip-btn" disabled={social.status === "loading"} onClick={() => void social.refresh()}><RefreshCw aria-hidden="true" className={cn(social.status === "loading" && "animate-spin")} /> Refresh</button></div>
          <div className="segmented feed-scope" role="group" aria-label="Whose posts to show">
            <button type="button" className={social.scope === "following" ? "selected" : ""} aria-pressed={social.scope === "following"} onClick={() => social.setScope("following")}>Following</button>
            <button type="button" className={social.scope === "everyone" ? "selected" : ""} aria-pressed={social.scope === "everyone"} onClick={() => social.setScope("everyone")}>Everyone</button>
          </div>
          <ul className="stories" aria-label="Recent posters">
            <li>
              <button type="button" className="story" onClick={onCompose}>
                <span className="story-own"><Avatar profile={me} size="lg" /><i aria-hidden="true"><Plus /></i></span>
                <span>Your post</span>
              </button>
            </li>
            {recent.map((author) => (
              <li key={author.user_id}>
                <button type="button" className="story" onClick={() => setProfileHandle(author.handle)}>
                  <Avatar profile={author} size="lg" ring />
                  <span>{author.handle}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="feed-prompt" onClick={onCompose}>
            <Avatar profile={me} size="sm" />
            <span>Share a block or your day…</span>
            <ImageIcon aria-hidden="true" />
          </button>
          {social.error && <p className="error" role="alert">{social.error}</p>}
          {social.posts.length === 0 && social.status === "ready" ? (
            social.scope === "following" ? (
              <div className="empty-state"><span>✳</span><h2>Nothing from people you follow yet.</h2><p>Follow a few accounts from Everyone, or share something yourself.</p><Button size="lg" className="brut-btn" onClick={() => social.setScope("everyone")}>See everyone</Button></div>
            ) : (
              <div className="empty-state"><span>✳</span><h2>The feed is quiet.</h2><p>Be the first to share a plan, a check-in or a finished day.</p><Button size="lg" className="brut-btn" onClick={onCompose}>Make the first post</Button></div>
            )
          ) : (
            <div className="ig-list">
              {social.posts.map((post) => <PostCard key={post.id} post={post} {...postActions} />)}
            </div>
          )}
          {social.status === "loading" && <p className="feed-status" role="status">Loading posts…</p>}
          {social.next && social.status !== "loading" && <Button variant="secondary" size="lg" className="brut-btn full" onClick={() => void social.loadMore()}>Load more posts</Button>}
          {!social.next && social.posts.length > 0 && social.status === "ready" && <p className="feed-status">You’re all caught up.</p>}
        </div>
        <aside className="feed-rail" aria-label="Your profile">
          <div className="rail-card">
            <button type="button" className="ig-author" onClick={() => setProfileHandle(me.handle)}>
              <Avatar profile={me} size="lg" />
              <span><b>{me.handle}</b><small>{me.display_name || "Your profile"}</small></span>
            </button>
            {social.mine && (
              <dl className="profile-stats rail-stats">
                <div><dt>posts</dt><dd>{social.mine.posts}</dd></div>
                <div><dt>followers</dt><dd><button type="button" onClick={() => setFollowList({ userId: me.user_id, handle: me.handle, direction: "followers" })}>{social.mine.followers}</button></dd></div>
                <div><dt>following</dt><dd><button type="button" onClick={() => setFollowList({ userId: me.user_id, handle: me.handle, direction: "following" })}>{social.mine.following}</button></dd></div>
              </dl>
            )}
            <div className="rail-actions">
              <button type="button" className="chip-btn" onClick={() => setProfileHandle(me.handle)}><Grid3x3 aria-hidden="true" /> Your posts</button>
              <button type="button" className="chip-btn" onClick={() => setEditing(true)}>Edit profile</button>
            </div>
          </div>
          {social.suggestions.length > 0 && (
            <div className="rail-card suggestions">
              <b className="rail-title">Suggested for you</b>
              <ul aria-label="Suggested accounts">
                {social.suggestions.map((person) => (
                  <li key={person.user_id}>
                    <button type="button" className="ig-author" onClick={() => setProfileHandle(person.handle)}>
                      <Avatar profile={person} size="sm" />
                      <span><b>{person.handle}</b><small>{person.display_name || "Recently posted"}</small></span>
                    </button>
                    <FollowButton compact following={person.following} onClick={() => void followSuggested(person.user_id, !person.following)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="rail-tips">
            <b>How sharing works</b>
            <p>Post when you plan a block, while it’s running, or when it’s done. Autopilot builds the card and a caption for you; add a photo if you like.</p>
            <p>Every signed-in account can see posts and comments. Following only changes what your Following feed shows. Your saved plans, preferences and check-in answers stay private.</p>
          </div>
        </aside>
      </div>
      {overlays}
    </section>
  );
}

function FeedGate({ title, body }: { title: string; body: string }) {
  return (
    <section className="feed-view animate-in">
      <div className="empty-state feed-gate"><span><Heart aria-hidden="true" /></span><h2>{title}</h2><p>{body}</p></div>
    </section>
  );
}

/** Instagram's profile page: header with counts and Follow, then a three-column grid that opens each post. */
function ProfileGrid({ social, handle, onBack, onOpenProfile, onOpenList }: { social: Social; handle: string; onBack: () => void; onOpenProfile: (handle: string) => void; onOpenList: (target: FollowListTarget) => void }) {
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [next, setNext] = useState<FeedCursor | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const { profilePosts, profileSummary } = social;

  useEffect(() => {
    let alive = true;
    Promise.all([profileSummary(handle), profilePosts(handle)])
      .then(([value, page]) => { if (alive) { setSummary(value); setPosts(page.posts); setNext(page.next); setStatus("ready"); } })
      .catch((cause) => { if (alive) { setStatus("error"); setError(cause instanceof Error ? cause.message : "That profile could not load."); } });
    return () => { alive = false; };
  }, [handle, profilePosts, profileSummary]);

  async function more() {
    try { const page = await profilePosts(handle, next); setPosts((current) => [...current, ...page.posts]); setNext(page.next); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "More posts could not load."); }
  }
  async function toggleFollow() {
    if (!summary) return;
    const value = !summary.is_following;
    setSummary({ ...summary, is_following: value, followers: summary.followers + (value ? 1 : -1) });
    const result = await social.follow(summary.profile.user_id, value);
    setSummary((current) => current && (result ? { ...current, is_following: result.following, followers: result.followers } : { ...current, is_following: !value, followers: summary.followers }));
  }
  // Likes, comments and deletes made here mirror the main feed.
  const sync = (post: Post, change: Partial<Post> | null) => setPosts((current) => change ? current.map((item) => (item.id === post.id ? { ...item, ...change } : item)) : current.filter((item) => item.id !== post.id));
  const author = summary?.profile ?? { user_id: "", handle, display_name: "" };
  const active = posts.find((post) => post.id === open) ?? null;
  const commenting = posts.find((post) => post.id === commentsFor) ?? null;
  const commentSocial: Social = {
    ...social,
    addComment: async (postId, body) => { const c = await social.addComment(postId, body); setPosts((current) => current.map((p) => (p.id === postId ? { ...p, comments: p.comments + 1, latest_comment: c } : p))); return c; },
    removeComment: async (postId, comment, latestAfter) => {
      await social.removeComment(postId, comment, latestAfter);
      setPosts((current) => current.map((p) => (p.id === postId ? { ...p, comments: Math.max(0, p.comments - 1), latest_comment: p.latest_comment?.id === comment.id ? latestAfter : p.latest_comment } : p)));
    },
  };

  return (
    <section className="feed-view animate-in">
      <button type="button" className="back-link" onClick={onBack}><ArrowLeft className="inline size-3.5" aria-hidden="true" /> Feed</button>
      <header className="profile-head">
        <Avatar profile={author} size="lg" ring />
        <div className="profile-info">
          <div className="profile-name-row">
            <h1>@{handle}</h1>
            {summary && !summary.mine && <FollowButton following={summary.is_following} onClick={() => void toggleFollow()} />}
          </div>
          {author.display_name && <p className="profile-name">{author.display_name}</p>}
          {summary && (
            <dl className="profile-stats">
              <div><dt>posts</dt><dd>{summary.posts}</dd></div>
              <div><dt>followers</dt><dd><button type="button" aria-label={`${summary.followers} followers`} onClick={() => onOpenList({ userId: summary.profile.user_id, handle, direction: "followers" })}>{summary.followers}</button></dd></div>
              <div><dt>following</dt><dd><button type="button" aria-label={`${summary.following} following`} onClick={() => onOpenList({ userId: summary.profile.user_id, handle, direction: "following" })}>{summary.following}</button></dd></div>
            </dl>
          )}
        </div>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {status === "loading" ? <p className="feed-status" role="status">Loading posts…</p> : posts.length === 0 ? (
        <div className="empty-state"><span>✳</span><h2>No posts yet.</h2></div>
      ) : (
        <ul className="ig-grid" aria-label={`Posts by @${handle}`}>
          {posts.map((post) => (
            <li key={post.id}>
              <button type="button" className="ig-tile" aria-label={`${STAGE_LABEL[post.stage]} post from ${new Date(post.created_at).toLocaleDateString()}`} onClick={() => setOpen(post.id)}>
                {post.photo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={post.photo.url} alt="" loading="lazy" style={{ aspectRatio: photoRatio(post.photo.width, post.photo.height) }} />
                  : <TemplateCard kind={post.kind} stage={post.stage} template={post.template} card={post.card} />}
                <span className="ig-tile-likes" aria-hidden="true"><Heart /> {post.likes} <MessageCircle /> {post.comments}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {next && <Button variant="secondary" size="lg" className="brut-btn full" onClick={() => void more()}>Load more</Button>}
      <CenterMorphModal open={active !== null} onOpenChange={(value) => { if (!value) setOpen(null); }}>
        <CenterMorphModalContent ariaLabel="Post" closeButtonLabel="Close post" className="brut-modal post-modal" backdropClassName="brut-backdrop">
          {active && (
            <PostCard
              post={active}
              onLike={async (post, liked) => { sync(post, { liked, likes: post.likes + (liked ? 1 : -1) }); const result = await social.like(post, liked); if (result) sync(post, result); }}
              onDelete={async (post) => { await social.remove(post); sync(post, null); setOpen(null); }}
              onOpenProfile={(nextHandle) => { setOpen(null); onOpenProfile(nextHandle); }}
              onOpenComments={(post) => { setOpen(null); setCommentsFor(post.id); }}
              onAddComment={async (post, body) => { await commentSocial.addComment(post.id, body); }}
            />
          )}
        </CenterMorphModalContent>
      </CenterMorphModal>
      <CommentsSheet post={commenting} social={commentSocial} onClose={() => setCommentsFor(null)} onOpenProfile={onOpenProfile} />
    </section>
  );
}
