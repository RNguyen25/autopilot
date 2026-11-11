"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ImagePlus, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { StatefulButton } from "@/components/motion/button/stateful";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import type { Social } from "@/hooks/use-social";
import { cn } from "@/lib/utils";
import { photoRatio, preparePhoto, type PreparedPhoto } from "@/lib/photo";
import { STAGE_LABEL, TEMPLATES, blockCard, captionFor, dayCard } from "@/lib/post-templates";
import type { Session } from "@/lib/product-types";
import type { Post, PostKind, PostTemplate } from "@/lib/social-api";
import { HandleForm } from "./HandleForm";
import { PostSticker, TemplateCard } from "./TemplateCard";

const DEFAULT_TEMPLATE: Record<string, PostTemplate> = { planned: "ticket", progress: "checklist", complete: "stamp" };

/**
 * Share a block or a whole day. The card and caption are generated from the
 * plan; the person picks a template, may add a photo, and can rewrite anything.
 */
export function Composer({ open, onOpenChange, social, session, daySessions, initialKind = "block", onPosted }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  social: Social;
  session: Session | null;
  daySessions: Session[];
  initialKind?: PostKind;
  onPosted?: (post: Post) => void;
}) {
  return (
    <CenterMorphModal open={open} onOpenChange={onOpenChange}>
      <CenterMorphModalContent ariaLabel="Share to the feed" closeButtonLabel="Close composer" className="brut-modal composer-modal" backdropClassName="brut-backdrop">
        {open && <ComposerBody key={`${initialKind}-${session?.id ?? "none"}`} social={social} session={session} daySessions={daySessions} initialKind={initialKind} onPosted={(post) => { onPosted?.(post); onOpenChange(false); }} />}
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}

function ComposerBody({ social, session, daySessions, initialKind, onPosted }: { social: Social; session: Session | null; daySessions: Session[]; initialKind: PostKind; onPosted: (post: Post) => void }) {
  const [kind, setKind] = useState<PostKind>(session ? initialKind : "day");
  const built = useMemo(() => (kind === "block" ? (session ? blockCard(session) : null) : dayCard(daySessions)), [kind, session, daySessions]);
  const [template, setTemplate] = useState<PostTemplate>(built ? DEFAULT_TEMPLATE[built.stage] : "ticket");
  const [seed, setSeed] = useState(0);
  const [edited, setEdited] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const fileInput = useRef<HTMLInputElement>(null);
  const caption = edited ?? (built ? captionFor(kind, built.stage, built.card, seed) : "");

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  if (social.profile === undefined) return <div className="composer-wait" role="status">{social.profileError || "Getting your community profile…"}{social.profileError && <Button className="brut-btn mt-4" onClick={() => void social.loadProfile()}>Try again</Button>}</div>;
  if (social.profile === null) return <div className="composer-handle"><HandleForm social={social} title="Pick a handle to start posting" /></div>;

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true); setError("");
    try { setPhoto(await preparePhoto(file)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "That photo could not be used."); }
    finally { setPhotoBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }
  async function post() {
    if (!built) return;
    setState("loading"); setError("");
    try {
      const created = await social.publish({ kind, stage: built.stage, template, caption: caption.trim(), card: built.card }, photo?.blob);
      onPosted(created);
    } catch (cause) {
      setState("error");
      setError(cause instanceof Error ? cause.message : "Your post was not shared. Try again.");
      window.setTimeout(() => setState("idle"), 1400);
    }
  }

  return (
    <div className="composer">
      <div className="composer-preview">
        {built ? (
          <div className="ig-media composer-media">
            {photo ? (
              <>
                {/* A local object URL for the prepared photo; next/image cannot optimise blob URLs. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt="Your photo, ready to post" style={{ aspectRatio: photoRatio(photo.width, photo.height) }} />
                <PostSticker kind={kind} stage={built.stage} card={built.card} />
              </>
            ) : <TemplateCard kind={kind} stage={built.stage} template={template} card={built.card} />}
          </div>
        ) : <p className="composer-empty">Make a plan first. Posts are built from your blocks.</p>}
      </div>
      <div className="composer-side">
        <div className="modal-head"><div><small>Share to the feed</small><h2>New post</h2></div></div>
        <div className="composer-row" role="group" aria-label="What to post about">
          <span className="field-title">About</span>
          <div className="segmented">
            <button type="button" className={kind === "block" ? "selected" : ""} aria-pressed={kind === "block"} disabled={!session} onClick={() => { setKind("block"); setEdited(null); }}>This block</button>
            <button type="button" className={kind === "day" ? "selected" : ""} aria-pressed={kind === "day"} disabled={!daySessions.length} onClick={() => { setKind("day"); setEdited(null); }}>Today</button>
          </div>
          {built && <p className="composer-stage">Stage: <b>{STAGE_LABEL[built.stage]}</b> — set by where {kind === "block" ? "this block" : "today"} is right now.</p>}
        </div>
        <div className="composer-row" role="group" aria-label="Template">
          <span className="field-title">Template{photo ? " (shown when you remove the photo)" : ""}</span>
          <div className="tpl-picker">
            {built && TEMPLATES.map((item) => (
              <button key={item.id} type="button" className={cn("tpl-pick", template === item.id && "selected")} aria-pressed={template === item.id} onClick={() => setTemplate(item.id)}>
                <TemplateCard kind={kind} stage={built.stage} template={item.id} card={built.card} />
                <span>{item.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="composer-row">
          <span className="field-title">Photo</span>
          <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => void choosePhoto(event.target.files?.[0])} />
          <div className="composer-photo">
            <button type="button" className="chip-btn" disabled={photoBusy || !built} onClick={() => fileInput.current?.click()}><ImagePlus aria-hidden="true" /> {photoBusy ? "Preparing…" : photo ? "Change photo" : "Add a photo"}</button>
            {photo && <button type="button" className="chip-btn" onClick={() => setPhoto(null)}><X aria-hidden="true" /> Remove photo</button>}
          </div>
          <small className="composer-hint">Optional. Location and camera details are removed before it’s shared.</small>
        </div>
        <div className="text-field composer-caption">
          {/* The button sits outside the label, so the label names the textarea alone. */}
          <span className="composer-caption-head"><label htmlFor="composer-caption">Caption</label><button type="button" className="chip-btn" disabled={!built} onClick={() => { setSeed((n) => n + 1); setEdited(null); }}><RefreshCw aria-hidden="true" /> New caption</button></span>
          <textarea id="composer-caption" rows={4} maxLength={2200} value={caption} aria-describedby="composer-caption-note" onChange={(event) => setEdited(event.target.value)} />
          <small id="composer-caption-note">{caption.length}/2200 · Visible to every signed-in Autopilot account.</small>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <StatefulButton size="lg" className="brut-btn generate" disabled={!built || photoBusy} state={state} loadingText="Sharing…" errorText="Not shared" icon={<ArrowRight className="size-4" aria-hidden="true" />} onClick={() => void post()}>Share post</StatefulButton>
      </div>
    </div>
  );
}
