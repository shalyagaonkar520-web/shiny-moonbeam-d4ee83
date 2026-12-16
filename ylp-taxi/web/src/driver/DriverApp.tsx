import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, kmBetween, googleNavUrl, startNavigation, rupees, type Booking, type LatLng } from '../api';
import { getSocket } from '../socket';
import StaffAuth, { type StaffUser } from '../common/StaffAuth';
import MapView, { type Pin } from '../common/MapView';
import { Button, Card, ErrorText, Logo, StatusBadge } from '../common/ui';
import { Contact, Meter, etaMin, followLine } from '../common/ride';
import { askNotificationPermission, startAlarm, stopAlarm, systemNotify, unlockAudio } from './alert';

type Offer = Pick<Booking, 'id' | 'code' | 'status' | 'pickup' | 'drop' | 'distance_km' | 'duration_min' | 'fare' | 'expires_at'>;
type State = {
  driver: { name: string; email: string; phone: string; vehicle: { type: string; make_model: string; plate: string; color: string } | null; is_online: boolean; location: (LatLng & { at: string }) | null };
  active: Booking | null;
  next: Booking[]; // accepted already, to do after the current ride
  requests: Offer[];
  history: { code: string; status: string; pickup_address: string; drop_address: string; distance_km: number; fare: number; final_fare: number | null; completed_at: string | null; created_at: string }[];
};

const FINISHED = ['COMPLETED', 'CANCELLED', 'DRIVER_SEARCHING', 'NO_DRIVER_AVAILABLE'];
/** Put one changed ride in its place: the ride under way first, then the next ones as they were accepted. */
function withRide(st: State, b: Booking): State {
  const all = [st.active, ...st.next].filter((r): r is Booking => !!r && r.id !== b.id);
  if (!FINISHED.includes(b.status)) all.push(b);
  const waiting = (r: Booking) => (r.status === 'DRIVER_ACCEPTED' ? 1 : 0);
  all.sort((x, y) => waiting(x) - waiting(y) || new Date(x.accepted_at || 0).getTime() - new Date(y.accepted_at || 0).getTime());
  return { ...st, active: all[0] ?? null, next: all.slice(1), requests: st.requests.filter((r) => r.id !== b.id) };
}
const withoutRide = (st: State, id: string): State => {
  const all = [st.active, ...st.next].filter((r): r is Booking => !!r && r.id !== id);
  return { ...st, active: all[0] ?? null, next: all.slice(1), requests: st.requests.filter((r) => r.id !== id) };
};

/** Present when this page runs inside the Minto Android app: it tracks the ride with the phone's GPS
 *  even with the screen off or another app open, and sends readings it took while offline later. */
type NativeRider = { startRideTracking: (rideId: string) => void; stopRideTracking: () => void; isTracking: () => boolean };
const nativeRider = (): NativeRider | null => {
  const n = (window as unknown as { MintoRider?: NativeRider }).MintoRider;
  return n && typeof n.startRideTracking === 'function' ? n : null;
};

export default function DriverApp() {
  return (
    <StaffAuth role="driver" title="Driver login">
      {(user, logout) => <Dashboard user={user} logout={logout} />}
    </StaffAuth>
  );
}

function Dashboard({ user, logout }: { user: StaffUser; logout: () => void }) {
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<(LatLng & { acc?: number }) | null>(null);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const [cfg, setCfg] = useState<{ center: LatLng; tileUrl: string; testMode: boolean } | null>(null);
  const [rideDone, setRideDone] = useState<Booking | null>(null);

  const load = useCallback(async () => {
    try { setSt(await api<State>('/driver/state')); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not load.'); }
  }, []);

  useEffect(() => { load(); api('/config').then(setCfg).catch(() => {}); }, [load]);

  // ---- realtime ----
  useEffect(() => {
    const s = getSocket();
    const onNew = (o: Offer) => setSt((cur) => (cur && !dropped.current.has(o.id) && cur.driver.is_online && !cur.requests.some((r) => r.id === o.id) ? { ...cur, requests: [...cur.requests, o] } : cur));
    const onGone = (p: { id: string }) => setSt((cur) => (cur ? { ...cur, requests: cur.requests.filter((r) => r.id !== p.id) } : cur));
    const onUpdate = (b: Booking) => setSt((cur) => {
      if (!cur) return cur;
      if (b.status === 'CANCELLED' && [cur.active, ...cur.next].some((r) => r?.id === b.id)) setErr(`Ride #${b.code} was cancelled.`);
      return withRide(cur, b);
    });
    const onConnect = () => load(); // catch up on anything missed while disconnected
    const onLoc = (p: { travelled_km?: number }) => { if (typeof p.travelled_km === 'number') setTravelled(p.travelled_km); };
    s.on('driver:location', onLoc);
    s.on('ride:new', onNew); s.on('ride:gone', onGone); s.on('booking:update', onUpdate); s.on('connect', onConnect);
    return () => { s.off('driver:location', onLoc); s.off('ride:new', onNew); s.off('ride:gone', onGone); s.off('booking:update', onUpdate); s.off('connect', onConnect); };
  }, [load]);

  // Drop requests that have timed out.
  useEffect(() => {
    const t = setInterval(() => setSt((cur) => (cur && cur.requests.some((r) => r.expires_at && new Date(r.expires_at) < new Date())
      ? { ...cur, requests: cur.requests.filter((r) => !r.expires_at || new Date(r.expires_at) >= new Date()) } : cur)), 2000);
    return () => clearInterval(t);
  }, []);

  // ---- GPS: while online, send position every few seconds (or when moved) ----
  const online = !!st?.driver.is_online;
  const lastSent = useRef<{ p: LatLng; t: number } | null>(null);
  const [travelled, setTravelled] = useState<number | null>(null);
  const rideActive = useRef(false);
  rideActive.current = !!st?.active;
  // Hand the ride to the Android app's background tracker while a ride is on, and stop it after.
  const activeId = st?.active?.id ?? null;
  useEffect(() => { setTravelled(null); }, [activeId]); // the next ride starts its own meter
  useEffect(() => {
    const n = nativeRider();
    if (!n) return;
    try { if (activeId) n.startRideTracking(String(activeId)); else n.stopRideTracking(); } catch { /* old app build */ }
  }, [activeId]);
  useEffect(() => {
    if (!online && !st?.active) return;
    if (!navigator.geolocation) { setGeoErr('This phone has no location. Live tracking will not work.'); return; }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMe({ ...p, acc: pos.coords.accuracy });
        setGeoErr(null);
        // Inside the Android app the phone's own service sends ride readings (it keeps going in the background).
        const n = nativeRider();
        if (n && rideActive.current && n.isTracking()) return;
        const l = lastSent.current;
        if (!l || Date.now() - l.t > 3000 || kmBetween(l.p, p) > 0.01) {
          lastSent.current = { p, t: Date.now() };
          api<{ travelled_km?: number }>('/driver/location', { body: { ...p, accuracy: Math.round(pos.coords.accuracy || 0) } })
            .then((r) => { if (typeof r.travelled_km === 'number') setTravelled(r.travelled_km); })
            .catch(() => {});
        }
      },
      (e) => setGeoErr(e.code === e.PERMISSION_DENIED ? 'Location permission denied. Allow location so customers can track you.' : 'Waiting for GPS…'),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [online, !!st?.active]);

  // ---- alert while a request is waiting ----
  const pending = st && st.driver.is_online ? st.requests : [];

  // Keep the screen on during a ride: if the phone sleeps, the browser stops GPS and km are missed.
  const rideOn = !!st?.active;
  useEffect(() => {
    if (!rideOn || !('wakeLock' in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    const grab = async () => {
      try { if (!gone && document.visibilityState === 'visible') lock = await (navigator as unknown as { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen'); }
      catch { /* battery saver or not allowed: the ride still works */ }
    };
    grab();
    const onVis = () => { if (document.visibilityState === 'visible') grab(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { gone = true; document.removeEventListener('visibilitychange', onVis); lock?.release().catch(() => {}); };
  }, [rideOn]);
  // Free rider: ring until every request is answered. On a ride: ring a few seconds for each new one, then stay quiet.
  const rung = useRef(new Set<string>());
  useEffect(() => {
    const fresh = pending.filter((o) => !rung.current.has(o.id));
    fresh.forEach((o) => {
      rung.current.add(o.id);
      systemNotify('🛵 New YLP TAXI ride', `${o.pickup.address} → ${o.drop.address} · ${rupees(o.fare)}`);
    });
    let t: number | undefined;
    if (pending.length && (!rideOn || fresh.length)) {
      startAlarm();
      if (rideOn) t = window.setTimeout(stopAlarm, 6000);
    }
    return () => { clearTimeout(t); stopAlarm(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending.map((o) => o.id).join(), rideOn]);

  const toggle = async () => {
    if (!st) return;
    unlockAudio();
    await askNotificationPermission();
    setBusy(true); setErr(null);
    try {
      const r = await api<{ online: boolean; requests: Offer[] }>('/driver/online', { body: { online: !st.driver.is_online } });
      setSt({ ...st, driver: { ...st.driver, is_online: r.online }, requests: r.requests });
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not change status.'); }
    finally { setBusy(false); }
  };

  // Rides this rider dropped: never show them again as new requests.
  const dropped = useRef(new Set<string>());
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const dropRide = async (id: string, reason: string) => {
    setBusy(true); setErr(null);
    try {
      await api('/driver/bookings/' + id + '/cancel', { body: { reason } });
      dropped.current.add(id);
      setCancelling(null);
      setSt((c) => (c ? withoutRide(c, id) : c));
      setErr('Ride cancelled. It has been passed to other riders.');
      load();
    } catch (e) {
      setCancelling(null);
      setErr(e instanceof ApiError ? e.message : 'Could not cancel. Try again.');
      if (e instanceof ApiError && e.status === 409) load();
    } finally { setBusy(false); }
  };
  const act = async (path: string, body: object = {}) => {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ booking: Booking }>(path, { body });
      setSt((c) => (c ? withRide(c, r.booking) : c));
      if (r.booking.status === 'COMPLETED') { setRideDone(r.booking); window.scrollTo({ top: 0 }); load(); }
      else if (/\/(start|begin)$/.test(path)) setRideDone(null);
      return r.booking;
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Something went wrong.');
      if (e instanceof ApiError && (e.code === 'taken' || e.status === 409)) load();
      return null;
    } finally { setBusy(false); }
  };

  const accept = (o: Offer) => { stopAlarm(); return act(`/driver/bookings/${o.id}/accept`); };
  const reject = async (o: Offer) => {
    stopAlarm();
    setSt((c) => (c ? { ...c, requests: c.requests.filter((r) => r.id !== o.id) } : c));
    api(`/driver/bookings/${o.id}/reject`, { body: {} }).catch(() => {});
  };

  if (!st) return <div className="h-full grid place-items-center text-gray-500">{err || 'Loading…'}</div>;

  return (
    <div className="min-h-full bg-gray-50 pb-10">
      <header className="bg-ink text-white px-4 pt-3 pb-4 sticky top-0 z-[700]">
        <div className="flex items-center justify-between">
          <Logo dark />
          <button onClick={logout} className="text-xs text-gray-300 underline cursor-pointer">Log out</button>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-bold truncate">{st.driver.name || user.email}</p>
            <p className="text-xs text-gray-400 truncate">{st.driver.vehicle ? [st.driver.vehicle.type, st.driver.vehicle.make_model, st.driver.vehicle.plate].filter(Boolean).join(' · ') : 'No vehicle set'}</p>
          </div>
          <button onClick={toggle} disabled={busy || !!st.active} role="switch" aria-checked={online}
            className={`relative w-36 h-12 rounded-full font-black text-sm transition cursor-pointer disabled:opacity-60 ${online ? 'bg-green-500 text-white' : 'bg-gray-700 text-gray-200'}`}>
            <span className={`absolute top-1 w-10 h-10 rounded-full bg-white transition-all ${online ? 'left-[6.5rem]' : 'left-1'}`} />
            <span className={online ? 'pr-8' : 'pl-8'}>{online ? 'ONLINE' : 'OFFLINE'}</span>
          </button>
        </div>
        {st.active && pending.length > 0 && (
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="mt-3 w-full rounded-2xl bg-ylp text-ink py-2.5 font-black cursor-pointer">
            🛵 {pending.length} new request{pending.length > 1 ? 's' : ''} · TAP TO SEE
          </button>
        )}
      </header>

      <main className="p-3 space-y-3 max-w-xl mx-auto">
        <ErrorText msg={err} />

        <Card className="p-3 text-sm flex items-center gap-2">
          <span aria-hidden>📍</span>
          {me ? <span>Your location: <b>{me.lat.toFixed(5)}, {me.lng.toFixed(5)}</b>{me.acc ? <span className="text-gray-500"> (±{Math.round(me.acc)} m)</span> : null}</span>
            : <span className="text-gray-500">{geoErr || (online ? 'Getting GPS…' : 'Go online to share your location.')}</span>}
        </Card>

        {rideDone && (
          <Card className="p-5 text-center space-y-2">
            <p className="text-4xl" aria-hidden>🏁</p>
            <h2 className="text-xl font-black">Ride completed</h2>
            <p className="text-sm text-gray-500">#{rideDone.code}</p>
            <p className="text-3xl font-black">{rupees(rideDone.final_fare)}</p>
            <p className="text-sm text-gray-500">Collect this amount in cash or UPI.{rideDone.waiting_charge > 0 ? ` Includes ${rupees(rideDone.waiting_charge)} waiting charge.` : ''}</p>
            {rideDone.actual_distance_km != null && <p className="text-sm">Distance driven: <b>{rideDone.actual_distance_km.toFixed(2)} km</b> <span className="text-gray-500">(planned {rideDone.distance_km} km)</span></p>}
            <Button kind="dark" onClick={() => setRideDone(null)}>{st.active ? 'PAID · GO TO NEXT RIDE' : 'READY FOR NEXT RIDE'}</Button>
          </Card>
        )}

        {/* Every waiting request, also during a ride. */}
        {pending.length > 0 && (
          <p className="px-1 font-black" role="alert" aria-live="assertive">🛵 {pending.length === 1 ? 'NEW RIDE REQUEST' : `${pending.length} NEW RIDE REQUESTS`}</p>
        )}
        {pending.map((o) => (
          <RequestCard key={o.id} o={o} from={st.active && !st.active.quick ? st.active.drop : me} fromLabel={st.active && !st.active.quick ? 'FROM YOUR DROP' : 'TO PICKUP'}
            acceptLabel={st.active ? 'ACCEPT AS NEXT' : 'ACCEPT RIDE'} busy={busy} onAccept={() => accept(o)} onReject={() => reject(o)} />
        ))}

        {st.active && (
          <ActiveRide key={st.active.id} b={st.active} me={me} cfg={cfg} busy={busy} act={act} travelled={travelled ?? st.active.travelled_km ?? 0} onCancel={() => setCancelling(st.active)} />
        )}

        {st.next.length > 0 && <p className="px-1 pt-2 font-black">NEXT RIDES ({st.next.length})</p>}
        {st.next.map((r) => (
          <Card key={r.id} className="p-4 space-y-3">
            <div className="flex justify-between"><b>#{r.code} · {r.customer?.name}</b><b>{r.quick ? `₹${Number(r.fare_breakdown.per_km)}/km` : rupees(r.fare)}</b></div>
            <Stops pickup={r.pickup.address} drop={r.drop.address} />
            {r.customer && <Contact phone={r.customer.phone} who="customer" />}
            <button disabled={busy} onClick={() => setCancelling(r)} className="w-full text-sm font-bold text-red-700 underline py-1 cursor-pointer">Cancel this ride</button>
          </Card>
        ))}

        {!st.active && pending.length === 0 && (
          <Card className="p-6 text-center">
            <p className="text-4xl" aria-hidden>{online ? '📡' : '😴'}</p>
            <p className="font-black mt-2">{online ? 'Waiting for ride requests…' : 'You are offline'}</p>
            <p className="text-sm text-gray-500">{online ? 'Keep this screen open. New rides ring and flash here.' : 'Go online to receive rides.'}</p>
          </Card>
        )}

        {!st.active && st.history.length > 0 && <p className="px-1 pt-2 font-black">PAST RIDES</p>}
        {!st.active && st.history.map((h) => (
          <Card key={h.code} className="p-3 text-sm">
            <div className="flex justify-between items-center"><b>#{h.code}</b><StatusBadge s={h.status} /></div>
            <p className="truncate">{h.pickup_address} → {h.drop_address}</p>
            <p className="text-gray-500">{new Date(h.completed_at || h.created_at).toLocaleString()} · {rupees(h.final_fare ?? h.fare)}</p>
          </Card>
        ))}

        {cancelling && (
          <div className="fixed inset-0 z-[1200] bg-black/50 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Cancel this ride">
            <div className="w-full max-w-md bg-white rounded-3xl p-5 space-y-2">
              <h2 className="text-xl font-black">Cancel ride #{cancelling.code}?</h2>
              <p className="text-sm text-gray-500">The customer keeps their booking. It goes to the other riders straight away.</p>
              {['Customer not reachable', 'Customer asked me to cancel', 'Scooter problem', 'Pickup is too far', 'Personal emergency'].map((r) => (
                <button key={r} disabled={busy} onClick={() => dropRide(cancelling.id, r)}
                  className="w-full text-left rounded-2xl border-2 border-gray-200 px-4 py-3 font-bold cursor-pointer active:bg-gray-50">{r}</button>
              ))}
              <button disabled={busy} onClick={() => setCancelling(null)} className="w-full rounded-2xl bg-ink text-white py-3 font-black cursor-pointer">KEEP THE RIDE</button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Stops({ pickup, drop }: { pickup: string; drop: string }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="flex gap-2"><span className="w-3 h-3 mt-1 rounded-full bg-green-600 shrink-0" /><span><span className="block text-[11px] font-bold text-gray-500">PICKUP</span><b>{pickup}</b></span></p>
      <p className="flex gap-2"><span className="w-3 h-3 mt-1 rounded-sm bg-red-600 shrink-0" /><span><span className="block text-[11px] font-bold text-gray-500">DESTINATION</span><b>{drop}</b></span></p>
    </div>
  );
}

function RequestCard({ o, from, fromLabel, acceptLabel, busy, onAccept, onReject }: { o: Offer; from: LatLng | null; fromLabel: string; acceptLabel: string; busy: boolean; onAccept: () => void; onReject: () => void }) {
  return (
    <div className="ylp-flash rounded-3xl p-1">
      <div className="bg-white rounded-[1.3rem] p-4 space-y-3">
        <div className="flex items-center justify-between"><p className="font-black text-lg">#{o.code}</p><Countdown until={o.expires_at} /></div>
        <Stops pickup={o.pickup.address} drop={o.drop.address} />
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">TRIP</p><p className="font-black">{o.distance_km} km</p></div>
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">{fromLabel}</p><p className="font-black">{from ? `${(kmBetween(from, o.pickup) * 1.3).toFixed(1)} km` : '–'}</p></div>
          <div className="rounded-2xl bg-ylp py-2"><p className="text-[11px] font-bold text-ink/70">FARE</p><p className="font-black">{rupees(o.fare)}</p></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button kind="ghost" onClick={onReject} disabled={busy}>REJECT RIDE</Button>
          <Button kind="success" onClick={onAccept} disabled={busy}>{acceptLabel}</Button>
        </div>
      </div>
    </div>
  );
}

function Countdown({ until }: { until: string | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!until) return null;
  const s = Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
  return <span className="text-sm font-black tabular-nums bg-ink text-white rounded-full px-2 py-0.5">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

function ActiveRide({ b, me, cfg, busy, act, travelled, onCancel }: { b: Booking; me: LatLng | null; cfg: { center: LatLng; tileUrl: string } | null; busy: boolean; act: (path: string, body?: object) => Promise<Booking | null>; travelled: number; onCancel: () => void }) {
  const [otp, setOtp] = useState('');
  const [line, setLine] = useState<[number, number][] | null>(null);
  const toPickup = ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING'].includes(b.status);
  const target = toPickup ? b.pickup : b.drop;

  const lastFrom = useRef<LatLng | null>(null);
  useEffect(() => {
    const from = me ?? (toPickup ? null : b.pickup);
    if (!from) { setLine(null); return; }
    if (lastFrom.current && line && kmBetween(lastFrom.current, from) < 0.15 && followLine(line, from).off < 0.06) return;
    lastFrom.current = from;
    api<{ geometry: [number, number][] }>('/route', { body: { pickup: { lat: from.lat, lng: from.lng }, drop: { lat: target.lat, lng: target.lng } } })
      .then((r) => setLine(r.geometry)).catch(() => setLine([[from.lat, from.lng], [target.lat, target.lng]]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.status, me?.lat, me?.lng]);

  const pins: Pin[] = useMemo(() => {
    const p: Pin[] = [];
    if (toPickup) p.push({ id: 'pickup', kind: 'pickup', lat: b.pickup.lat, lng: b.pickup.lng });
    p.push({ id: 'drop', kind: 'drop', lat: b.drop.lat, lng: b.drop.lng });
    if (me) p.push({ id: 'me', kind: 'driver', lat: me.lat, lng: me.lng });
    return p;
  }, [b, me, toPickup]);

  const followed = useMemo(() => followLine(line, me), [line, me?.lat, me?.lng]);
  const dist = followed.km ?? (me ? Math.round(kmBetween(me, target) * 1.3 * 10) / 10 : null);
  const eta = etaMin(dist);
  const [fit, setFit] = useState(0);
  useEffect(() => setFit((f) => f + 1), [b.status, !!me]);

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        <div className="h-72 isolate">
          <MapView center={me ?? b.pickup ?? cfg?.center} zoom={15} tileUrl={cfg?.tileUrl} pins={pins} route={followed.line} routeColor="#2563eb" fitKey={fit} />
        </div>
      </Card>
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between"><b>#{b.code}</b><StatusBadge s={b.status} /></div>
        {b.customer && (
          <div className="space-y-2">
            <div><p className="text-[11px] font-bold text-gray-500">CUSTOMER</p><p className="font-black text-lg truncate">{b.customer.name}</p></div>
            <Contact phone={b.customer.phone} who="customer" />
          </div>
        )}
        <div className="space-y-2 text-sm">
          <p className="flex gap-2"><span className="w-3 h-3 mt-1 rounded-full bg-green-600 shrink-0" /><span><span className="block text-[11px] font-bold text-gray-500">PICKUP</span><b>{b.pickup.address}</b></span></p>
          <p className="flex gap-2"><span className="w-3 h-3 mt-1 rounded-sm bg-red-600 shrink-0" /><span><span className="block text-[11px] font-bold text-gray-500">DESTINATION</span><b>{b.drop.address}</b></span></p>
        </div>
        {b.quick && !toPickup && <p className="rounded-2xl bg-ylp/30 border-2 border-ylp p-3 text-center font-black">⚡ QUICK RIDE: ask the customer where to go</p>}
        {!(b.quick && !toPickup) && <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">{toPickup ? 'TO CUSTOMER' : 'TO DROP'}</p><p className="font-black">{dist != null ? `${dist} km` : '–'}</p></div>
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">ETA</p><p className="font-black">{eta != null ? `${eta} min` : '–'}</p></div>
          <div className="rounded-2xl bg-ylp py-2"><p className="text-[11px] font-bold text-ink/70">FARE</p><p className="font-black">{b.quick ? `₹${Number(b.fare_breakdown.per_km)}/km` : rupees(b.fare)}</p></div>
        </div>}

        {!(b.quick && !toPickup) && <a href={googleNavUrl(target)} target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); startNavigation(target); }}
          className="block text-center rounded-2xl border-2 border-ink py-3 font-black">🧭 GOOGLE MAPS · TO {toPickup ? 'PICKUP' : 'DESTINATION'}</a>}

        {toPickup && !b.otp_required && (
          <div className="space-y-1">
            <Button kind="success" disabled={busy} onClick={() => act(`/driver/bookings/${b.id}/begin`)}>START RIDE</Button>
            <p className="text-xs text-center text-gray-500">Tap when the customer is on the scooter. Km and ₹ start counting.</p>
          </div>
        )}
        {b.otp_required && b.status === 'DRIVER_ACCEPTED' && <Button kind="dark" disabled={busy} onClick={() => act(`/driver/bookings/${b.id}/start`)}>START TO PICKUP</Button>}

        {b.otp_required && b.status === 'DRIVER_ARRIVING' && (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); act(`/driver/bookings/${b.id}/verify-otp`, { otp }).then((r) => r && setOtp('')); }}>
            <label className="block text-sm font-bold" htmlFor="otp">At the pickup? Ask the customer for the 4-digit code:</label>
            <input id="otp" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="one-time-code"
              placeholder="• • • •" className="w-full text-center text-3xl font-black tracking-[0.5em] rounded-2xl border-2 border-gray-200 py-3 outline-none focus:border-ink" />
            {typeof b.otp_attempts_left === 'number' && b.otp_attempts_left < 5 && <p className="text-xs text-gray-500">{b.otp_attempts_left} tries left</p>}
            <Button type="submit" kind="success" disabled={busy || otp.length !== 4}>VERIFY CODE &amp; START RIDE</Button>
          </form>
        )}

        {b.status === 'RIDE_IN_PROGRESS' && (
          <div className="space-y-1">
            <Meter km={travelled} breakdown={b.fare_breakdown} />
            <p className="text-[11px] text-gray-500 text-center">Counted from GPS since pickup {b.quick ? '' : `· planned ${b.distance_km} km `}· the screen stays on during the ride</p>
          </div>
        )}
        {b.status === 'RIDE_IN_PROGRESS' && <Button kind="danger" disabled={busy} onClick={() => { if (window.confirm('Complete this ride?')) act(`/driver/bookings/${b.id}/complete`); }}>COMPLETE RIDE</Button>}

        {toPickup && (
          <button className="w-full rounded-2xl border-2 border-red-600 text-red-700 py-3 font-black cursor-pointer active:scale-[0.98]" disabled={busy}
            onClick={onCancel}>CANCEL RIDE</button>
        )}
      </Card>
    </div>
  );
}
