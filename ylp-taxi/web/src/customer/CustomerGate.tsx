import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { Button, ErrorText, Field, Logo } from '../common/ui';
import CustomerApp from './CustomerApp';

/** Shows "Coming soon" while the admin has locked YLP TAXI, unless this phone logged in with an admin-made ID. */
export default function CustomerGate() {
  const [state, setState] = useState<'loading' | 'open' | 'locked'>('loading');
  const check = useCallback(() => api<{ locked?: boolean; access?: boolean }>('/config')
    .then((c) => setState(c.locked && !c.access ? 'locked' : 'open'))
    .catch(() => setState('open')), []); // offline: let the app show its own error
  useEffect(() => { check(); }, [check]);
  // Re-check when the customer comes back to the app (the admin may have locked or unlocked it).
  useEffect(() => { const on = () => { if (document.visibilityState === 'visible') check(); }; document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); }, [check]);
  if (state === 'loading') return <div className="h-full grid place-items-center bg-ylp"><Logo size="lg" /></div>;
  if (state === 'locked') return <ComingSoon onOpen={() => setState('open')} />;
  return <CustomerApp />;
}

function ComingSoon({ onOpen }: { onOpen: () => void }) {
  const [form, setForm] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api('/access/login', { body: { username, password } }); onOpen(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="h-full relative bg-ylp flex flex-col">
      <div className="flex items-center justify-between p-3">
        <div className="bg-white rounded-[22px] px-3 py-2.5 shadow-lg"><Logo size="lg" /></div>
        <button onClick={() => setForm(true)} className="whitespace-nowrap rounded-full bg-ink text-white px-4 py-2.5 text-sm font-black shadow-lg cursor-pointer">🔑 Login with ID</button>
      </div>
      <div className="flex-1 grid place-items-center p-6 text-center">
        <div>
          <p className="text-8xl" aria-hidden>🛵</p>
          <h1 className="mt-4 text-4xl font-black text-ink">Coming soon</h1>
          <p className="mt-2 text-lg font-semibold text-ink/80">YLP TAXI scooter rides in Yellapur are starting soon.</p>
        </div>
      </div>
      <a href="/driver" className="block pb-6 text-center text-sm font-bold text-ink/70 underline">Rider login</a>
      {form && (
        <div className="fixed inset-0 z-[1100] bg-black/50 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Login with ID and password">
          <form onSubmit={login} className="w-full max-w-md bg-white rounded-3xl p-5 space-y-3">
            <h2 className="text-xl font-black">Login with ID &amp; password</h2>
            <p className="text-sm text-gray-500">Use the ID and password given to you by YLP TAXI.</p>
            <Field label="ID" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required />
            <Field label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            <ErrorText msg={err} />
            <Button type="submit" disabled={busy}>{busy ? 'Checking…' : 'OPEN YLP TAXI'}</Button>
            <button type="button" onClick={() => setForm(false)} className="w-full text-sm text-gray-500 py-1 cursor-pointer">Cancel</button>
          </form>
        </div>
      )}
    </div>
  );
}
