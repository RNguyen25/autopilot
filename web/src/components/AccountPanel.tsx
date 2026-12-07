'use client';
import { useState, type FormEvent } from 'react';
import { getAuthClient, type Account } from '../hooks/use-account';
export default function AccountPanel({account,open:controlledOpen,onOpenChange}: {account: Account;open?:boolean;onOpenChange?:(open:boolean)=>void}) {
  const [localOpen,setLocalOpen] = useState(false);
  const open=controlledOpen??localOpen;
  function setOpen(value:boolean){if(controlledOpen===undefined)setLocalOpen(value);onOpenChange?.(value);}
  const [action,setAction] = useState<'signin'|'signup'|'reset'>('signin');
  const [email,setEmail] = useState(''); const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); const client = getAuthClient(); if (!client) return;
    setBusy(true); account.setNotice('');
    try {
      // Fixed same-origin return target; no user-provided redirect is accepted.
      const returnTo = new URL('/', window.location.origin).href;
      if (account.recovery) {
        const {error} = await client.auth.updateUser({password}); if (error) throw error;
        account.setRecovery(false); account.setNotice('Password updated.');
      } else if (action === 'reset') {
        const {error} = await client.auth.resetPasswordForEmail(email,{redirectTo:returnTo}); if (error) throw error;
        account.setNotice('If this email has an account, a recovery link is on its way. Open the link to choose a new password.');
      } else if (action === 'signup') {
        const {data,error} = await client.auth.signUp({email,password,options:{emailRedirectTo:returnTo}}); if (error) throw error;
        account.setNotice(data.session ? 'Account created.' : 'Check your email to confirm your account, then return here to sign in.');
      } else {
        const {error} = await client.auth.signInWithPassword({email,password}); if (error) throw error;
        account.setNotice('Signed in. Guest plans stay separate until you choose to import them.');
      }
      setPassword('');
    } catch(cause) { account.setNotice(cause instanceof Error ? cause.message : 'Account request failed. Try again.'); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setBusy(true); const {error} = await getAuthClient()!.auth.signOut();
    if (error) account.setNotice(error.message); else account.setNotice('Signed out. Your guest plans are available again.');
    setBusy(false);
  }
  return <div className="account-shell"><button className="account-toggle" type="button" disabled={!account.ready} aria-expanded={open || account.recovery || Boolean(account.notice)} onClick={() => {setOpen(!open); account.setNotice('');}}>{account.auth ? 'Account · '+account.auth.user.email : 'Account / sign in'}</button>{(open || account.recovery || Boolean(account.notice)) && <section className="account-panel" aria-label="Account"><h2>{account.recovery ? 'Choose a new password' : account.auth ? 'Your account' : 'Keep your days with you'}</h2>{!account.configured ? <p>Accounts are unavailable in this deployment. Guest planning works right away and stays on this device.</p> : account.auth && !account.recovery ? <><p>Signed in as {account.auth.user.email}</p><button className="button light" type="button" disabled={busy} onClick={signOut}>Sign out</button></> : <form onSubmit={submit}>{!account.recovery && <div className="segmented">{(['signin','signup','reset'] as const).map(value => <button type="button" key={value} className={value === action ? 'selected' : ''} onClick={() => setAction(value)}>{value === 'signin' ? 'Sign in' : value === 'signup' ? 'Create account' : 'Forgot password'}</button>)}</div>}{!account.recovery && <label>Email<input type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>}{(account.recovery || action !== 'reset') && <label>{account.recovery ? 'New password' : 'Password'}<input type="password" autoComplete={account.recovery || action === 'signup' ? 'new-password' : 'current-password'} required minLength={6} value={password} onChange={event => setPassword(event.target.value)} /></label>}<button className="button dark" disabled={busy} type="submit">{busy ? 'Working…' : account.recovery ? 'Update password' : action === 'reset' ? 'Send recovery email' : action === 'signup' ? 'Create account' : 'Sign in'}</button></form>}{account.notice && <p role="status">{account.notice}</p>}</section>}</div>;
}
