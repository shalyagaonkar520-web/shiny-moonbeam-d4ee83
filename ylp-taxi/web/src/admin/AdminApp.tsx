import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, rupees, type Booking, type LatLng } from '../api';
import { getSocket } from '../socket';
import StaffAuth, { type StaffUser } from '../common/StaffAuth';
import MapView, { type Pin } from '../common/MapView';
import { Button, Card, ErrorText, Field, Logo, StatusBadge } from '../common/ui';

type Stats = { total_bookings: number; active_rides: number; completed_rides: number; cancelled_rides: number; unanswered: number; total_fare_recorded: number; drivers: number; online_drivers: number; available_drivers: number };
type Driver = { id: number; email: string; name: string; phone: string; active: boolean; must_change_password: boolean; is_online: boolean; on_ride: boolean; location: (LatLng & { at: string }) | null; vehicle: { type: string; make_model: string; plate: string; color: string } | null };
type Fare = { base_fare: number; min_fare: number; per_km: number; waiting_per_min: number; free_wait_minutes: number; additional_charge: number; additional_label: string; created_at?: string };
type Tab = 'bookings' | 'live' | 'drivers' | 'fares' | 'area' | 'rules' | 'audit' | 'lock';
type Rules = { otp_near_required: boolean; otp_near_m: number; complete_near_required: boolean; complete_near_m: number; otp_required: boolean };
type Area = { mode: 'india' | 'radius'; radius_km: number; max_trip_km: number; search_radius_km: number };

export default function AdminApp() {
  return (
    <StaffAuth role="admin" title="Admin login">
      {(user, logout) => <Panel user={user} logout={logout} />}
    </StaffAuth>
  );
}

function Panel({ user, logout }: { user: StaffUser; logout: () => void }) {
  const [tab, setTab] = useState<Tab>('bookings');
  const [stats, setStats] = useState<Stats | null>(null);
  const [tick, setTick] = useState(0); // bumps on any live change, so lists refresh

  const loadStats = useCallback(() => api<Stats>('/admin/stats').then(setStats).catch(() => {}), []);
  useEffect(() => { loadStats(); }, [loadStats, tick]);

  useEffect(() => {
    const s = getSocket();
    let t: number | null = null;
    const bump = () => { if (t) return; t = window.setTimeout(() => { t = null; setTick((x) => x + 1); }, 800); };
    s.on('booking:update', bump); s.on('driver:status', bump);
    return () => { s.off('booking:update', bump); s.off('driver:status', bump); if (t) clearTimeout(t); };
  }, []);

  const cards: [string, string | number, string?][] = stats ? [
    ['Total bookings', stats.total_bookings], ['Active rides', stats.active_rides, 'bg-blue-50'], ['Completed', stats.completed_rides, 'bg-green-50'],
    ['Cancelled', stats.cancelled_rides], ['No driver / expired', stats.unanswered], ['Online drivers', `${stats.online_drivers} / ${stats.drivers}`, 'bg-amber-50'],
    ['Available drivers', stats.available_drivers], ['Fare recorded*', rupees(stats.total_fare_recorded), 'bg-ylp/30'],
  ] : [];

  return (
    <div className="min-h-full bg-gray-50">
      <header className="bg-ink text-white px-4 py-3 flex items-center justify-between sticky top-0 z-[800]">
        <div className="flex items-center gap-3"><Logo dark /><span className="text-xs font-bold bg-white/10 rounded-full px-2 py-0.5">ADMIN</span></div>
        <div className="flex items-center gap-3 text-sm"><span className="hidden sm:inline text-gray-300">{user.email}</span><button onClick={logout} className="underline text-gray-300 cursor-pointer">Log out</button></div>
      </header>
      <main className="p-3 sm:p-5 max-w-6xl mx-auto space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          {cards.map(([k, v, bg]) => (
            <Card key={k} className={`p-3 sm:p-4 ${bg || ''}`}><p className="text-[11px] font-bold text-gray-500 uppercase">{k}</p><p className="text-2xl font-black">{v}</p></Card>
          ))}
        </div>
        <p className="text-[11px] text-gray-500 -mt-2">*Sum of final fares drivers recorded on completed rides. Collected in cash/UPI by drivers, not verified revenue.</p>

        <nav className="flex gap-2 overflow-x-auto pb-1">
          {(['bookings', 'live', 'drivers', 'fares', 'area', 'rules', 'lock', 'audit'] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-2 text-sm font-bold capitalize whitespace-nowrap cursor-pointer ${tab === t ? 'bg-ink text-white' : 'bg-white border border-gray-200'}`}>
              {t === 'live' ? 'Live map' : t === 'fares' ? 'Fare settings' : t === 'area' ? 'Service area' : t === 'rules' ? 'Ride rules' : t === 'lock' ? 'App lock' : t === 'audit' ? 'Audit log' : t}
            </button>
          ))}
        </nav>

        {tab === 'bookings' && <Bookings tick={tick} />}
        {tab === 'live' && <LiveMap tick={tick} />}
        {tab === 'drivers' && <Drivers tick={tick} />}
        {tab === 'fares' && <Fares />}
        {tab === 'area' && <div className="space-y-4"><MapPlaces /><MyPlaces /><ServiceArea /></div>}
        {tab === 'rules' && <RideRules />}
        {tab === 'lock' && <AppLock />}
        {tab === 'audit' && <Audit />}
      </main>
    </div>
  );
}

function Bookings({ tick }: { tick: number }) {
  const [filter, setFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>('all');
  const [rows, setRows] = useState<Booking[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { api<{ bookings: Booking[] }>(`/admin/bookings?filter=${filter}`).then((r) => setRows(r.bookings)).catch(() => {}); }, [filter, tick]);
  return (
    <Card className="p-3 sm:p-4">
      <div className="flex gap-2 flex-wrap mb-3">
        {(['all', 'active', 'completed', 'cancelled'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-sm font-semibold capitalize cursor-pointer ${filter === f ? 'bg-ylp' : 'bg-gray-100'}`}>{f}</button>
        ))}
      </div>
      {rows.length === 0 && <p className="text-sm text-gray-500 py-6 text-center">No bookings here yet.</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          {rows.length > 0 && (
            <thead><tr className="text-left text-[11px] uppercase text-gray-500"><th className="py-2 pr-3">Booking</th><th className="pr-3">Status</th><th className="pr-3">Customer</th><th className="pr-3">Driver</th><th className="pr-3">Route</th><th className="pr-3 text-right">Fare</th></tr></thead>
          )}
          <tbody>
            {rows.map((b) => (
              <tr key={b.id} onClick={() => setOpen(b.id)} className="border-t border-gray-100 hover:bg-gray-50 cursor-pointer align-top">
                <td className="py-2 pr-3"><b>#{b.code}</b><br /><span className="text-xs text-gray-500">{new Date(b.created_at).toLocaleString()}</span></td>
                <td className="pr-3 py-2"><StatusBadge s={b.status} /></td>
                <td className="pr-3 py-2">{b.customer?.name}<br /><span className="text-xs text-gray-500">{b.customer?.phone}</span></td>
                <td className="pr-3 py-2">{b.driver ? <>{b.driver.name}<br /><span className="text-xs text-gray-500">{b.driver.phone}</span></> : <span className="text-gray-400">–</span>}</td>
                <td className="pr-3 py-2 max-w-[260px]"><span className="block truncate">{b.pickup.address}</span><span className="block truncate text-gray-500">→ {b.drop.address}</span><span className="text-xs text-gray-500">{b.distance_km} km</span></td>
                <td className="pr-3 py-2 text-right font-bold">{rupees(b.final_fare ?? b.fare)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && <BookingDetail id={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function BookingDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<{ booking: Booking; history: { from_status: string | null; to_status: string; actor_type: string; note: string | null; created_at: string }[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api(`/admin/bookings/${id}`).then(setData).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const cancel = async () => {
    const reason = window.prompt('Reason for cancelling this ride?', 'Cancelled by admin');
    if (reason === null) return;
    try { await api(`/admin/bookings/${id}/cancel`, { body: { reason } }); load(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not cancel.'); }
  };
  const b = data?.booking;
  const pins: Pin[] = b ? [
    { id: 'p', kind: 'pickup', lat: b.pickup.lat, lng: b.pickup.lng }, { id: 'd', kind: 'drop', lat: b.drop.lat, lng: b.drop.lng },
    ...(b.driver?.location && ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'RIDE_IN_PROGRESS'].includes(b.status) ? [{ id: 'drv', kind: 'driver' as const, lat: b.driver.location.lat, lng: b.driver.location.lng }] : []),
  ] : [];
  return (
    <div className="fixed inset-0 z-[1000] bg-black/50 flex items-end sm:items-center justify-center p-3" onClick={onClose} role="dialog" aria-modal="true">
      <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-3" >
        <div onClick={(e) => e.stopPropagation()} className="space-y-3">
          <div className="flex justify-between items-center"><h2 className="text-xl font-black">{b ? `#${b.code}` : 'Loading…'}</h2><button onClick={onClose} className="text-2xl cursor-pointer" aria-label="Close">×</button></div>
          <ErrorText msg={err} />
          {b && (
            <>
              <StatusBadge s={b.status} />
              <div className="h-56 rounded-2xl overflow-hidden"><MapView center={b.pickup} pins={pins} fitKey={b.id} /></div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <div><p className="text-[11px] font-bold text-gray-500">CUSTOMER</p><p className="font-bold">{b.customer?.name}</p><a className="underline" href={`tel:${b.customer?.phone}`}>{b.customer?.phone}</a></div>
                <div><p className="text-[11px] font-bold text-gray-500">DRIVER</p>{b.driver ? <><p className="font-bold">{b.driver.name}</p><p>{b.driver.phone}</p><p className="text-gray-500">{[b.driver.vehicle?.type, b.driver.vehicle?.model, b.driver.vehicle?.plate].filter(Boolean).join(' · ')}</p></> : <p className="text-gray-400">Not assigned</p>}</div>
                <div><p className="text-[11px] font-bold text-gray-500">PICKUP</p><p>{b.pickup.address}</p></div>
                <div><p className="text-[11px] font-bold text-gray-500">DESTINATION</p><p>{b.drop.address}</p></div>
                <div><p className="text-[11px] font-bold text-gray-500">DISTANCE</p><p>{b.distance_km} km planned{b.actual_distance_km != null ? ` · ${b.actual_distance_km} km tracked` : ''}{b.route_source === 'estimate' ? ' (estimate)' : ''}</p></div>
                <div><p className="text-[11px] font-bold text-gray-500">FARE</p><p>{rupees(b.fare)}{b.waiting_charge > 0 ? ` + ${rupees(b.waiting_charge)} waiting` : ''}{b.final_fare != null ? ` = ${rupees(b.final_fare)}` : ''}</p></div>
              </div>
              <div>
                <p className="text-[11px] font-bold text-gray-500 mb-1">TIMELINE</p>
                <ol className="text-sm space-y-1">
                  {data!.history.map((h, i) => <li key={i} className="flex gap-2"><span className="text-gray-500 tabular-nums">{new Date(h.created_at).toLocaleTimeString()}</span><b>{h.to_status.replace(/_/g, ' ')}</b><span className="text-gray-500">by {h.actor_type}{h.note ? ` · ${h.note}` : ''}</span></li>)}
                </ol>
              </div>
              {['DRIVER_SEARCHING', 'DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'PICKUP_OTP_VERIFIED', 'RIDE_IN_PROGRESS'].includes(b.status) && <Button kind="danger" onClick={cancel}>Cancel this ride</Button>}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

function LiveMap({ tick }: { tick: number }) {
  const [data, setData] = useState<{ drivers: Driver[]; rides: Booking[]; center: LatLng } | null>(null);
  const [pos, setPos] = useState<Record<number, LatLng>>({});
  useEffect(() => { api('/admin/live').then(setData).catch(() => {}); }, [tick]);
  useEffect(() => {
    const s = getSocket();
    const on = (p: { driver_id: number; lat: number; lng: number }) => setPos((cur) => ({ ...cur, [p.driver_id]: { lat: p.lat, lng: p.lng } }));
    s.on('driver:location', on);
    return () => { s.off('driver:location', on); };
  }, []);
  const fitDone = useRef(false);
  const [fit, setFit] = useState<number | undefined>(undefined);
  useEffect(() => { if (data && !fitDone.current) { fitDone.current = true; setFit(1); } }, [data]);
  const pins: Pin[] = useMemo(() => {
    if (!data) return [];
    const out: Pin[] = [];
    for (const d of data.drivers) { const l = pos[d.id] ?? d.location; if (l) out.push({ id: `d${d.id}`, kind: 'driver', lat: l.lat, lng: l.lng, title: d.name }); }
    for (const r of data.rides) {
      if (r.status !== 'RIDE_IN_PROGRESS') out.push({ id: `p${r.id}`, kind: 'pickup', lat: r.pickup.lat, lng: r.pickup.lng, title: `#${r.code} pickup` });
      out.push({ id: `x${r.id}`, kind: 'drop', lat: r.drop.lat, lng: r.drop.lng, title: `#${r.code} destination` });
    }
    return out;
  }, [data, pos]);
  if (!data) return <Card className="p-6 text-gray-500">Loading map…</Card>;
  return (
    <div className="grid lg:grid-cols-3 gap-3">
      <Card className="lg:col-span-2 overflow-hidden"><div className="h-[60vh]"><MapView center={data.center} zoom={14} pins={pins} fitKey={fit} /></div></Card>
      <Card className="p-3 space-y-3 text-sm max-h-[60vh] overflow-y-auto">
        <p className="font-black">Online drivers ({data.drivers.length})</p>
        {data.drivers.map((d) => <p key={d.id}>🚕 <b>{d.name}</b> {d.on_ride ? <span className="text-blue-700">· on ride</span> : <span className="text-green-700">· free</span>}</p>)}
        {data.drivers.length === 0 && <p className="text-gray-500">No driver is online.</p>}
        <p className="font-black pt-2">Active rides ({data.rides.length})</p>
        {data.rides.map((r) => <div key={r.id}><b>#{r.code}</b> <StatusBadge s={r.status} /><p className="truncate text-gray-600">{r.pickup.address} → {r.drop.address}</p></div>)}
        {data.rides.length === 0 && <p className="text-gray-500">No active rides.</p>}
      </Card>
    </div>
  );
}

const emptyDriver = { email: '', name: '', phone: '', password: '', type: 'Car', make_model: '', plate: '', color: '' };

function Drivers({ tick }: { tick: number }) {
  const [rows, setRows] = useState<Driver[]>([]);
  const [form, setForm] = useState<typeof emptyDriver | null>(null);
  const [edit, setEdit] = useState<Driver | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api<{ drivers: Driver[] }>('/admin/drivers').then((r) => setRows(r.drivers)).catch(() => {}), []);
  useEffect(() => { load(); }, [load, tick]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setErr(null);
    try {
      await api('/admin/drivers', { body: { email: form.email, name: form.name, phone: form.phone, password: form.password, vehicle: { type: form.type, make_model: form.make_model, plate: form.plate, color: form.color } } });
      setForm(null); load();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not add driver.'); }
  };
  const set = (k: keyof typeof emptyDriver) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <div className="space-y-3">
      {!form ? <div className="max-w-xs"><Button kind="dark" onClick={() => setForm({ ...emptyDriver })}>+ ADD DRIVER</Button></div> : (
        <Card className="p-4">
          <form onSubmit={add} className="grid sm:grid-cols-2 gap-3">
            <Field label="Name" value={form.name} onChange={set('name')} required />
            <Field label="Phone" value={form.phone} onChange={set('phone')} inputMode="tel" />
            <Field label="Login email" type="email" value={form.email} onChange={set('email')} required />
            <Field label="Temporary password (driver must change it)" type="text" value={form.password} onChange={set('password')} required />
            <Field label="Vehicle type" value={form.type} onChange={set('type')} />
            <Field label="Make / model" value={form.make_model} onChange={set('make_model')} />
            <Field label="Number plate" value={form.plate} onChange={set('plate')} />
            <Field label="Colour" value={form.color} onChange={set('color')} />
            <div className="sm:col-span-2"><ErrorText msg={err} /></div>
            <Button type="submit">SAVE DRIVER</Button>
            <Button kind="ghost" onClick={() => setForm(null)}>Cancel</Button>
          </form>
        </Card>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        {rows.map((d) => (
          <Card key={d.id} className={`p-4 text-sm ${d.active ? '' : 'opacity-60'}`}>
            <div className="flex justify-between items-start gap-2">
              <div className="min-w-0"><p className="font-black text-base truncate">{d.name}</p><p className="text-gray-500 truncate">{d.email} · {d.phone || 'no phone'}</p></div>
              <span className={`text-[11px] font-black rounded-full px-2 py-0.5 ${!d.active ? 'bg-gray-200' : d.on_ride ? 'bg-blue-100 text-blue-900' : d.is_online ? 'bg-green-100 text-green-900' : 'bg-gray-100'}`}>
                {!d.active ? 'DEACTIVATED' : d.on_ride ? 'ON RIDE' : d.is_online ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
            <p className="mt-2">{d.vehicle ? [d.vehicle.type, d.vehicle.make_model, d.vehicle.color, d.vehicle.plate].filter(Boolean).join(' · ') : 'No vehicle'}</p>
            {d.must_change_password && <p className="text-xs text-amber-700 mt-1">Has not set own password yet</p>}
            <button onClick={() => setEdit(d)} className="mt-3 text-sm font-bold underline cursor-pointer">Edit</button>
          </Card>
        ))}
      </div>
      {edit && <EditDriver d={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

function EditDriver({ d, onClose, onSaved }: { d: Driver; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ name: d.name, phone: d.phone, active: d.active, type: d.vehicle?.type || 'Car', make_model: d.vehicle?.make_model || '', plate: d.vehicle?.plate || '', color: d.vehicle?.color || '', reset: '' });
  const [err, setErr] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await api(`/admin/drivers/${d.id}`, { method: 'PATCH', body: { name: v.name, phone: v.phone, active: v.active, vehicle: { type: v.type, make_model: v.make_model, plate: v.plate, color: v.color }, ...(v.reset ? { reset_password: v.reset } : {}) } });
      onSaved();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  };
  const s = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((o) => ({ ...o, [k]: e.target.value }));
  return (
    <div className="fixed inset-0 z-[1000] bg-black/50 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true">
      <Card className="w-full max-w-lg p-5 max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-black mb-3">Edit {d.name}</h2>
        <form onSubmit={save} className="grid sm:grid-cols-2 gap-3">
          <Field label="Name" value={v.name} onChange={s('name')} required />
          <Field label="Phone" value={v.phone} onChange={s('phone')} />
          <Field label="Vehicle type" value={v.type} onChange={s('type')} />
          <Field label="Make / model" value={v.make_model} onChange={s('make_model')} />
          <Field label="Number plate" value={v.plate} onChange={s('plate')} />
          <Field label="Colour" value={v.color} onChange={s('color')} />
          <div className="sm:col-span-2"><Field label="Reset password (optional, driver must change it)" value={v.reset} onChange={s('reset')} /></div>
          <label className="sm:col-span-2 flex items-center gap-2 font-semibold"><input type="checkbox" checked={v.active} onChange={(e) => setV((o) => ({ ...o, active: e.target.checked }))} className="w-5 h-5" /> Active (can log in and take rides)</label>
          <div className="sm:col-span-2"><ErrorText msg={err} /></div>
          <Button type="submit">SAVE</Button>
          <Button kind="ghost" onClick={onClose}>Cancel</Button>
        </form>
      </Card>
    </div>
  );
}

function Fares() {
  const [f, setF] = useState<Fare | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<{ fare: Fare }>('/admin/fare').then((r) => setF(r.fare)).catch(() => {}); }, []);
  if (!f) return <Card className="p-6 text-gray-500">Loading…</Card>;
  const num = (k: keyof Fare) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value === '' ? ('' as unknown as number) : Number(e.target.value) });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null);
    try {
      const r = await api<{ fare: Fare }>('/admin/fare', { method: 'PUT', body: {
        base_fare: Number(f.base_fare), min_fare: Number(f.min_fare), per_km: Number(f.per_km), waiting_per_min: Number(f.waiting_per_min),
        free_wait_minutes: Math.round(Number(f.free_wait_minutes)), additional_charge: Number(f.additional_charge), additional_label: f.additional_label || '' } });
      setF(r.fare); setMsg('Saved. New bookings use these prices immediately.');
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  };
  const example = (km: number) => Math.round(Math.max(Number(f.min_fare), Number(f.base_fare) + Number(f.per_km) * km) + Number(f.additional_charge || 0));
  return (
    <Card className="p-4 sm:p-6 max-w-2xl">
      <form onSubmit={save} className="grid sm:grid-cols-2 gap-3">
        <Field label="Base fare (₹)" type="number" min={0} step="0.5" value={f.base_fare} onChange={num('base_fare')} required />
        <Field label="Minimum fare (₹)" type="number" min={0} step="0.5" value={f.min_fare} onChange={num('min_fare')} required />
        <Field label="Per kilometre (₹)" type="number" min={0} step="0.5" value={f.per_km} onChange={num('per_km')} required />
        <Field label="Waiting charge per minute (₹)" type="number" min={0} step="0.5" value={f.waiting_per_min} onChange={num('waiting_per_min')} required />
        <Field label="Free waiting minutes" type="number" min={0} step="1" value={f.free_wait_minutes} onChange={num('free_wait_minutes')} required />
        <Field label="Additional charge (₹, optional)" type="number" min={0} step="0.5" value={f.additional_charge} onChange={num('additional_charge')} />
        <div className="sm:col-span-2"><Field label="Additional charge name (e.g. Night charge)" value={f.additional_label} onChange={(e) => setF({ ...f, additional_label: e.target.value })} /></div>
        <div className="sm:col-span-2 rounded-2xl bg-gray-50 p-3 text-sm">
          <p className="font-bold">Fare = max(minimum, base + per km × distance) + additional charge</p>
          <p className="text-gray-600">Examples: 2 km → {rupees(example(2))} · 5 km → {rupees(example(5))} · 10 km → {rupees(example(10))}. Waiting charge is added at the end of the ride.</p>
        </div>
        <div className="sm:col-span-2 space-y-2"><ErrorText msg={err} />{msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}</div>
        <Button type="submit" kind="dark">SAVE PRICES</Button>
      </form>
    </Card>
  );
}

function ServiceArea() {
  const [a, setA] = useState<Area | null>(null);
  const [center, setCenter] = useState<LatLng | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ area: Area; center: LatLng }>('/admin/service-area').then((r) => { setA(r.area); setCenter(r.center); }).catch(() => setErr('Could not load the service area.'));
  }, []);
  if (!a) return <Card className="p-6 text-gray-500">{err || 'Loading…'}</Card>;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null);
    try {
      const r = await api<{ area: Area }>('/admin/service-area', { method: 'PUT', body: { mode: a.mode, radius_km: Number(a.radius_km), max_trip_km: Number(a.max_trip_km), search_radius_km: Number(a.search_radius_km) } });
      setA(r.area);
      setMsg(r.area.mode === 'india' ? 'Saved. Bookings are open anywhere in India.' : `Saved. Bookings are open within ${r.area.radius_km} km of Yellapur.`);
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  };
  const opt = (mode: Area['mode'], title: string, sub: string) => (
    <label className={`flex gap-3 items-start rounded-2xl border-2 p-3 cursor-pointer ${a.mode === mode ? 'border-ink bg-ylp/20' : 'border-gray-200'}`}>
      <input type="radio" name="mode" className="mt-1" checked={a.mode === mode} onChange={() => setA({ ...a, mode })} />
      <span><span className="block font-bold">{title}</span><span className="block text-sm text-gray-600">{sub}</span></span>
    </label>
  );
  const pins: Pin[] = center ? [{ id: 'c', lat: center.lat, lng: center.lng, kind: 'pickup', title: 'Yellapur' }] : [];
  return (
    <Card className="p-4 sm:p-6 max-w-2xl">
      <form onSubmit={save} className="space-y-3">
        <p className="text-sm text-gray-600">Choose where customers can book. Pickup and destination must both be inside the area.</p>
        {opt('india', 'All over India', 'Any pickup and destination in India.')}
        {opt('radius', 'Around Yellapur', 'Only within a distance you choose, measured from the centre of Yellapur.')}
        {a.mode === 'radius' && (
          <div className="rounded-2xl bg-gray-50 p-3 space-y-2">
            <Field label="Radius from Yellapur (km)" type="number" min={1} max={3500} step="1" value={a.radius_km} onChange={(e) => setA({ ...a, radius_km: e.target.value === '' ? ('' as unknown as number) : Number(e.target.value) })} required />
            <div className="flex flex-wrap gap-2">
              {[5, 12, 25, 50, 100, 200].map((k) => (
                <button type="button" key={k} onClick={() => setA({ ...a, radius_km: k })} className={`rounded-full px-3 py-1 text-sm font-bold cursor-pointer ${Number(a.radius_km) === k ? 'bg-ink text-white' : 'bg-white border border-gray-200'}`}>{k} km</button>
              ))}
            </div>
          </div>
        )}
        <Field label="Place search: only show places within (km) of the pickup" type="number" min={1} max={3500} step="1" value={a.search_radius_km} onChange={(e) => setA({ ...a, search_radius_km: e.target.value === '' ? ('' as unknown as number) : Number(e.target.value) })} required />
        <p className="text-xs text-gray-500 -mt-1">With a Yellapur pickup and 20 km, customers only see Yellapur places, never Hubli or Bengaluru.</p>
        <Field label="Longest trip allowed (km)" type="number" min={1} max={4000} step="1" value={a.max_trip_km} onChange={(e) => setA({ ...a, max_trip_km: e.target.value === '' ? ('' as unknown as number) : Number(e.target.value) })} required />
        {center && a.mode === 'radius' && (
          <div className="h-56 rounded-2xl overflow-hidden"><MapView center={center} zoom={10} pins={pins} circle={{ center, radiusKm: Number(a.radius_km) || 0 }} /></div>
        )}
        <div className="space-y-2"><ErrorText msg={err} />{msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}</div>
        <Button type="submit" kind="dark">SAVE SERVICE AREA</Button>
      </form>
    </Card>
  );
}

type PlaceStats = { total: number; radius_km: number; running: boolean;
  last: { started_at: string; finished_at: string | null; ok: boolean; total: number | null; error: string | null } | null;
  by_kind?: Record<string, number>;
  last_ok: { finished_at: string; total: number; by_kind: Record<string, number>; source: string } | null };

const KIND_NAMES: Record<string, string> = {
  highway: 'Roads & streets', building: 'Buildings', amenity: 'Services (schools, hospitals, temples, banks…)', shop: 'Shops',
  place: 'Villages, hamlets & areas', addr: 'House numbers / addresses', landuse: 'Land areas', natural: 'Natural features', waterway: 'Rivers & streams',
  tourism: 'Tourism', leisure: 'Leisure & parks', office: 'Offices', healthcare: 'Healthcare', boundary: 'Boundaries',
  railway: 'Railway', public_transport: 'Bus stops & transport', historic: 'Historic', man_made: 'Man-made', craft: 'Crafts', custom: 'Added by you (grounds, crosses, lanes…)', business: 'Shops & businesses (Overture Maps)', other: 'Other',
};

type MyPlace = { id: string; name: string; type: string; address: string; lat: number; lng: number };
const TYPE_LABEL: Record<string, string> = { ground: 'Ground', road: 'Road', cross: 'Cross', area: 'Area / colony', shop: 'Shop', school: 'School', college: 'College', temple: 'Temple / mosque / church', hospital: 'Hospital / clinic', bank: 'Bank / ATM', office: 'Office', landmark: 'Landmark', other: 'Other' };

function MyPlaces() {
  const [list, setList] = useState<MyPlace[]>([]);
  const [center, setCenter] = useState<LatLng | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('ground');
  const [address, setAddress] = useState('');
  const [pt, setPt] = useState<LatLng | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<{ places: MyPlace[] }>('/admin/custom-places').then((r) => setList(r.places)).catch(() => setErr('Could not load your places.')), []);
  useEffect(() => { load(); api<{ center: LatLng }>('/admin/service-area').then((r) => setCenter(r.center)).catch(() => {}); }, [load]);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null); setErr(null);
    if (!pt) { setErr('Tap the map to mark where the place is.'); return; }
    setBusy(true);
    try {
      await api('/admin/custom-places', { method: 'POST', body: { name, type, address, lat: pt.lat, lng: pt.lng } });
      setMsg(`Saved "${name}". Customers can search it now.`); setName(''); setAddress(''); setPt(null); load();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); } finally { setBusy(false); }
  };
  const remove = async (p: MyPlace) => {
    setMsg(null); setErr(null);
    try { await api(`/admin/custom-places/${p.id}`, { method: 'DELETE' }); setMsg(`Removed "${p.name}".`); load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not remove.'); }
  };
  const pins: Pin[] = [
    ...list.map((p) => ({ id: 'p' + p.id, kind: 'place' as const, lat: p.lat, lng: p.lng, title: p.name })),
    ...(pt ? [{ id: 'new', kind: 'drop' as const, draggable: true, lat: pt.lat, lng: pt.lng, label: name || 'New place' }] : []),
  ];
  return (
    <Card className="p-4 sm:p-6 max-w-2xl space-y-3">
      <div>
        <p className="text-[11px] font-black text-gray-500 tracking-wider">ADD YOUR OWN PLACES</p>
        <p className="text-sm text-gray-600">Grounds, cross roads, lanes, colonies and shops that are not on any map. Type the name, tap the spot on the map, save.</p>
      </div>
      <form onSubmit={add} className="space-y-3">
        <Field label="Place name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. MES Ground, 10th Cross, Kalammanagar" required minLength={2} maxLength={120} />
        <label className="block">
          <span className="block text-xs font-bold text-gray-600 mb-1">Type</span>
          <select value={type} onChange={(e) => setType(e.target.value)} className="w-full rounded-xl border-2 border-gray-200 px-3 py-3 font-semibold">
            {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <Field label="Area / nearby (optional)" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. near Bus Stand, Yellapur" maxLength={200} />
        <div className="h-72 rounded-2xl overflow-hidden border border-gray-200">
          {center && <MapView center={center} zoom={15} pins={pins} onMapClick={setPt} onPinDrag={(id, p) => { if (id === 'new') setPt(p); }} />}
        </div>
        <p className="text-xs text-gray-500">{pt ? `Marked at ${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}. Tap again to move it.` : 'Tap the map where the place is.'}</p>
        <ErrorText msg={err} />
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'SAVING…' : 'SAVE PLACE'}</Button>
      </form>
      {list.length > 0 && (
        <div>
          <p className="text-xs font-black text-gray-500 mb-1">YOUR PLACES ({list.length})</p>
          <ul className="divide-y divide-gray-100 text-sm">
            {list.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <span><b>{p.name}</b> <span className="text-gray-500">· {TYPE_LABEL[p.type] || p.type}{p.address ? ` · ${p.address}` : ''}</span></span>
                <button type="button" onClick={() => remove(p)} className="text-red-600 font-bold text-xs shrink-0">REMOVE</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function MapPlaces() {
  const [s, setS] = useState<PlaceStats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api<PlaceStats>('/admin/places').then(setS).catch(() => setErr('Could not load the place count.')), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!s?.running) return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [s?.running, load]);
  const refresh = async () => { setErr(null); try { await api('/admin/places/sync', { method: 'POST' }); setS((x) => (x ? { ...x, running: true } : x)); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not start.'); } };
  if (!s) return <Card className="p-6 text-gray-500">{err || 'Loading…'}</Card>;
  const kinds = Object.entries(s.by_kind ?? s.last_ok?.by_kind ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <Card className="p-4 sm:p-6 max-w-2xl space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-black text-gray-500 tracking-wider">MAP PLACES FOR SEARCH</p>
          <p className="text-3xl font-black tabular-nums">{s.total.toLocaleString('en-IN')}</p>
          <p className="text-sm text-gray-600">places within {s.radius_km} km of Yellapur (OpenStreetMap, Overture Maps and places you added)</p>
        </div>
        <Button kind="dark" className="!w-auto px-4" disabled={s.running} onClick={refresh}>{s.running ? 'DOWNLOADING…' : 'REFRESH NOW'}</Button>
      </div>
      {s.running && <p className="text-sm text-amber-700 font-semibold">Downloading from OpenStreetMap. This can take a few minutes when the servers are busy.</p>}
      {s.last && !s.last.ok && s.last.finished_at && !s.running && <p className="text-sm text-red-700">Last try failed: {s.last.error}. It retries on its own.</p>}
      {s.last_ok && <p className="text-xs text-gray-500">Updated {new Date(s.last_ok.finished_at).toLocaleString()} from {s.last_ok.source}. Refreshes every week.</p>}
      {s.total > 0 && <a href="/api/admin/places.csv" download className="inline-block rounded-full border-2 border-ink px-4 py-2 text-sm font-black">⬇ DOWNLOAD FULL LIST (EXCEL / CSV)</a>}
      {kinds.length > 0 && (
        <ul className="grid sm:grid-cols-2 gap-x-4 text-sm">
          {kinds.map(([k, n]) => <li key={k} className="flex justify-between border-b border-gray-100 py-1"><span>{KIND_NAMES[k] || k}</span><b className="tabular-nums">{n.toLocaleString('en-IN')}</b></li>)}
        </ul>
      )}
      <ErrorText msg={err} />
    </Card>
  );
}

type AccessUser = { id: number; username: string; label: string; active: boolean; created_at: string; last_login_at: string | null };
function AppLock() {
  const [locked, setLocked] = useState<boolean | null>(null);
  const [users, setUsers] = useState<AccessUser[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [label, setLabel] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<{ locked: boolean; users: AccessUser[] }>('/admin/app-lock').then((r) => { setLocked(r.locked); setUsers(r.users); }).catch(() => setErr('Could not load.')); }, []);
  const run = async (fn: () => Promise<void>, ok: string) => { setMsg(null); setErr(null); try { await fn(); setMsg(ok); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Something went wrong.'); } };
  const toggle = (v: boolean) => run(async () => { setLocked((await api<{ locked: boolean }>('/admin/app-lock', { method: 'PUT', body: { locked: v } })).locked); }, v ? 'Locked. Customers now see "Coming soon".' : 'Unlocked. Everyone can book again.');
  const add = (e: React.FormEvent) => { e.preventDefault(); run(async () => { setUsers((await api<{ users: AccessUser[] }>('/admin/access-users', { body: { username, password, label } })).users); setUsername(''); setPassword(''); setLabel(''); }, `ID "${username.toLowerCase()}" can now open YLP TAXI.`); };
  const setActive = (u: AccessUser) => run(async () => { setUsers((await api<{ users: AccessUser[] }>(`/admin/access-users/${u.id}`, { method: 'PUT', body: { active: !u.active } })).users); }, u.active ? `"${u.username}" is switched off.` : `"${u.username}" is switched on.`);
  const remove = (u: AccessUser) => run(async () => { setUsers((await api<{ users: AccessUser[] }>(`/admin/access-users/${u.id}`, { method: 'DELETE' })).users); }, `"${u.username}" removed.`);
  if (locked == null) return <Card className="p-6 text-gray-500">{err || 'Loading…'}</Card>;
  return (
    <div className="space-y-4 max-w-2xl">
      <Card className="p-4 sm:p-6 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-black text-gray-500 tracking-wider">LOCK YLP TAXI</p>
            <p className="font-black text-lg">{locked ? '🔒 Locked: customers see "Coming soon"' : '🟢 Open: everyone can book'}</p>
            <p className="text-sm text-gray-600">When locked, only the IDs below can open the app (button "Login with ID" at the top). Riders and admin are not affected.</p>
          </div>
          <Toggle on={locked} onChange={toggle} label="Lock YLP TAXI" />
        </div>
      </Card>
      <Card className="p-4 sm:p-6 space-y-3">
        <p className="text-[11px] font-black text-gray-500 tracking-wider">IDS THAT CAN OPEN THE APP WHILE LOCKED</p>
        <form onSubmit={add} className="grid sm:grid-cols-3 gap-2 items-end">
          <Field label="ID" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. ravi" required minLength={3} maxLength={40} autoComplete="off" />
          <Field label="Password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="6+ characters" required minLength={6} maxLength={128} autoComplete="new-password" />
          <Field label="Name (optional)" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="who it is for" maxLength={80} />
          <div className="sm:col-span-3"><Button type="submit">ADD ID</Button></div>
        </form>
        <ErrorText msg={err} />
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
        {users.length === 0 ? <p className="text-sm text-gray-500">No IDs yet.</p> : (
          <ul className="divide-y divide-gray-100 text-sm">
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <b className={u.active ? '' : 'line-through text-gray-400'}>{u.username}</b>{u.label ? <span className="text-gray-500"> · {u.label}</span> : null}
                  <span className="block text-xs text-gray-500">{u.last_login_at ? `Last used ${new Date(u.last_login_at).toLocaleString()}` : 'Not used yet'}</span>
                </span>
                <span className="flex gap-3 shrink-0">
                  <button type="button" onClick={() => setActive(u)} className="text-xs font-bold underline cursor-pointer">{u.active ? 'SWITCH OFF' : 'SWITCH ON'}</button>
                  <button type="button" onClick={() => remove(u)} className="text-xs font-bold text-red-600 cursor-pointer">REMOVE</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer ${on ? 'bg-green-600' : 'bg-gray-300'}`}>
      <span className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-7' : 'translate-x-1'}`} />
    </button>
  );
}

function RideRules() {
  const [r, setR] = useState<Rules | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<{ rules: Rules }>('/admin/ride-rules').then((x) => setR(x.rules)).catch(() => setErr('Could not load the ride rules.')); }, []);
  if (!r) return <Card className="p-6 text-gray-500">{err || 'Loading…'}</Card>;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null); setErr(null);
    try {
      const x = await api<{ rules: Rules }>('/admin/ride-rules', { method: 'PUT', body: {
        otp_required: r.otp_required, otp_near_required: r.otp_near_required, otp_near_m: Math.round(Number(r.otp_near_m)),
        complete_near_required: r.complete_near_required, complete_near_m: Math.round(Number(r.complete_near_m)) } });
      setR(x.rules); setMsg('Saved. Rides use these rules straight away.');
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  };
  const metres = (k: 'otp_near_m' | 'complete_near_m') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setR({ ...r, [k]: e.target.value === '' ? ('' as unknown as number) : Number(e.target.value) });
  const row = (title: string, sub: string, onKey: 'otp_near_required' | 'complete_near_required', mKey: 'otp_near_m' | 'complete_near_m', mLabel: string) => (
    <div className={`rounded-2xl border-2 p-4 space-y-3 ${r[onKey] ? 'border-ink' : 'border-gray-200'}`}>
      <div className="flex items-start justify-between gap-3">
        <div><p className="font-bold">{title}</p><p className="text-sm text-gray-600">{sub}</p></div>
        <Toggle on={r[onKey]} onChange={(v) => setR({ ...r, [onKey]: v })} label={title} />
      </div>
      <p className={`text-xs font-black ${r[onKey] ? 'text-green-700' : 'text-gray-500'}`}>{r[onKey] ? 'ON' : 'OFF: the driver can do this from anywhere'}</p>
      {r[onKey] && <Field label={mLabel} type="number" min={50} max={50000} step="10" value={r[mKey]} onChange={metres(mKey)} required />}
    </div>
  );
  return (
    <Card className="p-4 sm:p-6 max-w-2xl">
      <form onSubmit={save} className="space-y-3">
        <p className="text-sm text-gray-600">Location checks on the driver. Switch them off if GPS is unreliable or for testing.</p>
        <div className="rounded-2xl border border-gray-200 p-4 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div><p className="font-bold">Ask for the customer's code</p><p className="text-sm text-gray-600">The driver must type the customer's 4-digit code to start the ride.</p></div>
            <Toggle on={r.otp_required} onChange={(v) => setR({ ...r, otp_required: v })} label="Ask for the customer's code" />
          </div>
          <p className={`text-xs font-black ${r.otp_required ? 'text-green-700' : 'text-gray-500'}`}>{r.otp_required ? 'ON' : 'OFF: the driver taps START RIDE'}</p>
        </div>
        {row('OTP only near the customer', 'The driver can start the ride only when close to the pickup point.', 'otp_near_required', 'otp_near_m', 'How close to the pickup (metres)')}
        {row('Complete ride only near the destination', 'The driver can press COMPLETE RIDE only when close to the drop point.', 'complete_near_required', 'complete_near_m', 'How close to the destination (metres)')}
        <div className="space-y-2"><ErrorText msg={err} />{msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}</div>
        <Button type="submit" kind="dark">SAVE RIDE RULES</Button>
      </form>
    </Card>
  );
}

function Audit() {
  const [rows, setRows] = useState<{ id: number; action: string; target_type: string; target_id: string; details: Record<string, unknown>; created_at: string; actor: string | null }[]>([]);
  useEffect(() => { api('/admin/audit').then((r: any) => setRows(r.logs)).catch(() => {}); }, []);
  return (
    <Card className="p-4 text-sm">
      {rows.length === 0 && <p className="text-gray-500">No admin actions yet.</p>}
      <ul className="divide-y divide-gray-100">
        {rows.map((r) => (
          <li key={r.id} className="py-2">
            <span className="text-gray-500 tabular-nums">{new Date(r.created_at).toLocaleString()}</span> · <b>{r.action}</b> {r.target_type ? `${r.target_type} ${r.target_id}` : ''} · {r.actor || 'system'}
            <span className="block text-xs text-gray-500 truncate">{JSON.stringify(r.details)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
