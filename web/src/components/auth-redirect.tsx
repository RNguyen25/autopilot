"use client";

import { useEffect } from "react";

const AUTH_KEYS = ["access_token", "refresh_token", "error_description", "code"];

/**
 * Account emails return to "/". The planner (and its Supabase client) lives on
 * /plan, so hand any auth callback over to it with the fragment intact.
 */
export function AuthRedirect() {
  useEffect(() => {
    const { hash, search } = window.location;
    const fragment = new URLSearchParams(hash.slice(1));
    const query = new URLSearchParams(search);
    if (AUTH_KEYS.some((key) => fragment.has(key) || query.has(key))) window.location.replace(`/plan${search}${hash}`);
  }, []);
  return null;
}
