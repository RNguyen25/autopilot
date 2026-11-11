"use client";

import { useState } from "react";
import { mockAuth } from "@/lib/dev-mock/mock-auth";
import { MOCK_USERS } from "@/lib/dev-mock/mock-data";
import type { Account } from "@/hooks/use-account";

/**
 * Dev-only stand-in for the Supabase sign-in form. Pick a mock account to try
 * plans, posts, comments and follows. It disappears once NEXT_PUBLIC_SUPABASE_URL is set.
 */
export default function MockAccountPanel({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const current = MOCK_USERS.find((user) => user.id === account.auth?.user.id);

  async function reset() {
    const { resetMockData } = await import("@/lib/dev-mock/mock-server");
    resetMockData();
    window.location.reload();
  }

  return (
    <div className="account-shell">
      <button className="account-toggle" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {current ? `Dev login · ${current.handle ? "@" + current.handle : current.email}` : "Dev login (mock accounts)"}
      </button>
      {open && (
        <section className="account-panel mock-panel" aria-label="Dev login">
          <h2>Dev login</h2>
          <p><b>Mock data, dev only.</b> Supabase isn’t set up, so these accounts, posts, comments and follows live in this browser. Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and the real sign-in replaces this panel.</p>
          <ul className="mock-users" aria-label="Mock accounts">
            {MOCK_USERS.map((user) => (
              <li key={user.id}>
                <button type="button" className={user.id === current?.id ? "selected" : undefined} aria-pressed={user.id === current?.id} onClick={() => { mockAuth.signIn(user.id); setOpen(false); }}>
                  <b>{user.handle ? `@${user.handle}` : user.email}</b>
                  <span>{user.display_name || user.note}{user.display_name ? ` · ${user.note}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mock-actions">
            {current && <button className="button light" type="button" onClick={() => { mockAuth.signOut(); setOpen(false); }}>Sign out</button>}
            <button className="button light" type="button" onClick={() => void reset()}>Reset mock data</button>
          </div>
        </section>
      )}
    </div>
  );
}
