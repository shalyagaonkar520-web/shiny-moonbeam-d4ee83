import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { LatLng } from '../api';

export type Pin = LatLng & { id: string; kind: 'pickup' | 'drop' | 'driver' | 'me' | 'place' | 'radar'; draggable?: boolean; title?: string; /** Small bubble above the pin, e.g. "My Location". */ label?: string };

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

const COLORS: Record<Pin['kind'], string> = { pickup: '#16a34a', drop: '#dc2626', driver: '#111111', me: '#2563eb', place: '#7c3aed', radar: '#facc15' };

const bubble = (text: string) =>
  `<div style="position:absolute;bottom:100%;left:50%;transform:translate(-50%,-6px);background:#fff;color:#111;font:700 15px/1 system-ui,sans-serif;padding:9px 14px;border-radius:9999px;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.18)">${text}<span style="position:absolute;left:50%;top:100%;margin-left:-6px;border:6px solid transparent;border-top-color:#fff"></span></div>`;

function icon(kind: Pin['kind'], label?: string) {
  if (kind === 'radar') {
    // Searching for a rider: rings and a sweeping beam spreading out from the pickup.
    return L.divIcon({ className: 'ylp-pin', html: '<div class="ylp-radar"><span class="ring"></span><span class="ring"></span><span class="ring"></span><span class="grid"></span><span class="sweep"></span></div>', iconSize: [320, 320], iconAnchor: [160, 160] });
  }
  if (kind === 'driver') {
    // The rider: a scooter on a yellow disc.
    return L.divIcon({
      className: 'ylp-pin',
      html: `<div style="position:relative;width:48px;height:48px;border-radius:9999px;background:#facc15;border:3px solid #111;display:flex;align-items:center;justify-content:center;font-size:26px;box-shadow:0 4px 12px rgba(0,0,0,.35)">🛵${label ? bubble(label) : ''}</div>`,
      iconSize: [48, 48], iconAnchor: [24, 24],
    });
  }
  if (kind === 'pickup') {
    // A person standing on a glowing blue ring.
    return L.divIcon({
      className: 'ylp-pin',
      html: `<div style="position:relative;width:46px;height:62px"><span class="ylp-me-ring"></span>
        <svg width="46" height="62" viewBox="0 0 46 62" style="position:absolute;inset:0;filter:drop-shadow(0 3px 3px rgba(0,0,0,.3))" xmlns="http://www.w3.org/2000/svg">
          <circle cx="23" cy="10" r="8" fill="#f2c39b"/><path d="M15 7c1-6 15-6 16 1-3-2-7-3-16-1z" fill="#1f2937"/>
          <path d="M11 22c0-3 3-5 6-5h12c3 0 6 2 6 5v14h-5v-9h-1v13H17V27h-1v9h-5z" fill="#facc15"/>
          <rect x="17" y="39" width="5" height="17" rx="2" fill="#1e3a8a"/><rect x="24" y="39" width="5" height="17" rx="2" fill="#1e3a8a"/>
          <rect x="15" y="55" width="8" height="4" rx="2" fill="#fff"/><rect x="23" y="55" width="8" height="4" rx="2" fill="#fff"/>
        </svg>${label ? bubble(label) : ''}</div>`,
      iconSize: [46, 62], iconAnchor: [23, 58],
    });
  }
  if (kind === 'me') {
    return L.divIcon({
      className: 'ylp-pin',
      html: `<div style="width:18px;height:18px;border-radius:9999px;background:${COLORS.me};border:3px solid #fff;box-shadow:0 0 0 2px ${COLORS.me}55,0 1px 6px rgba(0,0,0,.4)"></div>`,
      iconSize: [18, 18], iconAnchor: [9, 9],
    });
  }
  const c = kind === 'drop' ? '#16a34a' : COLORS[kind];
  const letter = kind === 'drop' ? 'P' : '';
  return L.divIcon({
    className: 'ylp-pin',
    html: `<div style="position:relative;width:48px;height:64px">
      <span style="position:absolute;left:50%;bottom:0;width:30px;height:12px;margin-left:-15px;border-radius:50%;background:rgba(22,163,74,.35);border:2px solid rgba(255,255,255,.9)"></span>
      <svg width="48" height="60" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg" style="position:absolute;top:0;left:0;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35))"><path d="M17 0C7.6 0 0 7.6 0 17c0 12.8 17 27 17 27s17-14.2 17-27C34 7.6 26.4 0 17 0z" fill="${c}"/><circle cx="17" cy="16" r="10" fill="#fff"/><text x="17" y="21" text-anchor="middle" font-size="14" font-weight="900" font-family="system-ui,sans-serif" fill="${c}">${letter}</text></svg>${label ? bubble(label) : ''}</div>`,
    iconSize: [48, 64], iconAnchor: [24, 60],
  });
}

/** A Leaflet + OpenStreetMap map driven by props. */
export default function MapView({ center, zoom = 15, tileUrl, pins = [], route, routeColor = '#111', fitKey, onMapClick, onPinDrag, onMoveEnd, padBottom = 0, circle, className = '' }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const line = useRef<L.LayerGroup | null>(null);
  const ring = useRef<L.Circle | null>(null);
  const handlers = useRef({ onMapClick, onPinDrag, onMoveEnd });
  handlers.current = { onMapClick, onPinDrag, onMoveEnd };

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], zoom);
    L.control.zoom({ position: 'topright' }).addTo(m);
    m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
    L.tileLayer(tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      // Required by the map data licence; kept small.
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
        mk = L.marker([p.lat, p.lng], { icon: icon(p.kind, p.label), draggable: !!p.draggable, title: p.title, zIndexOffset: p.kind === 'driver' ? 1000 : p.kind === 'radar' ? -1000 : 0, interactive: p.kind !== 'radar', keyboard: p.kind !== 'radar' }).addTo(m);
        const id = p.id;
        mk.on('dragend', () => { const ll = mk!.getLatLng(); handlers.current.onPinDrag?.(id, { lat: ll.lat, lng: ll.lng }); });
        markers.current.set(p.id, mk);
      } else {
        const ll = mk.getLatLng();
        if (ll.lat !== p.lat || ll.lng !== p.lng) mk.setLatLng([p.lat, p.lng]);
        if ((mk.options as { ylpLabel?: string }).ylpLabel !== p.label) { mk.setIcon(icon(p.kind, p.label)); (mk.options as { ylpLabel?: string }).ylpLabel = p.label; }
      }
    }
    for (const [id, mk] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id); }
  }, [pins]);

  // route
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (line.current) { line.current.remove(); line.current = null; }
    if (route && route.length > 1) {
      line.current = L.layerGroup([
        L.polyline(route, { color: routeColor, weight: 18, opacity: 0.28, className: 'ylp-route-glow', interactive: false }),
        L.polyline(route, { color: routeColor, weight: 8, opacity: 0.95, lineCap: 'round', lineJoin: 'round', interactive: false }),
        L.polyline(route, { color: '#bfdbfe', weight: 2, opacity: 0.9, dashArray: '10 10', interactive: false }),
      ]).addTo(m);
    }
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
