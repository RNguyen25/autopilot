import type { Session as AuthSession } from '@supabase/supabase-js';
import { MOCK_USERS } from './mock-data';

const SESSION_KEY = 'autopilot-dev-session';
const listeners = new Set<(session: AuthSession | null) => void>();

/** A Supabase-shaped session for a mock account. The token only means anything to the mock server. */
function sessionFor(userId: string): AuthSession | null {
  const user = MOCK_USERS.find((item) => item.id === userId);
  if (!user) return null;
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: `mock.${user.id}`, refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 86400, expires_at: now + 86400,
    user: { id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'mock' }, user_metadata: {}, created_at: new Date(0).toISOString() },
  } as AuthSession;
}

export const mockAuth = {
  current(): AuthSession | null {
    try { const id = localStorage.getItem(SESSION_KEY); return id ? sessionFor(id) : null; } catch { return null; }
  },
  signIn(userId: string) {
    try { localStorage.setItem(SESSION_KEY, userId); } catch { /* storage unavailable; the session lasts this page only */ }
    const session = sessionFor(userId);
    listeners.forEach((listener) => listener(session));
  },
  signOut() {
    try { localStorage.removeItem(SESSION_KEY); } catch { /* storage unavailable */ }
    listeners.forEach((listener) => listener(null));
  },
  subscribe(listener: (session: AuthSession | null) => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
