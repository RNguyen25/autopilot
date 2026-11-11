"use client";

import { useEffect, useState } from "react";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import type { Social } from "@/hooks/use-social";
import type { FollowProfile } from "@/lib/social-api";
import { Avatar, FollowButton } from "./PostCard";

export type FollowListTarget = { userId: string; handle: string; direction: "followers" | "following" };

/** Followers or following of one account, each with its own Follow button. */
export function FollowList({ target, social, onClose, onOpenProfile }: { target: FollowListTarget | null; social: Social; onClose: () => void; onOpenProfile: (handle: string) => void }) {
  return (
    <CenterMorphModal open={target !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <CenterMorphModalContent ariaLabel={target ? `${target.direction === "followers" ? "Followers" : "Following"} of @${target.handle}` : "Follows"} closeButtonLabel="Close list" className="brut-modal follow-modal" backdropClassName="brut-backdrop">
        {target && <ListBody key={`${target.userId}-${target.direction}`} target={target} social={social} onOpenProfile={(handle) => { onClose(); onOpenProfile(handle); }} />}
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}

function ListBody({ target, social, onOpenProfile }: { target: FollowListTarget; social: Social; onOpenProfile: (handle: string) => void }) {
  const [profiles, setProfiles] = useState<FollowProfile[] | null>(null);
  const [error, setError] = useState("");
  const { followList } = social;
  const me = social.profile?.user_id;

  useEffect(() => {
    let alive = true;
    followList(target.userId, target.direction).then((value) => { if (alive) setProfiles(value.profiles); })
      .catch((cause) => { if (alive) setError(cause instanceof Error ? cause.message : "That list could not load."); });
    return () => { alive = false; };
  }, [target, followList]);

  async function toggle(person: FollowProfile) {
    const value = !person.following;
    setProfiles((current) => current && current.map((item) => (item.user_id === person.user_id ? { ...item, following: value } : item)));
    if (!(await social.follow(person.user_id, value))) setProfiles((current) => current && current.map((item) => (item.user_id === person.user_id ? { ...item, following: !value } : item)));
  }

  return (
    <div className="follow-list">
      <div className="modal-head"><div><small>@{target.handle}</small><h2>{target.direction === "followers" ? "Followers" : "Following"}</h2></div></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!profiles && !error && <p className="feed-status" role="status">Loading…</p>}
      {profiles && profiles.length === 0 && <p className="comments-empty">{target.direction === "followers" ? "No followers yet." : "Not following anyone yet."}</p>}
      {profiles && profiles.length > 0 && (
        <ul aria-label={target.direction === "followers" ? "Followers" : "Following"}>
          {profiles.map((person) => (
            <li key={person.user_id}>
              <button type="button" className="ig-author" onClick={() => onOpenProfile(person.handle)}>
                <Avatar profile={person} size="md" />
                <span><b>{person.handle}</b><small>{person.display_name || " "}</small></span>
              </button>
              {person.user_id !== me && <FollowButton following={person.following} onClick={() => void toggle(person)} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
