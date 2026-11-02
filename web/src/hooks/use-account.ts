'use client';
import { createClient, type Session as AuthSession, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
let client: SupabaseClient | null | undefined;
export function getAuthClient() {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  try { client = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } }) : null; } catch { client = null; }
  return client;
}
export function useAccount() {
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const supabase = getAuthClient();
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const params = new URLSearchParams(window.location.search);
    const failure = fragment.get('error_description') ?? params.get('error_description');
    if (failure) queueMicrotask(() => setNotice(failure.replace(/\+/g, ' '))); 
    if (!supabase) { queueMicrotask(() => setReady(true)); return; }
    let alive = true;
    const { data } = supabase.auth.onAuthStateChange((event, value) => {
      if (!alive) return;
      setAuth(value); setReady(true);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') setRecovery(false);
    });
    void supabase.auth.getSession().then(({data, error}) => { if (alive) { setAuth(data.session); setReady(true); if (error) setNotice(error.message); } });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);
  return { auth, ready, recovery, setRecovery, notice, setNotice, configured: Boolean(getAuthClient()) };
}
export type Account = ReturnType<typeof useAccount>;
