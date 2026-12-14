import { query } from './db.js';
import { round } from './util.js';

export async function currentFareSettings(db = { query }) {
  const { rows } = await db.query('SELECT * FROM fare_settings ORDER BY id DESC LIMIT 1');
  return rows[0];
}

/**
 * The only place a fare is worked out. Customer, driver and admin all show what
 * this returns; nothing from the browser is trusted.
 *   fare = max(min_fare, base_fare + per_km * km) + additional_charge
 * Waiting charge is added when the ride is completed.
 */
export function calcFare(settings, distanceKm) {
  const km = Math.max(0, distanceKm);
  const distanceCharge = round(settings.per_km * km);
  const subtotal = round(settings.base_fare + distanceCharge);
  const minApplied = subtotal < settings.min_fare;
  const core = minApplied ? settings.min_fare : subtotal;
  const additional = round(settings.additional_charge || 0);
  const total = Math.round(core + additional); // whole rupees: nobody has paise in change
  return {
    total,
    breakdown: {
      base_fare: settings.base_fare,
      per_km: settings.per_km,
      distance_km: round(km),
      distance_charge: distanceCharge,
      min_fare: settings.min_fare,
      min_fare_applied: minApplied,
      additional_charge: additional,
      additional_label: settings.additional_label || '',
      total,
    },
  };
}

/** Waiting charge: minutes the driver waited at the pickup beyond the free minutes. */
export function calcWaiting(settings, arrivingAt, pickedUpAt) {
  if (!arrivingAt || !pickedUpAt) return 0;
  const mins = (new Date(pickedUpAt) - new Date(arrivingAt)) / 60000;
  const chargeable = Math.max(0, Math.floor(mins - settings.free_wait_minutes));
  return Math.round(chargeable * settings.waiting_per_min);
}
