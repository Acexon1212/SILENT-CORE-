import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseConfigured } from './supabase';
import './auth.css';

type AuthMode = 'signin' | 'signup' | 'reset';

export default function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(Boolean(supabaseConfigured));
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [guest, setGuest] = useState(() => sessionStorage.getItem('silent-core-guest') === 'yes');

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!alive) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setChecking(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setChecking(false);
      if (nextSession) {
        setGuest(false);
        sessionStorage.removeItem('silent-core-guest');
      }
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (authError) throw authError;
        setNotice(data.session
          ? 'Account created. You are signed in.'
          : 'Account created. Check your email to confirm your address, then sign in.');
        if (data.session) setSession(data.session);
      } else if (mode === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        if (authError) throw authError;
        setNotice('If an account exists for that email, a password-reset link has been sent.');
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        setSession(data.session);
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Authentication failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const continueAsGuest = () => {
    sessionStorage.setItem('silent-core-guest', 'yes');
    setGuest(true);
  };

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
    setSession(null);
    setGuest(false);
    sessionStorage.removeItem('silent-core-guest');
  };

  const deleteAccount = async () => {
    if (!supabase || !session) return;
    const confirmed = window.confirm(
      'Permanently delete your SILENT-CORE account and profile? This cannot be undone.'
    );
    if (!confirmed) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: deletionError } = await supabase.functions.invoke('delete-account');
      if (deletionError) throw deletionError;
      await supabase.auth.signOut({ scope: 'local' });
      setSession(null);
      setGuest(false);
      sessionStorage.removeItem('silent-core-guest');
      setNotice('Your account deletion request was completed.');
    } catch (deletionError) {
      setError(deletionError instanceof Error ? deletionError.message : 'Account deletion failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!supabaseConfigured) {
    return (
      <>
        <div className="sc-auth-status">
          <span className="sc-auth-status-dot" />
          ACCOUNT SYSTEM NOT CONNECTED
          <button type="button" onClick={continueAsGuest}>CONTINUE AS GUEST</button>
        </div>
        {children}
      </>
    );
  }

  if (checking) return <main className="sc-auth-screen"><div className="sc-auth-card"><span className="sc-auth-kicker">SILENT SYSTEMS</span><h1>Restoring session</h1><p>Securing your workspace…</p></div></main>;

  if (session || guest) {
    return (
      <>
        <div className="sc-auth-status">
          <span className="sc-auth-status-dot" />
          {session ? (session.user.email ?? 'SIGNED IN') : 'GUEST SESSION'}
          {session && <button type="button" onClick={deleteAccount} disabled={busy}>{busy ? 'PLEASE WAIT…' : 'DELETE ACCOUNT'}</button>}
          <button type="button" onClick={signOut}>{session ? 'SIGN OUT' : 'EXIT GUEST'}</button>
        </div>
        {error && <p className="sc-auth-error" role="alert">{error}</p>}
        {notice && <p className="sc-auth-notice" role="status">{notice}</p>}
        {children}
      </>
    );
  }

  return (
    <main className="sc-auth-screen">
      <section className="sc-auth-card">
        <span className="sc-auth-kicker">SILENT SYSTEMS / ACCESS CONTROL</span>
        <div className="sc-auth-mark">S<span>.</span></div>
        <h1>{mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Enter SILENT-CORE'}</h1>
        <p className="sc-auth-subtitle">Your workspace. Your watchlists. Your research.</p>
        <form onSubmit={submit}>
          <label htmlFor="sc-auth-email">EMAIL ADDRESS</label>
          <input id="sc-auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
          {mode !== 'reset' && <>
            <label htmlFor="sc-auth-password">PASSWORD</label>
            <input id="sc-auth-password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={mode === 'signup' ? 8 : undefined} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" />
          </>}
          {error && <p className="sc-auth-error" role="alert">{error}</p>}
          {notice && <p className="sc-auth-notice" role="status">{notice}</p>}
          <button className="sc-auth-primary" type="submit" disabled={busy}>{busy ? 'PLEASE WAIT…' : mode === 'signup' ? 'CREATE ACCOUNT' : mode === 'reset' ? 'SEND RESET LINK' : 'SIGN IN'}</button>
        </form>
        <div className="sc-auth-links">
          {mode !== 'signin' && <button type="button" onClick={() => { setMode('signin'); setError(''); setNotice(''); }}>Back to sign in</button>}
          {mode === 'signin' && <>
            <button type="button" onClick={() => { setMode('signup'); setError(''); setNotice(''); }}>Create account</button>
            <button type="button" onClick={() => { setMode('reset'); setError(''); setNotice(''); }}>Forgot password?</button>
          </>}
        </div>
        <div className="sc-auth-divider"><span>OR</span></div>
        <button className="sc-auth-guest" type="button" onClick={continueAsGuest}>CONTINUE WITHOUT AN ACCOUNT</button>
        <p className="sc-auth-footnote">Guest mode keeps this device's existing local workspace. Cloud sync requires an account.</p>
      </section>
    </main>
  );
}
