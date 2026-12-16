import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, kmBetween, rupees, LIVE, type Booking, type LatLng, type Place } from '../api';
import { getSocket, resetSocket } from '../socket';
import MapView, { type Pin } from '../common/MapView';
import { Button, Card, ErrorText, Field, Logo } from '../common/ui';
import PlacePicker from './PlacePicker';
import Home from './Home';
import { Contact, Meter, useCountdown, etaMin, followLine, meterFare } from '../common/ride';

// One-button home screen. false = the older screen with pickup, destination and fare.
const ONE_TAP: boolean = true;

type Area = { mode: 'india' | 'radius'; radiusKm: number | null; maxTripKm: number; center: LatLng };
type Fare = { base_fare: number; min_fare: number; per_km: number; additional_charge: number };
type Config = { brand: string; testMode: boolean; center: LatLng; serviceArea: Area; tileUrl: string; fare?: Fare };
type Quote = { distance_km: number; duration_min: number; route_source: string; geometry: [number, number][]; fare: number; fare_breakdown: Record<string, number | boolean | string> };
type Live = { lat: number; lng: number; distance_km: number; eta_min: number; to: 'pickup' | 'drop'; travelled_km?: number; at?: string };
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
  // Quick ride (default): pickup only, the customer tells the rider where to go, the meter sets the fare.
  const [quick, setQuick] = useState(true);
  const [acceptedPop, setAcceptedPop] = useState<string | null>(null);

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
  const bookingId = useRef<string | null>(null);
  bookingId.current = booking?.id ?? null;
  useEffect(() => {
    if (!customer) return;
    const s = getSocket();
    const seen = new Map<string, string>();
    const wasQueued = new Set<string>();
    const onUpdate = (b: Booking) => {
      const before = seen.get(b.id);
      seen.set(b.id, b.status);
      if (b.status === 'DRIVER_SEARCHING' && (before === 'DRIVER_ACCEPTED' || before === 'DRIVER_ARRIVING')) {
        setLive(null); setAcceptedPop(null); setFit((f) => f + 1);
        setToast('Your rider had to cancel. Finding another rider near you…');
      }
      setBooking((cur) => (cur && cur.id !== b.id && LIVE.includes(cur.status) ? cur : b));
      if (b.queued) wasQueued.add(b.id);
      else if (wasQueued.delete(b.id) && ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING'].includes(b.status)) {
        setFit((f) => f + 1);
        setToast('Your rider is free now and coming to you.');
      }
      // Once per acceptance: the same ride is sent again when the rider's earlier ride ends.
      if (b.status === 'DRIVER_ACCEPTED' && before !== 'DRIVER_ACCEPTED') {
        setFit((f) => f + 1);
        setAcceptedPop((cur) => cur ?? (b.driver?.name || 'Your rider'));
        try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ }
      }
      if (b.status === 'RIDE_IN_PROGRESS') { setToast('Ride started. Enjoy your ride!'); setFit((f) => f + 1); }
    };
    let lastFit = 0;
    const onLoc = (p: Live & { id: string }) => { setLive(p); if (Date.now() - lastFit > 12000) { lastFit = Date.now(); setFit((f) => f + 1); } };
    const onArrived = (p: { id: string }) => {
      setToast('Your rider has arrived at the pickup point.');
      setBooking((cur) => (cur && cur.id === p.id && !cur.arrived_at ? { ...cur, arrived_at: new Date().toISOString() } : cur));
    };
    // Back online (phone was asleep, no signal): catch up on anything missed, like a rider accepting.
    const onConnect = () => {
      const id = bookingId.current;
      if (id) api<{ booking: Booking }>(`/customer/bookings/${id}`).then((r) => { if (bookingId.current === id) setBooking(r.booking); }).catch(() => {});
    };
    s.on('connect', onConnect);
    s.on('booking:update', onUpdate);
    s.on('driver:location', onLoc);
    s.on('booking:arrived', onArrived);
    const onFare = () => setQuoteNonce((n) => n + 1); // admin changed prices: refresh the shown fare
    s.on('fare:update', onFare);
    // Admin changed the service area: take the new limits and re-check the fare.
    const onArea = (area: Area) => { setCfg((c) => (c ? { ...c, serviceArea: area } : c)); setQuoteNonce((n) => n + 1); };
    s.on('area:update', onArea);
    return () => { s.off('connect', onConnect); s.off('booking:update', onUpdate); s.off('driver:location', onLoc); s.off('booking:arrived', onArrived); s.off('fare:update', onFare); s.off('area:update', onArea); };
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
    if (quick || !pickup || !drop) return;
    let gone = false;
    setQuoting(true); setErr(null);
    api<Quote>('/quote', { body: { pickup: { lat: pickup.lat, lng: pickup.lng }, drop: { lat: drop.lat, lng: drop.lng } } })
      .then((q) => { if (!gone) { setQuote(q); setFit((f) => f + 1); } })
      .catch((e) => !gone && setErr(e instanceof ApiError ? e.message : 'Could not work out the fare.'))
      .finally(() => !gone && setQuoting(false));
    return () => { gone = true; };
  }, [pickup?.lat, pickup?.lng, drop?.lat, drop?.lng, quoteNonce, quick]);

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

  // One tap: location, then book straight away.
  const [step, setStep] = useState<'locating' | 'booking' | null>(null);
  const customerNow = useRef(customer);
  customerNow.current = customer;
  const bookAt = async (at: Place, who: Customer | null = customerNow.current) => {
    if (!who) { setStep(null); setAskDetails(true); return; } // first time only
    setStep('booking');
    const shown = new Promise((done) => setTimeout(done, 1200)); // long enough to read
    await book(who, at, shown);
    setStep(null);
  };
  const oneTap = () => {
    setErr(null);
    if (!navigator.geolocation) { setErr('This phone has no location.'); return; }
    setStep('locating');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const a = cfg?.serviceArea;
        if (a && a.mode === 'radius' && a.radiusKm != null && kmBetween(a.center, p) > a.radiusKm) {
          setStep(null);
          setErr(`You are outside the YLP TAXI area (within ${a.radiusKm} km of Yellapur).`);
          return;
        }
        const at = { ...(await reverse(p)), lat: p.lat, lng: p.lng };
        setPickup(at);
        bookAt(at);
      },
      (e) => { setStep(null); setErr(e.code === e.PERMISSION_DENIED ? 'Location is blocked. Allow location for this site, then tap the button again.' : 'Could not find your location. Turn on GPS and tap again.'); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  };

  // The customer stays on the home screen until a rider accepts; only then the map screen opens.
  const onHome = ONE_TAP && (!booking || (!booking.accepted_at && ['DRIVER_SEARCHING', 'NO_DRIVER_AVAILABLE', 'EXPIRED', 'CANCELLED'].includes(booking.status)));
  const cancelWaiting = async () => {
    if (!booking || !window.confirm('Cancel this ride?')) return;
    try { setBooking((await api<{ booking: Booking }>(`/customer/bookings/${booking.id}/cancel`, { body: { reason: 'Cancelled by customer' } })).booking); }
    catch (e) { setToast(e instanceof ApiError ? e.message : 'Could not cancel. Try again.'); }
  };

  const onPinDrag = async (id: string, p: LatLng) => {
    if (id !== 'pickup' || booking) return;
    setPickup({ ...p, address: 'Finding address…' });
    const place = await reverse(p);
    setPickup({ ...place, lat: p.lat, lng: p.lng });
  };

  const book = async (who: Customer | null = customer, at: Place | null = pickup, hold?: Promise<unknown>): Promise<boolean> => {
    if (!at || (!quick && (!drop || !quote))) return false;
    if (!who) { setAskDetails(true); return false; }
    setBusy(true); setErr(null);
    try {
      const body = quick ? { pickup: at, quick: true, expected_fare: cfg?.fare ? meterFare(cfg.fare as unknown as Record<string, unknown>, 0) : undefined } : { pickup, drop, expected_fare: quote!.fare };
      const r = await api<{ booking: Booking }>('/customer/bookings', { body });
      await hold;
      // A rider may have accepted while the message was showing: take the newest state, never go back to "waiting".
      const now = hold ? await api<{ booking: Booking }>(`/customer/bookings/${r.booking.id}`).then((x) => x.booking, () => r.booking) : r.booking;
      setBooking((cur) => (cur?.id === now.id && now.status === 'DRIVER_SEARCHING' ? cur : now));
      setLive(null);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'app_locked') { window.location.reload(); return false; }
      if (e instanceof ApiError && e.code === 'no_customer') { setCustomer(null); setAskDetails(true); }
      else if (e instanceof ApiError && e.code === 'fare_changed') { setQuoteNonce((n) => n + 1); setToast(e.message); }
      else setErr(e instanceof ApiError ? e.message : 'Booking failed. Please try again.');
      return false;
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
    if (pk && booking?.status === 'DRIVER_SEARCHING') out.push({ id: 'radar', kind: 'radar', lat: pk.lat, lng: pk.lng });
    if (pk && !inRide) out.push({ id: 'pickup', kind: 'pickup', lat: pk.lat, lng: pk.lng, draggable: !booking, title: 'Pickup', label: booking ? 'Pickup' : 'My Location' });
    if (dp && !(booking ? booking.quick : quick) && (!booking || inRide || booking.status === 'COMPLETED')) out.push({ id: 'drop', kind: 'drop', lat: dp.lat, lng: dp.lng, title: 'Destination' });
    const dl = live ?? booking?.driver?.location;
    if (booking && dl && ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'RIDE_IN_PROGRESS'].includes(booking.status)) out.push({ id: 'driver', kind: 'driver', lat: dl.lat, lng: dl.lng, title: 'Your scooter rider', label: booking.status === 'RIDE_IN_PROGRESS' ? undefined : 'Rider' });
    return out;
  }, [booking, pickup, drop, live, quick]);

  // Route line: planned trip before booking; driver -> pickup while arriving; driver -> drop during the ride.
  const [trackLine, setTrackLine] = useState<[number, number][] | null>(null);
  const lastRouteFrom = useRef<LatLng | null>(null);
  const driverPos = live ?? booking?.driver?.location ?? null;
  useEffect(() => {
    if (!booking || !driverPos || !['DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'RIDE_IN_PROGRESS'].includes(booking.status) || (booking.quick && booking.status === 'RIDE_IN_PROGRESS')) { setTrackLine(null); lastRouteFrom.current = null; return; }
    const target = booking.status === 'RIDE_IN_PROGRESS' ? booking.drop : booking.pickup;
    // A new road route when the rider has moved 150 m or left the line (another road); in between the line follows them.
    if (lastRouteFrom.current && trackLine && kmBetween(lastRouteFrom.current, driverPos) < 0.15 && followLine(trackLine, driverPos).off < 0.06) return;
    lastRouteFrom.current = { lat: driverPos.lat, lng: driverPos.lng };
    api<{ geometry: [number, number][] }>('/route', { body: { pickup: { lat: driverPos.lat, lng: driverPos.lng }, drop: { lat: target.lat, lng: target.lng } } })
      .then((r) => setTrackLine(r.geometry)).catch(() => setTrackLine([[driverPos.lat, driverPos.lng], [target.lat, target.lng]]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.status, driverPos?.lat, driverPos?.lng]);

  const followed = useMemo(() => followLine(trackLine, driverPos), [trackLine, driverPos?.lat, driverPos?.lng]);
  const routeLine = booking ? followed.line : quick ? null : quote?.geometry ?? null;
  const perKm = quote ? Number(quote.fare_breakdown.per_km) : cfg?.fare?.per_km ?? 19;

  return (
    <div className="h-full relative overflow-hidden bg-gray-100">
      {/* Map fills the screen */}
      <div className="absolute inset-0 isolate">
        <MapView center={center} zoom={17} tileUrl={cfg?.tileUrl} pins={pins} route={routeLine} routeColor="#2563eb" fitKey={fit} onPinDrag={onPinDrag} padBottom={sheetH} />
      </div>

      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 z-[500] p-3 pointer-events-none">
        <div className="flex items-center justify-between">
          <div className="pointer-events-auto bg-white rounded-[22px] px-3 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,.16)]"><Logo size="lg" />{!booking && <a href="/driver" className="block mt-0.5 text-[11px] font-bold text-gray-500 underline">Rider login</a>}</div>
          {!booking && (
            <button onClick={() => { setQuick((v) => !v); setErr(null); setFit((f) => f + 1); }}
              className="pointer-events-auto mr-[60px] whitespace-nowrap rounded-full bg-ink text-white px-3 py-2.5 text-xs sm:text-sm font-black shadow-lg cursor-pointer active:scale-95">
              {quick ? '📍 Destination' : '⚡ Quick ride'}
            </button>
          )}
        </div>
      </div>

      {acceptedPop && (
        <div className="absolute inset-0 z-[800] grid place-items-center bg-black/40 p-6" role="alertdialog" aria-label="Rider accepted" onClick={() => setAcceptedPop(null)}>
          <div className="ylp-pop w-full max-w-sm rounded-[28px] bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto w-20 h-20 rounded-full bg-green-600 text-white grid place-items-center text-4xl" aria-hidden>✓</div>
            <p className="mt-4 text-2xl font-black">Rider accepted!</p>
            <p className="mt-1 text-gray-600"><b>{acceptedPop}</b> {booking?.queued ? 'is finishing another ride, then comes to your pickup.' : 'is coming to your pickup on a 🛵 scooter.'}</p>
            <button onClick={() => setAcceptedPop(null)} className="mt-5 w-full rounded-2xl bg-ylp py-3.5 text-lg font-black cursor-pointer">OK, SHOW ME</button>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="absolute top-20 left-3 right-3 z-[700] mx-auto max-w-md bg-ink text-white rounded-2xl px-4 py-3 font-semibold shadow-xl">{toast}</div>
      )}

      {onHome && (
        <Home perKm={perKm} minFare={cfg?.fare ? meterFare(cfg.fare as unknown as Record<string, unknown>, 0) : 0} step={step} booking={booking}
          err={err ?? (booking?.status === 'NO_DRIVER_AVAILABLE' ? 'No rider is free right now. Please tap again.' : null)}
          onBook={oneTap} onPickOnMap={() => setPicker('pickup')} onCancel={cancelWaiting} />
      )}

      {/* Bottom sheet */}
      <div className="absolute left-0 right-0 bottom-0 z-[600] p-3">
        <div className="mx-auto max-w-md" ref={sheetRef}>
          {onHome ? null : !booking ? (
            <Card className="p-4 sm:p-5 space-y-3 !rounded-[28px] shadow-[0_-4px_30px_rgba(0,0,0,.14)]">
              <div className="rounded-[22px] bg-gray-50 border border-gray-100 divide-y divide-gray-200/70">
                <button onClick={() => setPicker('pickup')} className="w-full flex items-center gap-4 px-4 py-3.5 text-left cursor-pointer">
                  <span className="w-4 h-4 rounded-full bg-green-600 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {pickup ? (<>
                      <span className="block text-xs font-extrabold tracking-wider text-gray-500">PICKUP</span>
                      <span className="block truncate text-lg font-semibold text-ink">{locating ? 'Finding your location…' : pickup.address}</span>
                    </>) : (<>
                      <span className="block text-lg font-bold text-ink">Add your pickup location</span>
                    </>)}
                  </span>
                  <span className="text-gray-400 text-xl" aria-hidden>›</span>
                </button>
                {!quick && <button onClick={() => setPicker('drop')} className="w-full flex items-center gap-4 px-4 py-3.5 text-left cursor-pointer">
                  <span className="w-4 h-4 rounded-sm bg-red-600 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {drop ? (<>
                      <span className="block text-xs font-extrabold tracking-wider text-gray-500">DESTINATION</span>
                      <span className="block truncate text-lg font-semibold text-ink">{drop.address}</span>
                    </>) : (<>
                      <span className="block text-lg font-bold text-ink">Add your destination</span>
                    </>)}
                  </span>
                  <span className="text-gray-400 text-xl" aria-hidden>›</span>
                </button>}
              </div>

              {quick && <p className="text-sm font-black text-ink -mb-1">⚡ QUICK RIDE <span className="font-semibold text-gray-500">· tell the rider where to go</span></p>}
              {quick ? (
              <div className={`flex items-center gap-3 rounded-[22px] border-2 px-4 py-3 ${pickup ? 'border-ink bg-ylp/15' : 'border-gray-200'}`}>
                <span className="text-4xl leading-none" aria-hidden>🛵</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-lg font-black leading-tight">Scooter</span>
                  <span className="block text-sm font-semibold text-gray-600">Pay only for the km you travel</span>
                  <span className="block text-xs text-gray-500">Minimum {rupees(cfg?.fare ? meterFare(cfg.fare as unknown as Record<string, unknown>, 0) : perKm)}</span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-2xl font-black tabular-nums">₹{perKm}</span>
                  <span className="block text-[11px] font-extrabold text-gray-500">PER KM</span>
                </span>
              </div>
              ) : (
              <div className={`flex items-center gap-3 rounded-[22px] border-2 px-4 py-3 ${quote ? 'border-ink bg-ylp/15' : 'border-gray-200'}`}>
                <span className="text-4xl leading-none" aria-hidden>🛵</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-lg font-black leading-tight">Scooter</span>
                  <span className="block text-sm font-semibold text-gray-600">₹{perKm} per km</span>
                  {quote && <span className="block text-sm text-gray-600">≈ {quote.distance_km} km · ≈ {Math.max(1, Math.round(quote.duration_min))} min</span>}
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-[11px] font-extrabold text-gray-500">APPROX</span>
                  <span className="block text-2xl font-black tabular-nums">{quote ? rupees(quote.fare) : quoting ? '…' : '–'}</span>
                </span>
              </div>
              )}
              {!quick && quote && <p className="text-xs text-gray-500 -mt-1">Final fare = km actually travelled × ₹{perKm}. The meter runs during the ride.</p>}
              {quote?.route_source === 'estimate' && <p className="text-[11px] text-amber-700">Road route unavailable right now: distance is an estimate.</p>}
              <ErrorText msg={err} />
              <button onClick={() => book()} disabled={busy || (quick ? !pickup || locating : !quote || quoting)}
                className="w-full flex items-center justify-center gap-3 rounded-[22px] bg-ylp hover:bg-ylp-dark py-4 text-xl font-black tracking-wide text-ink shadow-md cursor-pointer active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed">
                <span aria-hidden className="text-2xl">🛵</span> <span className="leading-tight">{busy ? 'BOOKING…' : quick ? 'BOOK QUICK RIDE' : 'BOOK SCOOTER'}</span>
              </button>
              <p className="text-sm text-gray-600 text-center">Pay the rider directly in cash or UPI.</p>
            </Card>
          ) : (
            <RideCard booking={booking} live={live} roadKm={followed.km} onUpdate={setBooking} onNew={newRide} />
          )}
        </div>
      </div>

      {picker && (
        <PlacePicker
          mode={picker}
          center={picker === 'pickup' && pickup ? pickup : center}
          near={pickup ?? center}
          tileUrl={cfg?.tileUrl}
          onDetect={picker === 'pickup' ? () => { setPicker(null); detect(); } : undefined}
          onClose={() => setPicker(null)}
          onPick={(p) => {
            if (picker === 'pickup') setPickup(p); else setDrop(p);
            setPicker(null);
            setErr(null);
            if (ONE_TAP) bookAt(p);
          }}
        />
      )}

      {askDetails && (
        <DetailsModal
          onClose={() => setAskDetails(false)}
          onDone={(c) => { resetSocket(); setCustomer(c); setAskDetails(false); if (ONE_TAP && pickup) bookAt(pickup, c); else book(c); }}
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

function RideCard({ booking: b, live, roadKm, onUpdate, onNew }: { booking: Booking; live: Live | null; roadKm: number | null; onUpdate: (b: Booking) => void; onNew: (keepRoute?: boolean) => void }) {
  // Ticks every second so "updated Xs ago" stays true.
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const ago = live?.at ? Math.max(0, Math.round((Date.now() - new Date(live.at).getTime()) / 1000)) : null;
  const liveNote = ago == null ? 'Waiting for the rider\'s live location…' : ago < 15 ? `● Live · updated ${ago}s ago` : `Last seen ${ago < 120 ? `${ago}s` : `${Math.round(ago / 60)} min`} ago`;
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
      <p className="flex gap-2"><span className="w-2.5 h-2.5 mt-1.5 rounded-sm bg-red-600 shrink-0" /> <span className="font-semibold">{b.quick ? '⚡ Quick ride: tell the rider where to go' : b.drop.address}</span></p>
    </div>
  );
  const Otp = () => (b.otp ? (
    <div className="rounded-2xl border-2 border-dashed border-ink p-3 text-center">
      <p className="text-[11px] font-black text-gray-500 tracking-wider">YOUR PICKUP CODE</p>
      <p className="text-4xl font-black tracking-[0.4em] pl-[0.4em]" aria-label={`Pickup code ${b.otp.split('').join(' ')}`}>{b.otp}</p>
      <p className="text-xs text-gray-500">Tell this code to your rider only when you are on the scooter.</p>
      {(b.otp_expired || b.otp_locked) && (
        <button onClick={regen} disabled={busy} className="mt-2 text-sm font-bold underline cursor-pointer">Code {b.otp_locked ? 'locked' : 'expired'}: get a new code</button>
      )}
    </div>
  ) : null);

  if (b.status === 'DRIVER_SEARCHING') {
    return (
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-4">
          <div className="relative w-14 h-14 shrink-0 ylp-pulse"><div className="absolute inset-0 rounded-full bg-ylp grid place-items-center text-2xl z-10">🛵</div></div>
          <div>
            <h2 className="text-lg font-black leading-tight">Finding a scooter rider near you<span className="ylp-dots" /></h2>
            <p className="text-sm text-gray-500">Booking #{b.code}{left != null ? ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ''}</p>
          </div>
        </div>
        <Route />
        <div className="ylp-progress" aria-hidden><span /></div>
        <div className="flex justify-between items-center"><span className="text-sm text-gray-500">{b.quick ? 'Fare (meter)' : 'Approx fare (by meter)'}</span><span className="text-xl font-black">{b.quick ? `₹${Number(b.fare_breakdown.per_km)} / km` : rupees(b.fare)}</span></div>
        <p className="text-xs text-gray-500 text-center">We will tell you as soon as a rider accepts.</p>
        <ErrorText msg={err} />
        <Button kind="ghost" onClick={cancel} disabled={busy}>Cancel ride</Button>
      </Card>
    );
  }

  if (b.status === 'DRIVER_ACCEPTED' || b.status === 'DRIVER_ARRIVING') {
    const d = b.driver;
    const dist = roadKm ?? (live?.to === 'pickup' ? live.distance_km : d?.location ? Math.round(kmBetween(d.location, b.pickup) * 1.3 * 10) / 10 : null);
    const eta = roadKm != null ? etaMin(roadKm) : live?.to === 'pickup' ? live.eta_min : etaMin(dist);
    return (
      <Card className="p-5 space-y-4">
        <div className="text-center">
          <p className="text-xs font-black text-green-700 tracking-wider">{b.arrived_at ? 'YOUR RIDER HAS ARRIVED' : b.queued ? 'RIDER BOOKED · YOU ARE NEXT' : 'YOUR RIDER IS COMING'}</p>
          <p className="text-sm text-gray-500">Booking #{b.code}</p>
        </div>
        {d && (
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-full bg-ink text-ylp grid place-items-center text-2xl font-black shrink-0" aria-hidden>{(d.name || 'D').charAt(0).toUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <p className="font-black text-lg truncate">{d.name}</p>
              <p className="text-sm text-gray-600 truncate">{[d.vehicle?.color, d.vehicle?.model || d.vehicle?.type].filter(Boolean).join(' ')}{d.vehicle?.plate ? ` · ${d.vehicle.plate}` : ''}</p>
            </div>
          </div>
        )}
        {b.queued ? <p className="rounded-2xl bg-ylp/30 border-2 border-ylp p-3 text-center text-sm font-bold">Your rider is finishing another ride, then comes straight to you. Live location starts then.</p> : <>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">RIDER IS</p><p className="font-black">{dist != null ? `${dist} km` : 'Locating…'}</p></div>
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">ARRIVES IN</p><p className="font-black">{eta != null ? `${eta} min` : '–'}</p></div>
        </div>
        <p className={`-mt-2 text-center text-xs font-bold ${ago != null && ago < 15 ? 'text-green-700' : 'text-gray-500'}`}>{liveNote}</p>
        </>}
        {d?.phone && <Contact phone={d.phone} who="rider" />}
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
          <p className="text-sm text-gray-500">Booking #{b.code}</p>
        </div>
        <Route />
        {!b.quick && <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">TO DESTINATION</p><p className="font-black">{live?.to === 'drop' ? `${live.distance_km} km` : `${b.distance_km} km`}</p></div>
          <div className="rounded-2xl bg-gray-50 py-2"><p className="text-[11px] font-bold text-gray-500">APPROX FARE</p><p className="font-black">{rupees(b.fare)}</p></div>
        </div>}
        <Meter km={live?.travelled_km ?? b.travelled_km ?? 0} breakdown={b.fare_breakdown} />
        {b.driver && <p className="text-center text-sm text-gray-600">With {b.driver.name}</p>}
        {b.driver?.phone && <Contact phone={b.driver.phone} who="rider" />}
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
          {b.actual_distance_km != null
            ? <p className="flex justify-between"><span>{b.actual_distance_km.toFixed(2)} km × ₹{Number(b.fare_breakdown.per_km)}/km</span><b>{rupees((b.final_fare ?? b.fare) - b.waiting_charge)}</b></p>
            : <p className="flex justify-between"><span>{b.quick ? 'Minimum fare' : `Trip fare (approx ${b.distance_km} km)`}</span><b>{rupees(b.fare)}</b></p>}
          {b.actual_distance_km != null && Math.round(b.actual_distance_km * Number(b.fare_breakdown.per_km)) < Number(b.fare_breakdown.min_fare) && <p className="text-xs text-gray-500">Minimum fare {rupees(Number(b.fare_breakdown.min_fare))} applies</p>}
          {b.waiting_charge > 0 && <p className="flex justify-between"><span>Waiting charge</span><b>{rupees(b.waiting_charge)}</b></p>}
          <p className="flex justify-between text-lg pt-1 border-t border-gray-200"><span className="font-bold">Total to pay</span><b>{rupees(b.final_fare ?? b.fare)}</b></p>
        </div>
        <p className="text-xs text-gray-500">Please pay your rider in cash or UPI. Thank you for riding with YLP TAXI!</p>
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

