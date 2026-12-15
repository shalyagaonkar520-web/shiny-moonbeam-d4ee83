import { config } from './config.js';
import { query } from './db.js';
import { haversineKm, HttpError } from './util.js';

// India's rough bounding box. It is a box, so it also takes in border areas of
// neighbouring countries; good enough for "anywhere in India" as a default.
const INDIA = { minLat: 6.4, maxLat: 37.2, minLng: 68.0, maxLng: 97.5 };

let current = { mode: 'india', radius_km: config.serviceRadiusKm, max_trip_km: config.maxTripKm };
const norm = (r) => ({ mode: r.mode, radius_km: Number(r.radius_km), max_trip_km: Number(r.max_trip_km) });

export const serviceArea = () => current;

export async function loadArea() {
  const { rows } = await query('SELECT mode, radius_km, max_trip_km FROM service_area_settings ORDER BY id DESC LIMIT 1');
  if (rows[0]) current = norm(rows[0]);
  return current;
}

export async function saveArea({ mode, radius_km, max_trip_km }, userId) {
  const { rows } = await query(
    'INSERT INTO service_area_settings (mode, radius_km, max_trip_km, updated_by) VALUES ($1, $2, $3, $4) RETURNING id, mode, radius_km, max_trip_km, created_at',
    [mode, radius_km, max_trip_km, userId]);
  current = norm(rows[0]);
  return { ...current, id: rows[0].id, created_at: rows[0].created_at };
}

export function inServiceArea(p) {
  if (current.mode === 'india') {
    return p.lat >= INDIA.minLat && p.lat <= INDIA.maxLat && p.lng >= INDIA.minLng && p.lng <= INDIA.maxLng;
  }
  return haversineKm(config.center, p) <= current.radius_km;
}

export function areaLabel() {
  return current.mode === 'india' ? 'India' : `${current.radius_km} km of Yellapur`;
}

export function assertInArea(p, what) {
  if (inServiceArea(p)) return;
  const msg = current.mode === 'india'
    ? `${what} is outside India. YLP TAXI works only in India.`
    : `${what} is outside the YLP TAXI service area (within ${current.radius_km} km of Yellapur).`;
  throw new HttpError(422, msg, 'out_of_area');
}

/** Public view for the customer app. */
export const publicArea = () => ({ mode: current.mode, radiusKm: current.mode === 'radius' ? current.radius_km : null, maxTripKm: current.max_trip_km, center: config.center });
