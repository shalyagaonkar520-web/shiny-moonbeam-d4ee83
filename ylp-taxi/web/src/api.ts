export type LatLng = { lat: number; lng: number };
export type Place = LatLng & { name?: string; address: string; kind?: string; distance_km?: number };

export type Status =
  | 'BOOKING_CREATED' | 'DRIVER_SEARCHING' | 'DRIVER_ACCEPTED' | 'DRIVER_ARRIVING'
  | 'PICKUP_OTP_VERIFIED' | 'RIDE_IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | 'NO_DRIVER_AVAILABLE';

export type Booking = {
  quick?: boolean;
  id: string; code: string; status: Status;
  pickup: Place; drop: Place;
  distance_km: number; duration_min: number; route_source: string;
  fare: number; waiting_charge: number; final_fare: number | null;
  fare_breakdown: Record<string, number | boolean | string>;
  expires_at: string | null; created_at: string; accepted_at: string | null; arrived_at: string | null;
  picked_up_at: string | null; completed_at: string | null; cancelled_at: string | null;
  cancelled_by: string | null; cancel_reason: string | null;
  // customer view
  otp?: string | null; otp_expired?: boolean; otp_locked?: boolean; pickup_verified?: boolean;
  driver?: { id?: number; name: string; phone: string; vehicle: { type?: string; model?: string; plate?: string; color?: string }; location: (LatLng & { at?: string }) | null } | null;
  // driver/admin view
  customer?: { name: string; phone: string };
  otp_attempts_left?: number;
  actual_distance_km?: number | null;
  travelled_km?: number;
};

export const LIVE: Status[] = ['DRIVER_SEARCHING', 'DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'PICKUP_OTP_VERIFIED', 'RIDE_IN_PROGRESS'];

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'No internet connection. Please try again.');
  }
  let data: any = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new ApiError(res.status, data?.error || `Error ${res.status}`, data?.code);
  return data as T;
}

export const rupees = (n: number | null | undefined) => (n == null ? '–' : `₹${Math.round(n)}`);

export function osmDirections(a: LatLng, b: LatLng) {
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${a.lat}%2C${a.lng}%3B${b.lat}%2C${b.lng}`;
}

/** Google Maps turn-by-turn to a point (opens the Google Maps app on phones that have it). */
export function googleNavUrl(to: LatLng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${to.lat},${to.lng}&travelmode=driving&dir_action=navigate`;
}

type NativeNav = { openNavigation?: (lat: number, lng: number) => void };
const nativeNav = () => (window as unknown as { MintoRider?: NativeNav }).MintoRider;

/**
 * Starts Google Maps navigation. In the Minto Android app it opens Google Maps straight into two-wheeler
 * navigation. In a browser it uses a tab opened during the tap (`pre`), since browsers block tabs opened
 * after a network call; without one it opens a new tab directly.
 */
export function startNavigation(to: LatLng, pre?: Window | null) {
  const n = nativeNav();
  if (n?.openNavigation) {
    try { pre?.close(); n.openNavigation(to.lat, to.lng); return; } catch { /* old app build: fall through */ }
  }
  const url = googleNavUrl(to);
  if (pre && !pre.closed) pre.location.href = url;
  else window.open(url, '_blank', 'noopener');
}

/** Call during the tap, before a network call, so navigation can open afterwards (browsers only). */
export function reserveNavTab(): Window | null {
  if (nativeNav()?.openNavigation) return null;
  try { return window.open('about:blank', '_blank'); } catch { return null; }
}

export function kmBetween(a: LatLng, b: LatLng) {
  const r = (d: number) => (d * Math.PI) / 180;
  const x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}
