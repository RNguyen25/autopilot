"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import type { Social } from "@/hooks/use-social";
import { validHandle } from "@/lib/social-api";

/** First-time setup: the public @handle other accounts see next to your posts. */
export function HandleForm({ social, onSaved, title = "Pick your handle" }: { social: Pick<Social, 'profile' | 'saveHandle'>; onSaved?: () => void; title?: string }) {
  const [handle, setHandle] = useState(social.profile?.handle ?? "");
  const [name, setName] = useState(social.profile?.display_name ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const clean = handle.trim().toLowerCase();
  const ok = validHandle(clean);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ok) return;
    setBusy(true); setError("");
    try { await social.saveHandle(clean, name.trim()); onSaved?.(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "That handle did not save."); }
    finally { setBusy(false); }
  }

  return (
    <form className="handle-form" onSubmit={submit}>
      <h2>{title}</h2>
      <p>Your handle and display name are shown to every signed-in Autopilot account next to the posts you share. Your plans, preferences and check-ins stay private.</p>
      <label>
        <span>Handle</span>
        <span className="handle-input"><b aria-hidden="true">@</b><input value={handle} onChange={(event) => setHandle(event.target.value)} maxLength={24} autoComplete="username" spellCheck={false} placeholder="sunny.days" aria-describedby="handle-rules" required /></span>
      </label>
      <small id="handle-rules" className={handle && !ok ? "is-bad" : undefined}>3–24 characters: lowercase letters, numbers, underscores and dots (not at the ends).</small>
      <label>
        <span>Display name <em>(optional)</em></span>
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} autoComplete="nickname" placeholder="Sunny" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <Button type="submit" size="lg" className="brut-btn" disabled={!ok || busy}>{busy ? "Saving…" : social.profile ? "Save profile" : "Claim handle"} <ArrowRight className="size-4" aria-hidden="true" /></Button>
    </form>
  );
}
