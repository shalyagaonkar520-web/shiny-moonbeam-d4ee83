import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, kmBetween, rupees, LIVE, type Booking, type LatLng, type Place } from '../api';
import { getSocket, resetSocket } from '../socket';
import MapView, { type Pin } from '../common/MapView';
import { Button, Card, ErrorText, Field, Logo } from '../common/ui';
import PlacePicker from './PlacePicker';

type Area = { mode: 'india' | 'radius'; radiusKm: number | null; maxTripKm: number; center: LatLng };
type Config = { brand: string; testMode: boolean; center: LatLng; serviceArea: Area; tileUrl: string };
type Quote = { distance_km: number; duration_min: number; route_source: string; geometry: [number, number][]; fare: number; fare_breakdown: Record<string, number | boolean | string> };
type Live = { lat: number; lng: number; distance_km: number; eta_min: number; to: 'pickup' | 'drop'; travelled_km?: number };
type Customer = { id: number; name: string; phone: string };

export default function CustomerApp() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [pickup, setPickup] = useState<Place | null>(null);
  const [drop, setDrop] = useState<Place | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [picker, setPicker] = useState<null | 'pickup' | 'drop'>(null);
  const [askDetails, setAskDetails] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [fit, setFit] = useState(0);
  const [quoteNonce, setQuoteNonce] = useState(0);

  const center = cfg?.center ?? { lat: 14.9651, lng: 74.7105 };

  // Height of the bottom card, so the map keeps pins and route above it.
  const sheetRef = useRef<HTMLDivElement>(null);
  const [sheetH, setSheetH] = useState(360);
  useEffect(() => {
    const el = sheetRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSheetH(el.offsetHeight + 12));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // When the card grows (fare row appears, ride status changes), re-fit so nothing hides behind it.
  const sheetStep = Math.round(sheetH / 40);
  useEffect(() => { setFit((f) => f + 1); }, [sheetStep]);

  // ---- start-up ----
  useEffect(() => {
    api<Config>('/config').then(setCfg).catch(() => setErr('Cannot reach YLP TAXI. Check your internet.'));
    api<{ customer: Customer }>('/customer/me')
      .then((r) => {
        setCustomer(r.customer);
        return api<{ booking: Booking | null }>('/customer/bookings/active');
      })
      .then((r) => { if (r?.booking) { setBooking(r.booking); setFit((f) => f + 1); } })
      .catch(() => {});
  }, []);

  // ---- live updates ----
  useEffect(() => {
    if (!customer) return;
    const s = getSocket();
    const onUpdate = (b: Booking) => {
      setBooking((cur) => (cur && cur.id !== b.id && LIVE.includes(cur.status) ? cur : b));
      if (b.status === 'DRIVER_ACCEPTED') setFit((f) => f + 1);
      if (b.status === 'RIDE_IN_PROGRESS') { setToast('Pickup verified. Enjoy your ride!'); setFit((f) => f + 1); }
    };
    const onLoc = (p: Live & { id: string }) => setLive(p);
    const onArrived = () => setToast('Your driver has arrived at the pickup point.');
    s.on('booking:update', onUpdate);
    s.on('driver:location', onLoc);
    s.on('booking:arrived', onArrived);
    const onFare = () => setQuoteNonce((n) => n + 1); // admin changed prices: refresh the shown fare
    s.on('fare:update', onFare);
    // Admin changed the service area: take the new limits and re-check the fare.
    const onArea = (area: Area) => { setCfg((c) => (c ? { ...c, serviceArea: area } : c)); setQuoteNonce((n) => n + 1); };
    s.on('area:update', onArea);
    return () => { s.off('booking:update', onUpdate); s.off('driver:location', onLoc); s.off('booking:arrived', onArrived); s.off('fare:update', onFare); s.off('area:update', onArea); };
  }, [customer]);

  // Safety net: if the socket drops, poll the ride every 10 s.
  useEffect(() => {
    if (!booking || !LIVE.includes(booking.status)) return;
    const t = setInterval(() => {
      if (getSocket().connected) return;
      api<{ booking: Booking }>(`/customer/bookings/${booking.id}`).then((r) => setBooking(r.booking)).catch(() => {});
    }, 10000);
    return () => clearInterval(t);
  }, [booking?.id, booking?.status]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 5000); return () => clearTimeout(t); }, [toast]);

  // ---- quote whenever both points are known ----
  useEffect(() => {
    setQuote(null);
    if (!pickup || !drop) return;
    let gone = false;
    setQuoting(true); setErr(null);
    api<Quote>('/quote', { body: { pickup: { lat: pickup.lat, lng: pickup.lng }, drop: { lat: drop.lat, lng: drop.lng } } })
      .then((q) => { if (!gone) { setQuote(q); setFit((f) => f + 1); } })
      .catch((e) => !gone && setErr(e instanceof ApiError ? e.message : 'Could not work out the fare.'))
      .finally(() => !gone && setQuoting(false));
    return () => { gone = true; };
  }, [pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, quoteNonce]);

  const reverse = useCallback(async (p: LatLng): Promise<Place> => {
    try { return await api<Place>(`/places/reverse?lat=${p.lat}&lng=${p.lng}`); }
    catch { return { ...p, address: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` }; }
  }, []);

  const detect = () => {
    setErr(null);
    if (!navigator.geolocation) { setErr('Location is not available on this phone. Choose your pickup on the map.'); setPicker('pickup'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const a = cfg?.serviceArea;
        if (a && a.mode === 'radius' && a.radiusKm != null && kmBetween(a.center, p) > a.radiusKm) {
          setLocating(false);
          setErr(`You seem to be outside the YLP TAXI area (within ${a.radiusKm} km of Yellapur). Choose a pickup point on the map.`);
          return;
        }
        setPickup({ ...p, address: 'Finding your address…' });
        setFit((f) => f + 1);
        const place = await reverse(p);
        setPickup({ ...place, lat: p.lat, lng: p.lng });
        setLocating(false);
      },
      (e) => {
        setLocating(false);
        setErr(e.code === e.PERMISSION_DENIED ? 'Location permission was denied. Choose your pickup point on the map instead.' : 'Could not find your location. Choose your pickup point on the map.');
        setPicker('pickup');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  };

  const onPinDrag = async (id: string, p: LatLng) => {
    if (id !== 'pickup' || booking) return;
    setPickup({ ...p, address: 'Finding address…' });
    const place = await reverse(p);
    setPickup({ ...place, lat: p.lat, lng: p.lng });
  };

  const book = async (who: Customer | null = customer) => {
    if (!pickup || !drop || !quote) return;
    if (!who) { setAskDetails(true); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api<{ booking: Booking }>('/customer/bookings', { body: { pickup, drop, expected_fare: quote.fare } });
      setBooking(r.booking);
      setLive(null);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'no_customer') { setCustomer(null); setAskDetails(true); }
      else if (e instanceof ApiError && e.code === 'fare_changed') { setQuoteNonce((n) => n + 1); setToast(e.message); }
      else setErr(e instanceof ApiError ? e.message : 'Booking failed. Please try again.');
    } finally { setBusy(false); }
  };

  const newRide = (keepRoute = false) => {
    if (keepRoute && booking) { setPickup(booking.pickup); setDrop(booking.drop); }
    else { setDrop(null); setQuote(null); }
    setBooking(null); setLive(null); setErr(null);
    setFit((f) => f + 1);
  };

  // ---- map contents ----
  const pins: Pin[] = useMemo(() => {
    const out: Pin[] = [];
    const pk = booking ? booking.pickup : pickup;
    const dp = booking ? booking.drop : drop;
    const inRide = booking?.status === 'RIDE_IN_PROGRESS';
    if (pk && !inRide) out.push({ id: 'pickup', kind: 'pickup', lat: pk.lat, lng: pk.lng, draggable: !booking, title: 'Pickup', label: booking ? 'Pickup' : 'My Location' });
    if (dp && (!booking || inRide || booking.status === 'DRIVER_SEARCHING' || booking.status === 'COMPLETED')) out.push({ id: 'drop', kind: 'drop', lat: dp.lat, lng: dp.lng, title: 'Destination' });
    const dl = live ?? booking?.driver?.location;
    if (booking && dl && ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'RIDE_IN_PROGRESS'].includes(booking.status)) out.push({ id: 'driver', kind: 'driver', lat: dl.lat, lng: dl.lng, title: 'Your driver' });
    return out;
  }, [booking, pickup, drop, live]);

  // Route line: planned trip before booking; driver -> pickup while arriving; driver -> drop during the ride.
  const [trackLine, setTrackLine] = useState<[number, number][] | null>(null);
  const lastRouteFrom = useRef<LatLng | null>(null);
  const driverPos = live ?? booking?.driver?.location ?? null;
  useEffect(() => {
    if (!booking || !driverPos || !['DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'RIDE_IN_PROGRESS'].includes(booking.status)) { setTrackLine(null); lastRouteFrom.current = null; return; }
    const target = booking.status === 'RIDE_IN_PROGRESS' ? booking.drop : booking.pickup;
    if (lastRouteFrom.current && kmBetween(lastRouteFrom.current, driverPos) < 0.15 && trackLine) return;
    lastRouteFrom.current = { lat: driverPos.lat, lng: driverPos.lng };
    api<{ geometry: [number, number][] }>('/route', { body: { pickup: { lat: driverPos.lat, lng: driverPos.lng }, drop: { lat: target.lat, lng: target.lng } } })
      .then((r) => setTrackLine(r.geometry)).catch(() => setTrackLine([[driverPos.lat, driverPos.lng], [target.lat, target.lng]]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.status, driverPos?.lat, driverPos?.lng]);

  const routeLine = booking ? trackLine : quote?.geometry ?? null;

  return (
    <div className="h-full relative overflow-hidden bg-gray-100">
      {/* Map fills the screen */}
      <div className="absolute inset-0">
        <MapView center={center} zoom={15} tileUrl={cfg?.tileUrl} pins={pins} route={routeLine} routeColor="#2563eb" fitKey={fit} onPinDrag={onPinDrag} padBottom={sheetH} />
      </div>

      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 z-[500] p-3 pointer-events-none">
        <div className="flex items-center justify-between">
          <div className="pointer-events-auto bg-white rounded-[22px] px-3 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,.16)]"><Logo size="lg" /></div>
          {cfg?.testMode && <span className="pointer-events-auto whitespace-nowrap text-xs sm:text-sm font-black tracking-wide bg-red-600 text-white rounded-full px-3 sm:px-4 py-2 shadow-lg mr-[64px]">TEST MODE</span>}
        </div>
      </div>

      {toast && (
        <div role="status" className="absolute top-20 left-3 right-3 z-[700] mx-auto max-w-md bg-ink text-white rounded-2xl px-4 py-3 font-semibold shadow-xl">{toast}</div>
      )}

      {/* Bottom sheet */}
      <div className="absolute left-0 right-0 bottom-0 z-[600] p-3">
        <div className="mx-auto max-w-md" ref={sheetRef}>
          {!booking ? (
            <Card className="p-4 sm:p-5 space-y-3 !rounded-[28px] shadow-[0_-4px_30px_rgba(0,0,0,.14)]">
              <button onClick={detect} disabled={locating}
                className="w-full flex items-center justify-center gap-3 rounded-[22px] border-2 border-ink bg-white py-3.5 text-xl font-extrabold cursor-pointer active:scale-[.98] disabled:opacity-60 shadow-sm">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.2" fill="currentColor" /><path d="M12 1.5v3.2M12 19.3v3.2M1.5 12h3.2M19.3 12h3.2" /></svg> {locating ? 'Detecting…' : 'Detect My Location'}
              </button>

              <div className="rounded-[22px] bg-gray-50 border border-gray-100 divide-y divide-gray-200/70">
                <button onClick={() => setPicker('pickup')} className="w-full flex items-center gap-4 px-4 py-3 text-left cursor-pointer">
                  <span className="w-4 h-4 rounded-full bg-green-600 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-xs font-extrabold tracking-wider text-gray-500">PICKUP</span>
                    <span className={`block truncate text-lg font-medium ${pickup ? 'text-ink' : 'text-gray-400'}`}>{pickup?.address || 'Detect location or choose pickup'}</span>
                  </span>
                </button>
                <button onClick={() => setPicker('drop')} className="w-full flex items-center gap-4 px-4 py-3 text-left cursor-pointer">
                  <span className="w-4 h-4 rounded-full bg-red-600 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-xs font-extrabold tracking-wider text-gray-500">DESTINATION</span>
                    <span className={`block truncate text-lg font-medium ${drop ? 'text-ink' : 'text-gray-400'}`}>{drop?.address || 'Where to?'}</span>
                  </span>
                </button>
              </div>
              {pickup && !drop && <p className="text-xs text-gray-500 -mt-1">Tip: drag the green pin to fix your exact pickup point.</p>}

              {quoting && <p className="text-sm text-gray-500 text-center">Working out route and fare…</p>}
              {quote && (
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-[18px] bg-gray-50 border border-gray-100 py-2.5"><p className="text-xs font-extrabold tracking-wider text-gray-500">DISTANCE</p><p className="text-2xl font-black tabular-nums">{quote.distance_km} km</p></div>
                  <div className="rounded-[18px] bg-gray-50 border border-gray-100 py-2.5"><p className="text-xs font-extrabold tracking-wider text-gray-500">TIME</p><p className="text-2xl font-black tabular-nums">{Math.max(1, Math.round(quote.duration_min))} min</p></div>
                  <div className="rounded-[18px] bg-ylp py-2.5 shadow-sm"><p className="text-xs font-extrabold tracking-wider text-ink/70">FARE</p><p className="text-2xl font-black tabular-nums">{rupees(quote.fare)}</p></div>
                </div>
              )}
              {quote?.route_source === 'estimate' && <p className="text-[11px] text-amber-700">Road route unavailable right now: distance is an estimate.</p>}
              <ErrorText msg={err} />
              <button onClick={() => book()} disabled={!quote || busy || quoting}
                className="w-full flex items-center justify-center gap-3 rounded-[22px] bg-ylp hover:bg-ylp-dark py-4 text-xl font-black tracking-wide text-ink shadow-md cursor-pointer active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed">
                <svg width="34" height="30" viewBox="0 0 34 30" aria-hidden><rect x="12" y="1" width="10" height="5" rx="1.5" fill="#111" /><path d="M7 12l3-6.5c.5-1 1.4-1.5 2.4-1.5h9.2c1 0 1.9.5 2.4 1.5L27 12h2.5c1.4 0 2.5 1.1 2.5 2.5V23c0 1.1-.9 2-2 2h-1v1.5c0 1.4-1.1 2.5-2.5 2.5S24 27.9 24 26.5V25H10v1.5C10 27.9 8.9 29 7.5 29S5 27.9 5 26.5V25H4c-1.1 0-2-.9-2-2v-8.5C2 13.1 3.1 12 4.5 12z" fill="#111" /><path d="M10.2 12l2.2-5h9.2l2.2 5z" fill="#facc15" /><circle cx="8" cy="18.5" r="2.3" fill="#facc15" /><circle cx="26" cy="18.5" r="2.3" fill="#facc15" /></svg> {busy ? 'BOOKING…' : 'BOOK YOUR RIDE'}
              </button>
              <p className="text-sm text-gray-600 text-center">Pay the driver directly in cash or UPI.</p>
            </Card>
          ) : (
            <RideCard booking={booking} live={live} onUpdate={setBooking} onNew={newRide} />
          )}
        </div>
      </div>

      {picker && (
        <PlacePicker
          mode={picker}
          center={picker === 'pickup' && pickup ? pickup : center}
          near={pickup ?? center}
          tileUrl={cfg?.tileUrl}
          onClose={() => setPicker(null)}
          onPick={(p) => {
            if (picker === 'pickup') setPickup(p); else setDrop(p);
            setPicker(null);
            setErr(null);
          }}
        />
      )}

      {askDetails && (
        <DetailsModal
          onClose={() => setAskDetails(false)}
          onDone={(c) => { resetSocket(); setCustomer(c); setAskDetails(false); book(c); }}
        />
      )}
    </div>
  );
}

function DetailsModal({ onClose, onDone }: { onClose: () => void; onDone: (c: Customer) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { onDone((await api<{ customer: Customer }>('/customer/session', { body: { name, phone } })).customer); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[1100] bg-black/50 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Your details">
      <Card className="w-full max-w-md p-5">
        <h2 className="text-xl font-black">Your details</h2>
        <p className="text-sm text-gray-500 mt-1">Your driver will see your name and phone number after accepting the ride.</p>
        <form onSubmit={submit} className="space-y-3 mt-4">
          <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
          <Field label="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="10-digit number" required />
          <ErrorText msg={err} />
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'CONTINUE'}</Button>
          <button type="button" onClick={onClose} className="w-full text-sm text-gray-500 py-1 cursor-pointer">Cancel</button>
        </form>
      </Card>
    </div>
  );
}

function useCountdown(until: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!until) return null;
  return Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
}

function RideCard({ booking: b, live, onUpdate, onNew }: { booking: Booking; live: Live | null; onUpdate: (b: Booking) => void; onNew: (keepRoute?: boolean) => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const left = useCountdown(b.status === 'DRIVER_SEARCHING' ? b.expires_at : null);

  const cancel = async () => {
    if (!window.confirm('Cancel this ride?')) return;
    setBusy(true); setErr(null);
    try { onUpdate((await api<{ booking: Booking }>(`/customer/bookings/${b.id}/cancel`, { body: { reason: 'Cancelled by customer' } })).booking); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not cancel.'); }
    finally { setBusy(false); }
  };
  const regen = async () => {
    setBusy(true); setErr(null);
    try { onUpdate((await api<{ booking: Booking }>(`/customer/bookings/${b.id}/otp/regenerate`, { body: {} })).booking); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not make a new code.'); }
    finally { setBusy(false); }
  };

  const Route = () => (
    <div className="rounded-2xl bg-gray-50 p-3 space-y-2 text-sm">
      <p className="flex gap-2"><span className="w-2.5 h-2.5 mt-1.5 rounded-full bg-green-600 shrink-0" /> <span className="font-semibold">{b.pickup.address}</span></p>
      <p className="flex gap-2"><span className="w-2.5 h-2.5 mt-1.5 rounded-sm bg-red-600 shrink-0" /> <span className="font-semibold">{b.drop.address}</span></p>
    </div>
  );
  const Otp = () => (b.otp ? (
    <div className="rounded-2xl border-2 border-dashed border-ink p-3 text-center">
      <p className="text-[11px] font-black text-gray-500 tracking-wider">YOUR PICKUP CODE</p>
      <p className="text-4xl font-black tracking-[0.4em] pl-[0.4em]" aria-label={`Pickup code ${b.otp.split('').join(' ')}`}>{b.otp}</p>
      <p className="text-xs text-gray-500">Tell this code to your driver only when you are in the taxi.</p>
      {(b.otp_expired || b.otp_locked) && (
        <button onClick={regen} disabled={busy} className="mt-2 text-sm font-bold underline cursor-pointer">Code {b.otp_locked ? 'locked' : 'expired'}: get a new code</button>
      )}
    </div>
  ) : null);

  if (b.status === 'DRIVER_SEARCHING') {
    return (
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-4">
          <div className="relative w-14 h-14 shrink-0 ylp-pulse"><div className="absolute inset-0 rounded-full bg-ylp grid place-items-center text-2xl z-10">🚕</div></div>
          <div>
            <h2 className="text-lg font-black leading-tight">Looking for your YLP TAXI driver…</h2>
            <p className="text-sm text-gray-500">Booking #{b.code}{left != null ? ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ''}</p>
          </div>
        </div>
        <Route />
        <div className="flex justify-between items-center"><span className="text-sm text-gray-500">Estimated fare</span><span className="text-xl font-black">{rupees(b.fare)}</span></div>
        <Otp />
        <ErrorText msg={err} />
        <Button kind="ghost" onClick={cancel} disabled={busy}>Cancel ride</Button>
      </Card>
    );
  }

  if (b.status === 'DRIVER_ACCEPTED' || b.status === 'DRIVER_ARRIVING') {
    const d = b.driver;
    const dist = live?.to === 'pickup' ? live.distance_km : d?.location ? Math.round(kmBetween(d.location, b.pickup) * 1.3 * 10) / 10 : null;
    const eta = live?.to === 'pickup' ? live.eta_min : dist != null ? Math.max(1, Math.round((dist / 25) * 60)) : null;
    return (
      <Card className="p-5 space-y-4">
        <div className="text-center">
          <p className="text-xs font-black text-green-700 tracking-wider">{b.arrived_at ? 'DRIVER HAS ARRIVED' : 'YOUR RIDER HAS ACCEPTED!'}</p>
          <p className="text-sm text-gray-500">Booking #{b.code}</p>
        </div>
        {d && (
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-full bg-ink text-ylp grid place-items-center text-2xl font-black shrink-0" aria-hidden>{(d.name || 'D').charAt(0).toUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <p className="font-black text-lg truncate">{d.name}</p>
              <p className="text-sm text-gray-600 truncate">{[d.vehicle?.color, d.vehicle?.model || d.vehicle?.type].filter(Boolean).join(' ')}{d.vehicle?.plate ? ` · ${d.vehicle.plate}` : ''}</p>
            </div>
            {d.phone && <a href={`tel:${d.phone}`} className="shrink-0 rounded-full bg-green-600 text-white w-12 h-12 grid place-items-center text-xl" aria-label={`Call ${d.name}`}>📞</a>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">DRIVER DISTANCE</p><p className="font-black">{dist != null ? `${dist} km` : 'Locating…'}</p></div>
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">ARRIVES IN</p><p className="font-black">{eta != null ? `${eta} min` : '–'}</p></div>
        </div>
        {d?.phone && <p className="text-center text-sm">Driver phone: <a className="font-bold underline" href={`tel:${d.phone}`}>{d.phone}</a></p>}
        <Otp />
        <ErrorText msg={err} />
        <Button kind="ghost" onClick={cancel} disabled={busy}>Cancel ride</Button>
      </Card>
    );
  }

  if (b.status === 'RIDE_IN_PROGRESS' || b.status === 'PICKUP_OTP_VERIFIED') {
    return (
      <Card className="p-5 space-y-4">
        <div className="text-center">
          <p className="text-xs font-black text-violet-700 tracking-wider">RIDE IN PROGRESS</p>
          <p className="text-sm text-gray-500">Pickup verified · Booking #{b.code}</p>
        </div>
        <Route />
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">TO DESTINATION</p><p className="font-black">{live?.to === 'drop' ? `${live.distance_km} km` : `${b.distance_km} km`}</p></div>
          <div className="rounded-2xl bg-ylp py-2"><p className="text-[11px] font-bold text-ink/70">FARE</p><p className="font-black">{rupees(b.fare)}</p></div>
        </div>
        <div className="rounded-2xl bg-gray-50 py-2 text-center" aria-live="polite"><p className="text-[11px] font-bold text-gray-500">TRAVELLED SO FAR</p><p className="font-black tabular-nums">{(live?.travelled_km ?? b.travelled_km ?? 0).toFixed(2)} km</p></div>
        {b.driver && <p className="text-center text-sm text-gray-600">With {b.driver.name}{b.driver.phone ? <> · <a className="underline font-semibold" href={`tel:${b.driver.phone}`}>{b.driver.phone}</a></> : null}</p>}
      </Card>
    );
  }

  if (b.status === 'COMPLETED') {
    return (
      <Card className="p-5 space-y-4 text-center">
        <div className="text-5xl" aria-hidden>🏁</div>
        <h2 className="text-2xl font-black">Ride Completed</h2>
        <p className="text-sm text-gray-500">Booking #{b.code}{b.driver ? ` · ${b.driver.name}` : ''}</p>
        <div className="rounded-2xl bg-gray-50 p-3 text-sm space-y-1 text-left">
          <p className="flex justify-between"><span>Trip fare</span><b>{rupees(b.fare)}</b></p>
          {b.actual_distance_km != null && <p className="flex justify-between"><span>Distance travelled</span><b>{b.actual_distance_km.toFixed(2)} km</b></p>}
          {b.waiting_charge > 0 && <p className="flex justify-between"><span>Waiting charge</span><b>{rupees(b.waiting_charge)}</b></p>}
          <p className="flex justify-between text-lg pt-1 border-t border-gray-200"><span className="font-bold">Total to pay</span><b>{rupees(b.final_fare ?? b.fare)}</b></p>
        </div>
        <p className="text-xs text-gray-500">Please pay your driver in cash or UPI. Thank you for riding with YLP TAXI!</p>
        <Button onClick={() => onNew(false)}>BOOK ANOTHER RIDE</Button>
      </Card>
    );
  }

  // CANCELLED / EXPIRED / NO_DRIVER_AVAILABLE
  const msg = b.status === 'CANCELLED'
    ? (b.cancelled_by === 'customer' ? 'You cancelled this ride.' : `This ride was cancelled${b.cancelled_by ? ` by the ${b.cancelled_by}` : ''}.`)
    : 'Sorry, no driver accepted your ride in time.';
  return (
    <Card className="p-5 space-y-4 text-center">
      <h2 className="text-xl font-black">{b.status === 'CANCELLED' ? 'Ride cancelled' : 'No driver available'}</h2>
      <p className="text-sm text-gray-600">{msg}</p>
      <Route />
      <Button onClick={() => onNew(true)}>TRY AGAIN</Button>
      <Button kind="ghost" onClick={() => onNew(false)}>New ride</Button>
    </Card>
  );
}
