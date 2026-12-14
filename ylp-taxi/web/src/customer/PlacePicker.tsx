import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type LatLng, type Place } from '../api';
import MapView from '../common/MapView';
import { Button } from '../common/ui';

type Props = {
  mode: 'pickup' | 'drop';
  center: LatLng;
  tileUrl?: string;
  onPick: (p: Place) => void;
  onClose: () => void;
};

// Loaded once per page: every named place OpenStreetMap has inside Yellapur.
let allPlaces: Promise<{ places: Place[]; warning?: string }> | null = null;
const loadAll = () => (allPlaces ??= api<{ places: Place[]; warning?: string }>('/places/all').catch(() => ({ places: [], warning: 'Could not load places.' })));

const KIND_ICON: [RegExp, string][] = [
  [/bus_station|bus_stop|public_transport/, '🚌'], [/hospital|clinic|doctors|pharmacy|healthcare/, '🏥'],
  [/school|college|university|kindergarten/, '🏫'], [/place_of_worship/, '🛕'], [/bank|atm/, '🏦'],
  [/restaurant|cafe|fast_food|food/, '🍽️'], [/shop/, '🛍️'], [/fuel/, '⛽'], [/police|townhall|government|office/, '🏛️'],
  [/hotel|guest_house|lodging/, '🏨'], [/place=village|place=hamlet|place=suburb|place=neighbourhood|place=locality/, '🏘️'],
  [/highway/, '🛣️'],
];
const kindIcon = (k?: string) => KIND_ICON.find(([r]) => r.test(k || ''))?.[1] || '📍';

export default function PlacePicker({ mode, center, tileUrl, onPick, onClose }: Props) {
  const [q, setQ] = useState('');
  const [local, setLocal] = useState<Place[]>([]);
  const [localWarn, setLocalWarn] = useState<string | undefined>();
  const [loadingLocal, setLoadingLocal] = useState(true);
  const [remote, setRemote] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [onMap, setOnMap] = useState(false);
  const [mapPoint, setMapPoint] = useState<LatLng>(center);
  const [mapAddr, setMapAddr] = useState<Place | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadAll().then((r) => { setLocal(r.places); setLocalWarn(r.warning); }).finally(() => setLoadingLocal(false));
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  // Ask OpenStreetMap (Nominatim) too, a moment after typing stops.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) { setRemote([]); return; }
    setSearching(true);
    const t = setTimeout(() => {
      api<{ places: Place[] }>(`/places/search?q=${encodeURIComponent(term)}`)
        .then((r) => setRemote(r.places))
        .catch(() => setRemote([]))
        .finally(() => setSearching(false));
    }, 700);
    return () => clearTimeout(t);
  }, [q]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const mine = term ? local.filter((p) => (p.name || p.address).toLowerCase().includes(term)) : local;
    const seen = new Set(mine.map((p) => `${(p.name || '').toLowerCase()}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`));
    const extra = remote.filter((p) => !seen.has(`${(p.name || '').toLowerCase()}|${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`));
    return [...mine.slice(0, term ? 60 : 150), ...extra];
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

  const title = mode === 'drop' ? 'Where to?' : 'Pickup point';

  return (
    <div className="fixed inset-0 z-[1000] bg-white flex flex-col" role="dialog" aria-modal="true" aria-label={title}>
      <div className="p-3 border-b border-gray-100 flex items-center gap-2">
        <button onClick={onClose} className="w-10 h-10 rounded-full hover:bg-gray-100 text-2xl cursor-pointer" aria-label="Back">‹</button>
        <div className="flex-1">
          <p className="text-xs font-bold text-gray-500">{title}</p>
          {!onMap && (
            <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search village, street, shop, school, hospital…"
              className="w-full text-base font-semibold outline-none py-1" aria-label="Search places" />
          )}
          {onMap && <p className="font-semibold">Move the map to the exact spot</p>}
        </div>
      </div>

      {!onMap ? (
        <div className="flex-1 overflow-y-auto">
          <button onClick={() => setOnMap(true)} className="w-full flex items-center gap-3 px-4 py-4 border-b border-gray-100 hover:bg-gray-50 text-left cursor-pointer">
            <span className="w-10 h-10 rounded-full bg-ylp grid place-items-center text-lg">🗺️</span>
            <span><span className="block font-bold">Choose on map</span><span className="text-sm text-gray-500">Pick any point, even if it has no name</span></span>
          </button>
          <p className="px-4 pt-3 pb-1 text-xs font-bold text-gray-400 uppercase tracking-wider">
            {loadingLocal ? 'Loading Yellapur places…' : `${local.length} places mapped in Yellapur on OpenStreetMap`}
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
                </button>
              </li>
            ))}
          </ul>
          {!loadingLocal && q.trim().length >= 2 && results.length === 0 && !searching && (
            <p className="px-4 py-6 text-sm text-gray-500">No mapped place matches “{q}”. Not every place is on OpenStreetMap yet: use <b>Choose on map</b>.</p>
          )}
          <p className="px-4 py-4 text-[11px] text-gray-400">Place data © OpenStreetMap contributors (ODbL).</p>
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
              <Button disabled={!mapAddr} onClick={() => mapAddr && onPick({ ...mapAddr, lat: mapPoint.lat, lng: mapPoint.lng })}>CONFIRM THIS POINT</Button>
              <button onClick={() => setOnMap(false)} className="w-full text-sm text-gray-500 cursor-pointer">Back to search</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
