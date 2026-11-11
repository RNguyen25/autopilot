"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import type { Social } from "@/hooks/use-social";
import type { Comment, CommentCursor, Post } from "@/lib/social-api";
import { Avatar, timeAgo } from "./PostCard";

/**
 * Instagram's comment sheet: the caption on top, comments oldest first, a box
 * at the bottom. You can delete your own comments, and any comment on your own post.
 */
export function CommentsSheet({ post, social, onClose, onOpenProfile }: { post: Post | null; social: Social; onClose: () => void; onOpenProfile: (handle: string) => void }) {
  return (
    <CenterMorphModal open={post !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <CenterMorphModalContent ariaLabel="Comments" closeButtonLabel="Close comments" className="brut-modal comments-modal" backdropClassName="brut-backdrop">
        {post && <SheetBody key={post.id} post={post} social={social} onOpenProfile={(handle) => { onClose(); onOpenProfile(handle); }} />}
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}

function SheetBody({ post, social, onOpenProfile }: { post: Post; social: Social; onOpenProfile: (handle: string) => void }) {
  const [items, setItems] = useState<Comment[]>([]);
  const [next, setNext] = useState<CommentCursor | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const { comments } = social;

  useEffect(() => {
    let alive = true;
    comments(post.id).then((page) => { if (alive) { setItems(page.comments); setNext(page.next); setStatus("ready"); } })
      .catch((cause) => { if (alive) { setStatus("error"); setError(cause instanceof Error ? cause.message : "Comments could not load."); } });
    return () => { alive = false; };
  }, [post.id, comments]);

  async function more() {
    try { const page = await comments(post.id, next); setItems((current) => [...current, ...page.comments]); setNext(page.next); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "More comments could not load."); }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setSending(true); setError("");
    try {
      const comment = await social.addComment(post.id, body);
      setItems((current) => [...current, comment]); setDraft("");
      requestAnimationFrame(() => list.current?.lastElementChild?.scrollIntoView({ block: "nearest" }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your comment was not posted."); }
    finally { setSending(false); }
  }
  async function remove(comment: Comment) {
    setError("");
    const rest = items.filter((item) => item.id !== comment.id);
    try { await social.removeComment(post.id, comment, rest[rest.length - 1] ?? null); setItems(rest); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "That comment was not deleted."); }
  }

  return (
    <div className="comments">
      <div className="modal-head"><div><small>Comments</small><h2>{post.comments === 1 ? "1 comment" : `${post.comments} comments`}</h2></div></div>
      {post.caption && (
        <div className="comment is-caption">
          <button type="button" className="comment-avatar" aria-label={`@${post.author.handle}`} onClick={() => onOpenProfile(post.author.handle)}><Avatar profile={post.author} size="sm" /></button>
          <p><b>{post.author.handle}</b> {post.caption}</p>
        </div>
      )}
      {status === "loading" && <p className="feed-status" role="status">Loading comments…</p>}
      {status === "ready" && items.length === 0 && <p className="comments-empty">No comments yet. Start the conversation.</p>}
      <ol ref={list} className="comment-list" aria-label="Comments">
        {items.map((comment) => (
          <li key={comment.id} className="comment">
            <button type="button" className="comment-avatar" aria-label={`@${comment.author.handle}`} onClick={() => onOpenProfile(comment.author.handle)}><Avatar profile={comment.author} size="sm" /></button>
            <div>
              <p><b>{comment.author.handle}</b> {comment.body}</p>
              <span className="comment-meta">
                <time dateTime={comment.created_at}>{timeAgo(comment.created_at)}</time>
                {comment.can_delete && <button type="button" onClick={() => void remove(comment)} aria-label={`Delete comment by @${comment.author.handle}`}><Trash2 aria-hidden="true" /> Delete</button>}
              </span>
            </div>
          </li>
        ))}
      </ol>
      {next && <button type="button" className="chip-btn comments-more" onClick={() => void more()}>Load more comments</button>}
      {error && <p className="error" role="alert">{error}</p>}
      <form className="ig-add-comment comments-form" onSubmit={send}>
        <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={1000} placeholder="Add a comment…" aria-label="Write a comment" />
        <button type="submit" disabled={!draft.trim() || sending}>{sending ? "Posting…" : "Post"}</button>
      </form>
    </div>
  );
}
