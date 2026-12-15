import { useEffect, useState } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Database } from '../feeds/database.types';

type Props = {
  client: SupabaseClient<Database>;
  archiveState: string;
  archiveDetail: string;
  onUserChange: (user: User | null) => void;
};

export function AccountPanel({ client, archiveState, archiveDetail, onUserChange }: Props) {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      onUserChange(nextUser);
    });
    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setMessage(error.message);
      const nextUser = data.session?.user ?? null;
      setUser(nextUser);
      onUserChange(nextUser);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [client, onUserChange]);

  const signIn = async () => {
    setBusy(true);
    setMessage('');
    try {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      setMessage('Signed in. Private candle archive is connecting.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const signUp = async () => {
    setBusy(true);
    setMessage('');
    try {
      const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString();
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: redirectTo },
      });
      if (error) throw error;
      setMessage(data.session
        ? 'Account created and signed in.'
        : 'Account created. Check your email to confirm, then sign in.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Account creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    setMessage('');
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      setMessage('Signed out. Local chart data remains on this device.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sign-out failed.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="account-control">
    <button
      className="account-button"
      type="button"
      aria-expanded={open}
      aria-controls="silent-core-account-panel"
      onClick={() => setOpen((value) => !value)}
    >
      {user ? 'ACCOUNT · CONNECTED' : 'CONNECT ACCOUNT'}
    </button>
    {open && <section className="account-panel" id="silent-core-account-panel" aria-label="Supabase account">
      {user ? <>
        <strong>{user.email ?? 'Authenticated account'}</strong>
        <span className="account-archive-state">CANDLE ARCHIVE · {archiveState}</span>
        {archiveDetail && <p className="account-message">{archiveDetail}</p>}
        <button className="account-submit" type="button" disabled={busy} onClick={() => void signOut()}>
          {busy ? 'PLEASE WAIT…' : 'SIGN OUT'}
        </button>
      </> : <>
        <strong>Private candle archive</strong>
        <p>Sign in to securely save confirmed candles across your devices.</p>
        <label>Email
          <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>Password
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />
        </label>
        <div className="account-actions">
          <button className="account-submit" type="button" disabled={busy || !email.trim() || password.length < 8} onClick={() => void signIn()}>
            SIGN IN
          </button>
          <button className="account-secondary" type="button" disabled={busy || !email.trim() || password.length < 8} onClick={() => void signUp()}>
            CREATE ACCOUNT
          </button>
        </div>
      </>}
      {message && <p className="account-message" role="status">{message}</p>}
    </section>}
  </div>;
}
