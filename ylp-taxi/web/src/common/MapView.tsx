import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { LatLng } from '../api';

export type Pin = LatLng & { id: string; kind: 'pickup' | 'drop' | 'driver' | 'me' | 'place'; draggable?: boolean; title?: string };

type Props = {
  center: LatLng;
  zoom?: number;
  tileUrl?: string;
  pins?: Pin[];
  route?: [number, number][] | null;
  routeColor?: string;
  /** Change this value to re-fit the view around all pins + route. */
  fitKey?: string | number;
  onMapClick?: (p: LatLng) => void;
  onPinDrag?: (id: string, p: LatLng) => void;
  /** Called with the map centre whenever the user stops moving the map. */
  onMoveEnd?: (p: LatLng) => void;
  /** Space (px) covered by a bottom card, kept clear when fitting. */
  padBottom?: number;
  /** Optional circle (e.g. the service area); the view fits around it. */
  circle?: { center: LatLng; radiusKm: number } | null;
  className?: string;
};

const COLORS: Record<Pin['kind'], string> = { pickup: '#16a34a', drop: '#dc2626', driver: '#111111', me: '#2563eb', place: '#7c3aed' };

function icon(kind: Pin['kind']) {
  if (kind === 'driver') {
    return L.divIcon({
      className: 'ylp-pin',
      html: `<div style="width:38px;height:38px;border-radius:9999px;background:#facc15;border:3px solid #111;display:flex;align-items:center;justify-content:center;font-size:20px;box-shadow:0 2px 8px rgba(0,0,0,.35)">🚕</div>`,
      iconSize: [38, 38], iconAnchor: [19, 19],
    });
  }
  if (kind === 'me') {
    return L.divIcon({
      className: 'ylp-pin',
      html: `<div style="width:18px;height:18px;border-radius:9999px;background:${COLORS.me};border:3px solid #fff;box-shadow:0 0 0 2px ${COLORS.me}55,0 1px 6px rgba(0,0,0,.4)"></div>`,
      iconSize: [18, 18], iconAnchor: [9, 9],
    });
  }
  const c = COLORS[kind];
  const letter = kind === 'pickup' ? 'P' : kind === 'drop' ? 'D' : '';
  return L.divIcon({
    className: 'ylp-pin',
    html: `<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M17 0C7.6 0 0 7.6 0 17c0 12.8 17 27 17 27s17-14.2 17-27C34 7.6 26.4 0 17 0z" fill="${c}"/><circle cx="17" cy="17" r="9" fill="#fff"/><text x="17" y="21.5" text-anchor="middle" font-size="12" font-weight="800" font-family="system-ui,sans-serif" fill="${c}">${letter}</text></svg>`,
    iconSize: [34, 44], iconAnchor: [17, 44],
  });
}

/** A Leaflet + OpenStreetMap map driven by props. */
export default function MapView({ center, zoom = 15, tileUrl, pins = [], route, routeColor = '#111', fitKey, onMapClick, onPinDrag, onMoveEnd, padBottom = 0, circle, className = '' }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const line = useRef<L.Polyline | null>(null);
  const ring = useRef<L.Circle | null>(null);
  const handlers = useRef({ onMapClick, onPinDrag, onMoveEnd });
  handlers.current = { onMapClick, onPinDrag, onMoveEnd };

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], zoom);
    L.control.zoom({ position: 'topright' }).addTo(m);
    L.tileLayer(tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => handlers.current.onMapClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    m.on('moveend', () => { const c = m.getCenter(); handlers.current.onMoveEnd?.({ lat: c.lat, lng: c.lng }); });
    map.current = m;
    // The container may have been sized after mount (bottom sheets, modals).
    setTimeout(() => m.invalidateSize(), 50);
    return () => { m.remove(); map.current = null; markers.current.clear(); line.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // pins
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>();
    for (const p of pins) {
      seen.add(p.id);
      let mk = markers.current.get(p.id);
      if (!mk) {
        mk = L.marker([p.lat, p.lng], { icon: icon(p.kind), draggable: !!p.draggable, title: p.title, zIndexOffset: p.kind === 'driver' ? 1000 : 0 }).addTo(m);
        const id = p.id;
        mk.on('dragend', () => { const ll = mk!.getLatLng(); handlers.current.onPinDrag?.(id, { lat: ll.lat, lng: ll.lng }); });
        markers.current.set(p.id, mk);
      } else {
        const ll = mk.getLatLng();
        if (ll.lat !== p.lat || ll.lng !== p.lng) mk.setLatLng([p.lat, p.lng]);
      }
    }
    for (const [id, mk] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id); }
  }, [pins]);

  // route
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (line.current) { line.current.remove(); line.current = null; }
    if (route && route.length > 1) line.current = L.polyline(route, { color: routeColor, weight: 5, opacity: 0.85 }).addTo(m);
  }, [route, routeColor]);

  // circle
  const cLat = circle?.center.lat, cLng = circle?.center.lng, cKm = circle?.radiusKm;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (ring.current) { ring.current.remove(); ring.current = null; }
    if (cLat == null || cLng == null || !cKm || cKm <= 0) return;
    ring.current = L.circle([cLat, cLng], { radius: cKm * 1000, color: '#111', weight: 2, fillColor: '#facc15', fillOpacity: 0.2 }).addTo(m);
    m.fitBounds(ring.current.getBounds(), { padding: [20, 20] });
  }, [cLat, cLng, cKm]);

  // fit
  useEffect(() => {
    const m = map.current;
    if (!m || fitKey === undefined) return;
    const pts: [number, number][] = pins.map((p) => [p.lat, p.lng]);
    if (route) pts.push(...route);
    const bottom = Math.min(padBottom, m.getSize().y * 0.7);
    if (pts.length === 1) {
      m.setView(pts[0], Math.max(m.getZoom(), 16));
      if (bottom) m.panBy([0, bottom / 2], { animate: false });
    } else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 90], paddingBottomRight: [40, bottom + 40], maxZoom: 17 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  return <div ref={el} className={`w-full h-full ${className}`} />;
}
