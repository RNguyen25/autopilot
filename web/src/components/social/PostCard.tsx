"use client";

import { useState, type FormEvent } from "react";
import { Heart, MessageCircle, MoreHorizontal, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { photoRatio } from "@/lib/photo";
import { STAGE_LABEL, modeOf } from "@/lib/post-templates";
import type { Post, SocialProfile } from "@/lib/social-api";
import { PostSticker, TemplateCard, cardSummary } from "./TemplateCard";

const AVATAR_COLORS = ["var(--fill-hot)", "var(--fill-pop)", "var(--fill-cool)", "var(--field)", "var(--tone-3)", "var(--tone-6)"];

export function Avatar({ profile, size = "md", ring = false }: { profile: Pick<SocialProfile, "handle" | "display_name">; size?: "sm" | "md" | "lg"; ring?: boolean }) {
  const source = profile.display_name.trim() || profile.handle;
  const initials = source.split(/[\s._]+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase() || "?";
  let hash = 0;
  for (const char of profile.handle) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span className={cn("ig-avatar", `is-${size}`, ring && "has-ring")} aria-hidden="true">
      <span style={{ background: AVATAR_COLORS[hash % AVATAR_COLORS.length] }}>{initials}</span>
    </span>
  );
}

const UNITS: [number, string, string][] = [[604800, "w", "week"], [86400, "d", "day"], [3600, "h", "hour"], [60, "m", "minute"]];
export function timeAgo(iso: string, long = false) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return long ? "Just now" : "now";
  if (seconds > 4 * 604800) return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  for (const [size, short, word] of UNITS) {
    if (seconds >= size) {
      const n = Math.floor(seconds / size);
      return long ? `${n} ${word}${n === 1 ? "" : "s"} ago` : `${n}${short}`;
    }
  }
  return "now";
}

/** Instagram's text-style follow control. */
export function FollowButton({ following, onClick, compact = false }: { following: boolean; onClick: () => void; compact?: boolean }) {
  return (
    <button type="button" className={cn("follow-btn", following && "is-following", compact && "is-compact")} aria-pressed={following} onClick={onClick}>
      {following ? "Following" : "Follow"}
    </button>
  );
}

export function PostCard({ post, onLike, onDelete, onOpenProfile, onFollow, onOpenComments, onAddComment }: {
  post: Post;
  onLike: (post: Post, liked: boolean) => void;
  onDelete?: (post: Post) => Promise<void>;
  onOpenProfile?: (handle: string) => void;
  onFollow?: (post: Post, follow: boolean) => void;
  onOpenComments?: (post: Post) => void;
  onAddComment?: (post: Post, body: string) => Promise<void>;
}) {
  const [burst, setBurst] = useState(0);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [commentError, setCommentError] = useState("");
  const mode = modeOf(post.card.mode);
  const long = post.caption.length > 140 || post.caption.split("\n").length > 2;

  function doubleTap() {
    setBurst((n) => n + 1);
    if (!post.liked) onLike(post, true);
  }
  async function share() {
    const text = `@${post.author.handle} on Autopilot: ${post.caption || cardSummary(post)}`;
    try {
      if (navigator.share) await navigator.share({ title: "Autopilot", text });
      else { await navigator.clipboard.writeText(text); setShareNote("Copied"); window.setTimeout(() => setShareNote(""), 1600); }
    } catch { /* The share sheet can be dismissed. */ }
  }
  async function comment(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !onAddComment) return;
    setSending(true); setCommentError("");
    try { await onAddComment(post, body); setDraft(""); }
    catch (cause) { setCommentError(cause instanceof Error ? cause.message : "Your comment was not posted."); }
    finally { setSending(false); }
  }
  async function remove() {
    if (!onDelete) return;
    setBusy(true);
    try { await onDelete(post); } catch { setBusy(false); setMenu(false); }
  }

  return (
    <article className="ig-post" aria-label={`Post by @${post.author.handle}`}>
      <header className="ig-head">
        <button type="button" className="ig-author" onClick={() => onOpenProfile?.(post.author.handle)}>
          <Avatar profile={post.author} />
          <span><b>{post.author.handle}</b><small>{STAGE_LABEL[post.stage]} · {post.kind === "day" ? "Day" : mode.name}</small></span>
        </button>
        {!post.mine && onFollow && !post.following && <span className="ig-follow"><span aria-hidden="true">·</span><FollowButton compact following={false} onClick={() => onFollow(post, true)} /></span>}
        <time dateTime={post.created_at} title={new Date(post.created_at).toLocaleString()}>{timeAgo(post.created_at)}</time>
        {post.mine && onDelete && (
          <div className="ig-menu">
            <button type="button" className="ig-icon" aria-label="Post options" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal aria-hidden="true" /></button>
            {menu && (
              <div className="ig-menu-pop" role="group" aria-label="Post options">
                <button type="button" className="danger" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete post"}</button>
                <button type="button" onClick={() => setMenu(false)}>Cancel</button>
              </div>
            )}
          </div>
        )}
      </header>
      <div className="ig-media" onDoubleClick={doubleTap}>
        {post.photo ? (
          <>
            {/* Signed Supabase Storage URLs; Next image optimization would need the project host configured. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={post.photo.url} alt={`Photo from @${post.author.handle}. ${cardSummary(post)}`} loading="lazy" style={{ aspectRatio: photoRatio(post.photo.width, post.photo.height) }} />
            <PostSticker kind={post.kind} stage={post.stage} card={post.card} />
          </>
        ) : (
          <TemplateCard kind={post.kind} stage={post.stage} template={post.template} card={post.card} />
        )}
        {burst > 0 && <Heart key={burst} className="ig-burst" aria-hidden="true" />}
      </div>
      <div className="ig-actions">
        <button type="button" className={cn("ig-icon", post.liked && "is-liked")} aria-pressed={post.liked} aria-label={post.liked ? "Unlike" : "Like"} onClick={() => onLike(post, !post.liked)}>
          <Heart aria-hidden="true" />
        </button>
        {onOpenComments && <button type="button" className="ig-icon" aria-label={`Comments (${post.comments})`} onClick={() => onOpenComments(post)}><MessageCircle aria-hidden="true" /></button>}
        <button type="button" className="ig-icon" aria-label="Share" onClick={share}><Send aria-hidden="true" /></button>
        {shareNote && <span className="ig-note" role="status">{shareNote}</span>}
      </div>
      <p className="ig-likes">{post.likes.toLocaleString()} {post.likes === 1 ? "like" : "likes"}</p>
      {post.caption && (
        <p className={cn("ig-caption", long && !expanded && "is-clamped")}>
          <b>{post.author.handle}</b> {post.caption}
        </p>
      )}
      {post.caption && long && !expanded && <button type="button" className="ig-more-text" onClick={() => setExpanded(true)}>more</button>}
      {onOpenComments && post.comments > 1 && <button type="button" className="ig-view-comments" onClick={() => onOpenComments(post)}>View all {post.comments} comments</button>}
      {post.latest_comment && (
        <p className="ig-comment-preview"><b>{post.latest_comment.author.handle}</b> {post.latest_comment.body}</p>
      )}
      <time className="ig-when" dateTime={post.created_at}>{timeAgo(post.created_at, true)}</time>
      {onAddComment && (
        <form className="ig-add-comment" onSubmit={comment}>
          <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={1000} placeholder="Add a comment…" aria-label={`Add a comment to @${post.author.handle}'s post`} />
          <button type="submit" disabled={!draft.trim() || sending}>{sending ? "Posting…" : "Post"}</button>
        </form>
      )}
      {commentError && <p className="ig-comment-error" role="alert">{commentError}</p>}
    </article>
  );
}
