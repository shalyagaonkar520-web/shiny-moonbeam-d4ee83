import { useEffect, useState } from 'react';
import { kmBetween, rupees, type LatLng } from '../api';

/**
 * Keeps the route line glued to the rider: starts it at the rider's live position, drops the part of the road
 * already passed, and measures what is left. `off` is how far (km) the rider is from the road line, so the
 * caller can fetch a new route when they take another way.
 */
export function followLine(geom: [number, number][] | null, pos: LatLng | null): { line: [number, number][] | null; km: number | null; off: number } {
  if (!pos) return { line: geom, km: null, off: 0 };
  if (!geom || geom.length < 2) return { line: null, km: null, off: 0 };
  let best = 0, bestD = Infinity;
  for (let i = 0; i < geom.length; i++) {
    const d = kmBetween(pos, { lat: geom[i][0], lng: geom[i][1] });
    if (d < bestD) { bestD = d; best = i; }
  }
  const line: [number, number][] = [[pos.lat, pos.lng], ...geom.slice(best + 1)];
  if (line.length < 2) line.push(geom[geom.length - 1]);
  let km = 0;
  for (let i = 1; i < line.length; i++) km += kmBetween({ lat: line[i - 1][0], lng: line[i - 1][1] }, { lat: line[i][0], lng: line[i][1] });
  return { line, km: Math.round(km * 10) / 10, off: bestD };
}

/** Scooter speed used for arrival times in town. */
export const ETA_KMH = 25;
export const etaMin = (km: number | null) => (km == null ? null : Math.max(1, Math.round((km / ETA_KMH) * 60)));

/** Same formula as the server (fare.js): max(min, base + per_km × km) + extra, whole rupees. */
export const meterFare = (f: Partial<Record<string, unknown>> | undefined, km: number) => {
  const n = (k: string) => Number(f?.[k] ?? 0);
  return Math.round(Math.max(n('min_fare'), n('base_fare') + n('per_km') * Math.max(0, km)) + n('additional_charge'));
};

/** Live meter: km travelled so far and the fare for it. */
export function Meter({ km, breakdown }: { km: number; breakdown: Record<string, number | boolean | string> }) {
  return (
    <div className="rounded-2xl bg-ink text-white p-3 grid grid-cols-2 gap-2 text-center" aria-live="polite">
      <div><p className="text-[11px] font-bold text-white/60">TRAVELLED</p><p className="text-2xl font-black tabular-nums">{km.toFixed(2)} km</p></div>
      <div><p className="text-[11px] font-bold text-ylp/80">FARE SO FAR</p><p className="text-2xl font-black tabular-nums text-ylp">{rupees(meterFare(breakdown, km))}</p></div>
      <p className="col-span-2 text-[11px] text-white/60">₹{Number(breakdown.per_km)} per km · goes up as you travel</p>
    </div>
  );
}

const digits = (p: string) => p.replace(/\D/g, '');
const wa = (p: string) => { const d = digits(p); return d.length === 10 ? '91' + d : d; };
/** Call, SMS and WhatsApp buttons for a phone number. */
export function Contact({ phone, who }: { phone: string; who: string }) {
  const btn = 'flex-1 rounded-2xl py-3 font-black text-center text-sm';
  return (
    <div className="space-y-1">
      <p className="text-center text-sm">Phone: <b className="tabular-nums">{phone}</b></p>
      <div className="flex gap-2">
        <a href={`tel:${digits(phone)}`} className={`${btn} bg-green-600 text-white`} aria-label={`Call the ${who}`}>📞 CALL</a>
        <a href={`sms:${digits(phone)}`} className={`${btn} bg-gray-900 text-white`} aria-label={`Text the ${who}`}>💬 SMS</a>
        <a href={`https://wa.me/${wa(phone)}`} target="_blank" rel="noreferrer" className={`${btn} bg-[#25D366] text-white`} aria-label={`WhatsApp the ${who}`}>WhatsApp</a>
      </div>
    </div>
  );
}

/** Seconds left until a time, ticking. */
export function useCountdown(until: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!until) return null;
  return Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
}
