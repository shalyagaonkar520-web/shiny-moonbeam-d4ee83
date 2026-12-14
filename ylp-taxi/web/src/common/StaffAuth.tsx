import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '../api';
import { resetSocket } from '../socket';
import { Button, Card, ErrorText, Field, Logo } from './ui';

export type StaffUser = { id: number; email: string; role: 'admin' | 'driver'; name: string; phone: string; must_change_password: boolean };

/** Login, then forced password change on first login, then the panel. */
export default function StaffAuth({ role, title, children }: { role: 'admin' | 'driver'; title: string; children: (u: StaffUser, logout: () => void) => ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    api<{ user: StaffUser }>('/auth/me')
      .then((r) => setUser(r.user.role === role ? r.user : null))
      .catch(() => setUser(null))
      .finally(() => setChecking(false));
  }, [role]);

  const logout = async () => {
    await api('/auth/logout', { body: {} }).catch(() => {});
    resetSocket();
    setUser(null);
  };

  if (checking) return <div className="h-full grid place-items-center text-gray-500">Loading…</div>;
  if (!user) return <Login role={role} title={title} onDone={(u) => { resetSocket(); setUser(u); }} />;
  if (user.must_change_password) return <ChangePassword user={user} onDone={(u) => { resetSocket(); setUser(u); }} onLogout={logout} />;
  return <>{children(user, logout)}</>;
}

function Login({ role, title, onDone }: { role: 'admin' | 'driver'; title: string; onDone: (u: StaffUser) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { onDone((await api<{ user: StaffUser }>('/auth/login', { body: { email, password, role } })).user); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Login failed.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="min-h-full bg-ink flex items-center justify-center p-4">
      <Card className="w-full max-w-sm p-6">
        <Logo />
        <h1 className="text-2xl font-black mt-5">{title}</h1>
        <form onSubmit={submit} className="space-y-3 mt-4">
          <Field label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <ErrorText msg={err} />
          <Button type="submit" kind="dark" disabled={busy}>{busy ? 'Logging in…' : 'LOG IN'}</Button>
        </form>
      </Card>
    </div>
  );
}

function ChangePassword({ user, onDone, onLogout }: { user: StaffUser; onDone: (u: StaffUser) => void; onLogout: () => void }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== again) return setErr('The new passwords do not match.');
    setBusy(true); setErr(null);
    try { onDone((await api<{ user: StaffUser }>('/auth/change-password', { body: { current_password: cur, new_password: next } })).user); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not change password.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="min-h-full bg-ink flex items-center justify-center p-4">
      <Card className="w-full max-w-sm p-6">
        <Logo />
        <h1 className="text-2xl font-black mt-5">Set a new password</h1>
        <p className="text-sm text-gray-500 mt-1">This is your first login as {user.email}. Choose your own password to continue (8+ characters, letters and numbers).</p>
        <form onSubmit={submit} className="space-y-3 mt-4">
          <Field label="Current (temporary) password" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />
          <Field label="New password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
          <Field label="New password again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
          <ErrorText msg={err} />
          <Button type="submit" kind="dark" disabled={busy}>{busy ? 'Saving…' : 'SAVE PASSWORD'}</Button>
          <button type="button" onClick={onLogout} className="w-full text-sm text-gray-500 py-2 cursor-pointer">Log out</button>
        </form>
      </Card>
    </div>
  );
}
