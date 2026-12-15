import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type LatLng, type Place } from '../api';
import MapView from '../common/MapView';
import { Button } from '../common/ui';

type Props = {
  mode: 'pickup' | 'drop';
  center: LatLng;
  /** Results nearest this point first (the customer's pickup or location). */
  near?: LatLng;
  tileUrl?: string;
  onPick: (p: Place) => void;
  onClose: () => void;
  /** Pickup only: use the phone's GPS. */
  onDetect?: () => void;
};

// Loaded once per page: the nearest of every saved place around Yellapur.
type AllPlaces = { places: Place[]; total?: number; radius_km?: number; warning?: string };
let allPlaces: Promise<AllPlaces> | null = null;
const loadAll = (near: LatLng) => (allPlaces ??= api<AllPlaces>(`/places/all?lat=${near.lat}&lng=${near.lng}`)
  .then((r) => { if (!r.total) allPlaces = null; return r; }) // not downloaded yet: ask again next time
  .catch((): AllPlaces => { allPlaces = null; return { places: [], warning: 'Could not load places.' }; }));
const km = (d?: number) => (d == null ? '' : d < 1 ? `${Math.round(d * 1000)} m` : `${d < 10 ? d.toFixed(1) : Math.round(d)} km`);

const KIND_ICON: [RegExp, string][] = [
  [/bus_station|bus_stop|public_transport/, '🚌'], [/hospital|clinic|doctors|pharmacy|healthcare/, '🏥'],
  [/school|college|university|kindergarten/, '🏫'], [/place_of_worship/, '🛕'], [/bank|atm/, '🏦'],
  [/restaurant|cafe|fast_food|food/, '🍽️'], [/shop/, '🛍️'], [/fuel/, '⛽'], [/police|townhall|government|office/, '🏛️'],
  [/hotel|guest_house|lodging/, '🏨'], [/place=village|place=hamlet|place=suburb|place=neighbourhood|place=locality/, '🏘️'],
  [/highway/, '🛣️'],
];
const kindIcon = (k?: string) => KIND_ICON.find(([r]) => r.test(k || ''))?.[1] || '📍';

export default function PlacePicker({ mode, center, near = center, tileUrl, onPick, onClose, onDetect }: Props) {
  const [q, setQ] = useState('');
  const [local, setLocal] = useState<Place[]>([]);
  const [localWarn, setLocalWarn] = useState<string | undefined>();
  const [loadingLocal, setLoadingLocal] = useState(true);
  const [, setTotal] = useState<number | null>(null);
  const [, setRadiusKm] = useState<number | null>(null);
  const [customName, setCustomName] = useState('');
  const [remote, setRemote] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [onMap, setOnMap] = useState(false);
  const [mapPoint, setMapPoint] = useState<LatLng>(center);
  const [mapAddr, setMapAddr] = useState<Place | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadAll(near).then((r) => { setLocal(r.places); setLocalWarn(r.warning); setTotal(r.total ?? null); setRadiusKm(r.radius_km ?? null); }).finally(() => setLoadingLocal(false));
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  // Search every saved place plus OpenStreetMap search, a moment after typing stops.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setRemote([]); return; }
    setSearching(true);
    const t = setTimeout(() => {
      api<{ places: Place[] }>(`/places/search?q=${encodeURIComponent(term)}&lat=${near.lat}&lng=${near.lng}`)
        .then((r) => setRemote(r.places))
        .catch(() => setRemote([]))
        .finally(() => setSearching(false));
    }, 400);
    return () => clearTimeout(t);
  }, [q]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const mine = term ? local.filter((p) => (p.name || p.address).toLowerCase().includes(term)) : local;
    const key = (p: Place) => `${(p.name || '').toLowerCase()}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`;
    const seen = new Set(remote.map(key));
    // Server results are already ranked (best name match, then nearest); local list fills in while typing.
    return term ? [...remote, ...mine.filter((p) => !seen.has(key(p)))].slice(0, 60) : mine.slice(0, 200);
  }, [q, local, remote]);

  // On the map: the place under the centre pin.
  useEffect(() => {
    if (!onMap) return;
    setMapAddr(null);
    const t = setTimeout(() => {
      api<Place>(`/places/reverse?lat=${mapPoint.lat}&lng=${mapPoint.lng}`).then(setMapAddr).catch(() =>
        setMapAddr({ ...mapPoint, name: 'Selected point', address: `${mapPoint.lat.toFixed(5)}, ${mapPoint.lng.toFixed(5)}` }));
    }, 700);
    return () => clearTimeout(t);
  }, [onMap, mapPoint]);

  const title = mode === 'drop' ? 'Where do you want to go? · ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?' : 'Pickup location · ಪಿಕಪ್ ಸ್ಥಳ';
  // Enter: take the best match; if nothing matches, put the typed name on the map to confirm the spot.
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (term.length < 2) return;
    if (results.length && !searching) { onPick(results[0]); return; }
    if (searching) return;
    setCustomName(term); setOnMap(true);
  };

  return (
    <div className="fixed inset-0 z-[1000] bg-white flex flex-col" role="dialog" aria-modal="true" aria-label={title}>
      <div className="p-3 border-b border-gray-100 flex items-center gap-2">
        <button onClick={onClose} className="w-10 h-10 rounded-full hover:bg-gray-100 text-2xl cursor-pointer" aria-label="Back">‹</button>
        <div className="flex-1">
          <p className="text-xs font-bold text-gray-500">{title}</p>
          {!onMap && (
            <form onSubmit={submit}>
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="go" placeholder="Type a place · ಸ್ಥಳದ ಹೆಸರು ಟೈಪ್ ಮಾಡಿ"
                className="w-full text-lg font-semibold outline-none py-1" aria-label="Search places" />
            </form>
          )}
          {onMap && <p className="font-semibold">Move the map to the exact spot</p>}
        </div>
      </div>

      {!onMap ? (
        <div className="flex-1 overflow-y-auto">
          {onDetect && (
            <button onClick={onDetect} className="w-full flex items-center gap-3 px-4 py-4 border-b border-gray-100 hover:bg-gray-50 text-left cursor-pointer">
              <span className="w-10 h-10 rounded-full bg-blue-600 text-white grid place-items-center" aria-hidden>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.2" fill="currentColor" /><path d="M12 1.5v3.2M12 19.3v3.2M1.5 12h3.2M19.3 12h3.2" /></svg>
              </span>
              <span><span className="block font-bold text-blue-700">Detect my current location</span><span className="text-sm text-gray-500">ನನ್ನ ಈಗಿನ ಸ್ಥಳ ಬಳಸಿ</span></span>
            </button>
          )}
          <button onClick={() => setOnMap(true)} className="w-full flex items-center gap-3 px-4 py-4 border-b border-gray-100 hover:bg-gray-50 text-left cursor-pointer">
            <span className="w-10 h-10 rounded-full bg-ylp grid place-items-center text-lg">🗺️</span>
            <span><span className="block font-bold">Choose on map · ನಕ್ಷೆಯಲ್ಲಿ ಆರಿಸಿ</span><span className="text-sm text-gray-500">Pick any point, even if it has no name</span></span>
          </button>
          {q.trim().length >= 2 && (
            <button onClick={() => { setCustomName(q.trim()); setOnMap(true); }} className="w-full flex items-center gap-3 px-4 py-3 border-b border-gray-100 hover:bg-gray-50 text-left cursor-pointer">
              <span className="w-10 h-10 rounded-full bg-gray-900 text-white grid place-items-center text-lg" aria-hidden>➕</span>
              <span><span className="block font-bold">Add “{q.trim()}” yourself</span><span className="text-sm text-gray-500">Not in the list? Press Enter, put the pin on the map and book</span></span>
            </button>
          )}
          <p className="px-4 pt-3 pb-1 text-xs font-bold text-gray-400 uppercase tracking-wider">
            {loadingLocal ? 'Loading places…' : `${mode === 'drop' ? 'Places near your pickup' : 'Places near you'} · nearest first`}
            {searching ? ' · searching…' : ''}
          </p>
          {localWarn && <p className="px-4 text-sm text-amber-700">{localWarn}</p>}
          <ul>
            {results.map((p, i) => (
              <li key={`${p.lat},${p.lng},${i}`}>
                <button onClick={() => onPick(p)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 text-left cursor-pointer">
                  <span className="w-9 h-9 rounded-full bg-gray-100 grid place-items-center shrink-0" aria-hidden>{kindIcon(p.kind)}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold truncate">{p.name || p.address}</span>
                    <span className="block text-xs text-gray-500 truncate">{p.address}</span>
                  </span>
                  {p.distance_km != null && <span className="ml-auto shrink-0 text-xs font-bold text-gray-500 tabular-nums">{km(p.distance_km)}</span>}
                </button>
              </li>
            ))}
          </ul>
          {!loadingLocal && q.trim().length >= 2 && results.length === 0 && !searching && (
            <p className="px-4 py-6 text-sm text-gray-500">No mapped place matches “{q}”. Not every place is on the map yet: use <b>Add “{q.trim()}” yourself</b> above.</p>
          )}
        </div>
      ) : (
        <div className="flex-1 relative">
          <MapView center={center} zoom={16} tileUrl={tileUrl} onMoveEnd={setMapPoint} />
          {/* fixed centre pin */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full z-[500] text-4xl" aria-hidden>{mode === 'drop' ? '📍' : '🟢'}</div>
          <div className="absolute left-0 right-0 bottom-0 z-[600] p-3">
            <div className="bg-white rounded-3xl shadow-xl p-4 space-y-3">
              <p className="text-sm text-gray-500">{mode === 'drop' ? 'Destination' : 'Pickup'}</p>
              <p className="font-bold min-h-6">{mapAddr ? mapAddr.address : 'Finding address…'}</p>
              <label className="block">
                <span className="block text-xs font-bold text-gray-500 mb-1">Place name (optional) — e.g. house name, shop, landmark</span>
                <input value={customName} onChange={(e) => setCustomName(e.target.value.slice(0, 80))} placeholder="Type the place name"
                  className="w-full rounded-2xl border-2 border-gray-200 px-3 py-2 font-semibold outline-none focus:border-ink" />
              </label>
              <Button disabled={!mapAddr} onClick={() => {
                if (!mapAddr) return;
                const name = customName.trim();
                const address = (name ? (mapAddr.address.startsWith('Selected point') || /^\d/.test(mapAddr.address) ? name : `${name}, near ${mapAddr.address}`) : mapAddr.address).slice(0, 240);
                onPick({ ...mapAddr, name: name || mapAddr.name, address, lat: mapPoint.lat, lng: mapPoint.lng });
              }}>CONFIRM THIS POINT</Button>
              <button onClick={() => { setOnMap(false); setCustomName(''); }} className="w-full text-sm text-gray-500 cursor-pointer">Back to search</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
