import { config } from './config.js';
import { query, tx } from './db.js';
import { HttpError, haversineKm, round } from './util.js';
import { currentFareSettings, calcFare, calcWaiting } from './fare.js';
import { newOtp, otpHash, otpMatches, otpEncrypt, otpDecrypt } from './otp.js';
import { route } from './geo.js';
import { assertInArea, serviceArea } from './area.js';
import { rideRules } from './rules.js';
import { emitTo } from './realtime.js';
import { notifyBoth } from './telegram.js';

export const LIVE = ['DRIVER_SEARCHING', 'DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'PICKUP_OTP_VERIFIED', 'RIDE_IN_PROGRESS'];
export const DRIVER_ACTIVE = ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'PICKUP_OTP_VERIFIED', 'RIDE_IN_PROGRESS'];

// Every legal move. Anything else is refused, whoever asks.
export const TRANSITIONS = {
  BOOKING_CREATED: ['DRIVER_SEARCHING', 'CANCELLED'],
  DRIVER_SEARCHING: ['DRIVER_ACCEPTED', 'CANCELLED', 'EXPIRED', 'NO_DRIVER_AVAILABLE'],
  // Back to DRIVER_SEARCHING: the rider dropped the ride before pickup, so it is offered to the other riders.
  DRIVER_ACCEPTED: ['DRIVER_ARRIVING', 'CANCELLED', 'DRIVER_SEARCHING'],
  DRIVER_ARRIVING: ['PICKUP_OTP_VERIFIED', 'CANCELLED', 'DRIVER_SEARCHING'],
  PICKUP_OTP_VERIFIED: ['RIDE_IN_PROGRESS'],
  RIDE_IN_PROGRESS: ['COMPLETED'],
};

const BOOKING_SQL = `
  SELECT b.*, c.name AS customer_name, c.phone AS customer_phone,
         u.name AS driver_name, u.phone AS driver_phone,
         d.last_lat, d.last_lng, d.last_seen_at,
         v.type AS v_type, v.make_model AS v_model, v.plate AS v_plate, v.color AS v_color,
         o.verified_at AS otp_verified_at, o.attempts AS otp_attempts, o.expires_at AS otp_expires_at,
         o.otp_enc, o.regenerated_count,
         (b.status = 'DRIVER_ACCEPTED' AND EXISTS (SELECT 1 FROM bookings x WHERE x.driver_id = b.driver_id AND x.id <> b.id
            AND (x.status IN ('DRIVER_ARRIVING','PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS')
                 OR (x.status = 'DRIVER_ACCEPTED' AND (x.accepted_at, x.id) < (b.accepted_at, b.id))))) AS queued
    FROM bookings b
    JOIN customers c ON c.id = b.customer_id
    LEFT JOIN drivers d ON d.id = b.driver_id
    LEFT JOIN users u ON u.id = d.user_id
    LEFT JOIN vehicles v ON v.id = b.vehicle_id
    LEFT JOIN ride_otp o ON o.booking_id = b.id`;

export async function loadBooking(id, db = { query }) {
  const { rows } = await db.query(BOOKING_SQL + ' WHERE b.id = $1', [id]);
  return rows[0] || null;
}
/** A rider's live rides in order: the one under way first, then the next ones as they were accepted. */
export async function driverRides(driverId, db = { query }) {
  const { rows } = await db.query(
    `${BOOKING_SQL} WHERE b.driver_id = $1 AND b.status = ANY($2) ORDER BY (b.status = 'DRIVER_ACCEPTED'), b.accepted_at, b.id`, [driverId, DRIVER_ACTIVE]);
  return rows;
}
export async function loadBookingByCode(code) {
  const { rows } = await query(BOOKING_SQL + ' WHERE b.code = $1', [code]);
  return rows[0] || null;
}

// ---- what each audience may see -------------------------------------------------
const common = (b) => ({
  id: b.id, code: b.code, status: b.status, quick: !!b.quick,
  pickup: { lat: b.pickup_lat, lng: b.pickup_lng, address: b.pickup_address },
  drop: { lat: b.drop_lat, lng: b.drop_lng, address: b.drop_address },
  distance_km: b.distance_km, duration_min: b.duration_min, route_source: b.route_source,
  fare: b.fare, waiting_charge: b.waiting_charge, final_fare: b.final_fare, fare_breakdown: b.fare_breakdown,
  expires_at: b.expires_at, created_at: b.created_at, accepted_at: b.accepted_at, arrived_at: b.arrived_at,
  picked_up_at: b.picked_up_at, completed_at: b.completed_at, cancelled_at: b.cancelled_at,
  cancelled_by: b.cancelled_by, cancel_reason: b.cancel_reason,
  travelled_km: b.travelled_km != null ? Number(b.travelled_km) : 0,
  actual_distance_km: b.actual_distance_km != null ? Number(b.actual_distance_km) : null,
});

export function customerView(b) {
  const showOtp = rideRules().otp_required && b.otp_enc && !b.otp_verified_at && ['DRIVER_SEARCHING', 'DRIVER_ACCEPTED', 'DRIVER_ARRIVING'].includes(b.status);
  let otp = null;
  if (showOtp) { try { otp = otpDecrypt(b.otp_enc); } catch { otp = null; } }
  return {
    ...common(b),
    otp,
    otp_expired: !!(b.otp_expires_at && new Date(b.otp_expires_at) < new Date()),
    otp_locked: (b.otp_attempts || 0) >= config.otpMaxAttempts,
    pickup_verified: !!b.otp_verified_at,
    queued: !!b.queued, // the rider is finishing another ride first
    driver: b.driver_id && DRIVER_ACTIVE.concat(['COMPLETED']).includes(b.status)
      ? {
          name: b.driver_name, phone: b.driver_phone,
          vehicle: { type: b.v_type, model: b.v_model, plate: b.v_plate, color: b.v_color },
          // Not while the rider is still carrying someone else.
          location: b.last_lat != null && !b.queued ? { lat: b.last_lat, lng: b.last_lng, at: b.last_seen_at } : null,
        }
      : null,
  };
}

export function driverView(b) {
  return {
    ...common(b),
    customer: { name: b.customer_name, phone: b.customer_phone },
    pickup_verified: !!b.otp_verified_at,
    otp_required: rideRules().otp_required,
    otp_attempts_left: Math.max(0, config.otpMaxAttempts - (b.otp_attempts || 0)),
  };
}

// A request seen before anyone has accepted it: no customer identity.
export const offerView = (b) => ({
  id: b.id, code: b.code, status: b.status, quick: !!b.quick,
  pickup: { lat: b.pickup_lat, lng: b.pickup_lng, address: b.pickup_address },
  drop: { lat: b.drop_lat, lng: b.drop_lng, address: b.drop_address },
  distance_km: b.distance_km, duration_min: b.duration_min, fare: b.fare, expires_at: b.expires_at,
});

export const adminView = (b) => ({
  ...common(b),
  customer: { name: b.customer_name, phone: b.customer_phone },
  driver: b.driver_id ? { id: b.driver_id, name: b.driver_name, phone: b.driver_phone, vehicle: { type: b.v_type, model: b.v_model, plate: b.v_plate }, location: b.last_lat != null ? { lat: b.last_lat, lng: b.last_lng } : null } : null,
});

// ---- tell everyone who needs to know -------------------------------------------
export async function publish(id, { fresh = false } = {}) {
  const b = await loadBooking(id);
  if (!b) return;
  emitTo(`customer:${b.customer_id}`, 'booking:update', customerView(b));
  if (b.driver_id) emitTo(`driver:${b.driver_id}`, 'booking:update', driverView(b));
  emitTo('admins', 'booking:update', adminView(b));
  if (fresh && b.status === 'DRIVER_SEARCHING') emitTo('drivers', 'ride:new', offerView(b));
  if (b.status !== 'DRIVER_SEARCHING') emitTo('drivers', 'ride:gone', { id: b.id, status: b.status });
  return b;
}

/** The rider's current ride ended or changed hands: tell everyone waiting for that rider where they stand now. */
async function publishNext(driverId) {
  if (!driverId) return;
  for (const r of await driverRides(driverId)) if (r.status === 'DRIVER_ACCEPTED') await publish(r.id);
}

async function history(db, bookingId, from, to, actorType, actorId, note) {
  await db.query('INSERT INTO ride_history (booking_id, from_status, to_status, actor_type, actor_id, note) VALUES ($1,$2,$3,$4,$5,$6)',
    [bookingId, from, to, actorType, actorId ?? null, note ?? null]);
}

/** Move a booking from one status to the next, only if it is still in `from`. */
async function move(db, id, from, to, actor, note, set = {}) {
  if (!TRANSITIONS[from]?.includes(to)) throw new HttpError(409, `Cannot go from ${from} to ${to}.`, 'bad_transition');
  const cols = Object.keys(set);
  const sets = cols.map((c, i) => `${c} = $${i + 4}`).join(', ');
  const { rows } = await db.query(
    `UPDATE bookings SET status = $2, updated_at = now()${sets ? ', ' + sets : ''} WHERE id = $1 AND status = $3 RETURNING *`,
    [id, to, from, ...cols.map((c) => set[c])]
  );
  if (!rows[0]) throw new HttpError(409, 'This ride has already changed. Please refresh.', 'stale');
  await history(db, id, from, to, actor.type, actor.id, note);
  return rows[0];
}

const money = (n) => `₹${Math.round(n)}`;

// ---- quote + create ---------------------------------------------------------------
export async function quote(pickup, drop) {
  assertInArea(pickup, 'Pickup');
  assertInArea(drop, 'Destination');
  const r = await route(pickup, drop);
  const maxTrip = serviceArea().max_trip_km;
  if (r.distanceKm > maxTrip) throw new HttpError(422, `Trips are limited to ${maxTrip} km.`, 'too_far');
  if (r.distanceKm < 0.05) throw new HttpError(422, 'Pickup and destination are the same place.', 'same_place');
  const settings = await currentFareSettings();
  const fare = calcFare(settings, r.distanceKm);
  return { route: r, settings, fare };
}

export const QUICK_DROP = 'Quick ride: customer tells the rider where to go';
/** Quick ride: pickup only. The fare is the meter (₹/km travelled); the shown price is the minimum. */
async function quickQuote(pickup) {
  assertInArea(pickup, 'Pickup');
  const settings = await currentFareSettings();
  return { route: { distanceKm: 0, durationMin: 0, source: 'quick' }, settings, fare: calcFare(settings, 0) };
}

export async function createBooking(customer, { pickup, drop, expected_fare, quick = false }) {
  if (quick) drop = { lat: pickup.lat, lng: pickup.lng, address: QUICK_DROP };
  const q = quick ? await quickQuote(pickup) : await quote(pickup, drop);
  // Never book at a price the customer did not see.
  if (expected_fare != null && Math.round(expected_fare) !== q.fare.total) {
    throw new HttpError(409, `The fare is now ₹${q.fare.total}. Please check and book again.`, 'fare_changed');
  }
  const otp = newOtp();
  let id;
  try {
    id = await tx(async (db) => {
      const code = 'YLP' + (await db.query("SELECT nextval('booking_code_seq') AS n")).rows[0].n;
      const { rows } = await db.query(
        `INSERT INTO bookings (code, customer_id, status, pickup_lat, pickup_lng, pickup_address, drop_lat, drop_lng, drop_address,
                               distance_km, duration_min, route_source, fare, fare_breakdown, fare_settings_id, quick)
         VALUES ($1,$2,'BOOKING_CREATED',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        [code, customer.id, pickup.lat, pickup.lng, pickup.address, drop.lat, drop.lng, drop.address,
         q.route.distanceKm, q.route.durationMin, q.route.source, q.fare.total, q.fare.breakdown, q.settings.id, !!quick]
      );
      const bid = rows[0].id;
      await history(db, bid, null, 'BOOKING_CREATED', 'customer', customer.id, null);
      await db.query(
        `INSERT INTO ride_otp (booking_id, otp_hash, otp_enc, expires_at) VALUES ($1,$2,$3, now() + ($4 || ' minutes')::interval)`,
        [bid, otpHash(bid, otp), otpEncrypt(otp), String(config.otpTtlMin)]
      );
      await move(db, bid, 'BOOKING_CREATED', 'DRIVER_SEARCHING', { type: 'system' }, null,
        { expires_at: new Date(Date.now() + config.searchTimeoutSec * 1000) });
      return bid;
    });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'You already have a ride in progress.', 'live_ride_exists');
    throw e;
  }
  const b = await publish(id, { fresh: true });
  notifyBoth(
    `🛵 NEW YLP TAXI BOOKING\n\nBooking ID: #${b.code}\n\nCustomer: ${b.customer_name || '-'}\nPhone: ${b.customer_phone || '-'}\n\nPickup: ${b.pickup_address}${b.quick ? `\n\n⚡ QUICK RIDE: no destination set, customer tells the rider.\n\nFare: ₹${Number(b.fare_breakdown?.per_km ?? 0)}/km by the meter (minimum ${money(b.fare)})` : `\n\nDestination: ${b.drop_address}\n\nDistance: ${b.distance_km} KM\n\nFare: about ${money(b.fare)} (₹${Number(b.fare_breakdown?.per_km ?? 0)}/km, final fare by the meter)`}\n\nStatus: Waiting for driver acceptance.`,
    b.id
  );
  return b;
}

// ---- driver actions ---------------------------------------------------------------
export const MAX_RIDES_PER_DRIVER = 3; // the one under way plus two next
export async function acceptBooking(driver, bookingId) {
  const id = await tx(async (db) => {
    const dr = (await db.query('SELECT d.id, d.is_online, u.active FROM drivers d JOIN users u ON u.id = d.user_id WHERE d.id = $1 FOR UPDATE OF d', [driver.id])).rows[0];
    if (!dr || !dr.active) throw new HttpError(403, 'Driver account is not active.');
    if (!dr.is_online) throw new HttpError(409, 'Go online to accept rides.', 'offline');
    // The driver row is locked above, so two quick taps cannot both pass this count.
    const held = (await db.query('SELECT count(*)::int AS n FROM bookings WHERE driver_id = $1 AND status = ANY($2)', [driver.id, DRIVER_ACTIVE])).rows[0].n;
    if (held >= MAX_RIDES_PER_DRIVER) throw new HttpError(409, `You already have ${held} rides. Finish one first.`, 'driver_busy');
    const veh = (await db.query('SELECT id FROM vehicles WHERE driver_id = $1 AND active ORDER BY id LIMIT 1', [driver.id])).rows[0];
    // The one atomic step: whoever's UPDATE finds the ride still unassigned wins.
    const { rows } = await db.query(
      `UPDATE bookings SET status = 'DRIVER_ACCEPTED', driver_id = $2, vehicle_id = $3, accepted_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'DRIVER_SEARCHING' AND driver_id IS NULL AND expires_at > now()
          AND NOT EXISTS (SELECT 1 FROM ride_rejections r WHERE r.booking_id = $1 AND r.driver_id = $2) RETURNING id`,
      [bookingId, driver.id, veh?.id ?? null]
    );
    if (!rows[0]) throw new HttpError(409, 'Sorry, this ride was already taken or is no longer available.', 'taken');
    await history(db, bookingId, 'DRIVER_SEARCHING', 'DRIVER_ACCEPTED', 'driver', driver.id, null);
    return bookingId;
  });
  const b = await publish(id);
  notifyBoth(`✅ DRIVER ACCEPTED${b.queued ? ' (next ride, after the current one)' : ''}\n\nBooking ID: #${b.code}\nCustomer: ${b.customer_name || '-'} (${b.customer_phone || '-'})\nDriver: ${b.driver_name} (${b.driver_phone || 'no phone'})\nPickup: ${b.pickup_address}`, id);
  return b;
}

export async function rejectBooking(driver, bookingId) {
  await query('INSERT INTO ride_rejections (booking_id, driver_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [bookingId, driver.id]);
}

async function ownRide(db, driver, bookingId, status) {
  const b = (await db.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId])).rows[0];
  if (!b || b.driver_id !== driver.id) throw new HttpError(404, 'Ride not found.');
  if (status && b.status !== status) throw new HttpError(409, `This ride is ${b.status.replace(/_/g, ' ').toLowerCase()}.`, 'stale');
  return b;
}

export async function startPickup(driver, bookingId) {
  await tx(async (db) => {
    await ownRide(db, driver, bookingId, 'DRIVER_ACCEPTED');
    await move(db, bookingId, 'DRIVER_ACCEPTED', 'DRIVER_ARRIVING', { type: 'driver', id: driver.id }, null, { arriving_at: new Date() });
    // This customer may have waited for an earlier ride to finish: their code must still work at the door.
    await db.query("UPDATE ride_otp SET expires_at = GREATEST(expires_at, now() + ($2 || ' minutes')::interval) WHERE booking_id = $1 AND verified_at IS NULL", [bookingId, String(config.otpTtlMin)]);
  }).catch((e) => {
    if (e.code === '23505') throw new HttpError(409, 'Finish your current ride first.', 'driver_busy');
    throw e;
  });
  const b = await publish(bookingId);
  await publishNext(driver.id);
  return b;
}

/** One tap at the pickup: no code. Still refused when the rider is not near the customer (admin rule). */
export async function beginRide(driver, bookingId) {
  if (rideRules().otp_required) throw new HttpError(400, 'Enter the 4-digit code.', 'otp_required');
  const b = (await query('SELECT status FROM bookings WHERE id = $1 AND driver_id = $2', [bookingId, driver.id])).rows[0];
  if (b?.status === 'DRIVER_ACCEPTED') await startPickup(driver, bookingId);
  return verifyPickupOtp(driver, bookingId, null);
}

/** code null = no code needed (only beginRide does this). */
export async function verifyPickupOtp(driver, bookingId, code) {
  const outcome = await tx(async (db) => {
    const b = await ownRide(db, driver, bookingId, 'DRIVER_ARRIVING');
    const o = (await db.query('SELECT * FROM ride_otp WHERE booking_id = $1 FOR UPDATE', [bookingId])).rows[0];
    if (!o) throw new HttpError(500, 'No pickup code on this ride.');
    if (o.verified_at) throw new HttpError(409, 'Pickup is already verified.');
    if (code != null && new Date(o.expires_at) < new Date()) return { error: new HttpError(410, 'This code has expired. Ask the customer to generate a new one.', 'otp_expired') };
    if (code != null && o.attempts >= config.otpMaxAttempts) return { error: new HttpError(429, 'Too many wrong codes. Ask the customer to generate a new one.', 'otp_locked') };

    const rules = rideRules();
    if (rules.otp_near_required) {
      const err = await farFrom(db, driver, { lat: b.pickup_lat, lng: b.pickup_lng }, rules.otp_near_m, 'pickup', 'Reach the customer first.');
      if (err) return { error: err };
    }

    if (code != null && !otpMatches(bookingId, String(code), o.otp_hash)) {
      const attempts = o.attempts + 1;
      await db.query('UPDATE ride_otp SET attempts = $2, updated_at = now() WHERE booking_id = $1', [bookingId, attempts]);
      const left = Math.max(0, config.otpMaxAttempts - attempts);
      return { error: new HttpError(400, left ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask the customer to generate a new one.', left ? 'otp_wrong' : 'otp_locked') };
    }
    await db.query('UPDATE ride_otp SET verified_at = now(), updated_at = now() WHERE booking_id = $1', [bookingId]);
    const actor = { type: 'driver', id: driver.id };
    await move(db, bookingId, 'DRIVER_ARRIVING', 'PICKUP_OTP_VERIFIED', actor, code != null ? 'OTP verified' : 'Started by the rider');
    await move(db, bookingId, 'PICKUP_OTP_VERIFIED', 'RIDE_IN_PROGRESS', actor, null, { picked_up_at: new Date() });
    // The distance count starts where the driver is now.
    await db.query(`UPDATE bookings b SET travelled_km = 0, track_lat = d.last_lat, track_lng = d.last_lng, track_at = now()
                      FROM drivers d WHERE b.id = $1 AND d.id = $2`, [bookingId, driver.id]);
    return { ok: true };
  });
  if (outcome.error) throw outcome.error;
  const b = await publish(bookingId);
  notifyBoth(`🔐 RIDE STARTED\n\nBooking ID: #${b.code}\nDriver: ${b.driver_name}\nRide is now in progress.`, bookingId);
  return b;
}

/** Error if the driver's last known spot is more than maxM metres from `target`, or unknown. */
async function farFrom(db, driver, target, maxM, placeName, hint) {
  const d = (await db.query('SELECT last_lat, last_lng, last_seen_at FROM drivers WHERE id = $1', [driver.id])).rows[0];
  const fresh = d?.last_lat != null && d.last_seen_at && Date.now() - new Date(d.last_seen_at) < config.driverStaleSec * 1000;
  if (!fresh) return new HttpError(409, `Turn on location so we can confirm you are at the ${placeName}.`, 'no_location');
  const m = haversineKm({ lat: d.last_lat, lng: d.last_lng }, target) * 1000;
  if (m > maxM) return new HttpError(409, `You are ${Math.round(m)} m from the ${placeName}. ${hint}`, `too_far_from_${placeName}`);
  return null;
}

export async function completeRide(driver, bookingId) {
  const outcome = await tx(async (db) => {
    const b = await ownRide(db, driver, bookingId, 'RIDE_IN_PROGRESS');
    const rules = rideRules();
    if (rules.complete_near_required && !b.quick) { // a quick ride has no set destination
      const err = await farFrom(db, driver, { lat: b.drop_lat, lng: b.drop_lng }, rules.complete_near_m, 'destination', 'Reach the destination first.');
      if (err) return { error: err };
    }
    const settings = (await db.query('SELECT * FROM fare_settings WHERE id = $1', [b.fare_settings_id])).rows[0];
    const now = new Date();
    const waiting = calcWaiting(settings, b.arrived_at, b.picked_up_at);
    const counted = (await db.query('SELECT count(*)::int AS n FROM ride_locations WHERE booking_id = $1 AND counted', [bookingId])).rows[0].n;
    const km = Number(b.travelled_km || 0);
    // Meter: the fare is worked out from the km actually travelled (GPS). Without usable GPS, the quoted fare.
    const metered = counted > 0 && km >= 0.05 ? calcFare(settings, km).total : Number(b.fare);
    await move(db, bookingId, 'RIDE_IN_PROGRESS', 'COMPLETED', { type: 'driver', id: driver.id }, null, {
      completed_at: now, waiting_charge: waiting, final_fare: Math.round(metered + waiting),
      actual_distance_km: counted > 0 ? round(km, 2) : null,
    });
    return { ok: true };
  });
  if (outcome.error) throw outcome.error;
  const b = await publish(bookingId);
  await publishNext(driver.id);
  notifyBoth(`🏁 RIDE COMPLETED\n\nBooking ID: #${b.code}\nCustomer: ${b.customer_name || '-'} (${b.customer_phone || '-'})\nDriver: ${b.driver_name}\nDistance: ${b.actual_distance_km != null ? Number(b.actual_distance_km).toFixed(2) + ' km' : '-'}\nFinal fare: ${money(b.final_fare)}`, bookingId);
  return b;
}

// ---- cancel / otp / expiry ----------------------------------------------------------
/**
 * A rider drops a ride they accepted, before pickup. The customer is not left stranded: the ride goes back to
 * DRIVER_SEARCHING and is offered to every other online rider (never again to this one), with a fresh search window.
 */
export async function riderDropRide(driver, bookingId, reason = '') {
  const why = String(reason || '').slice(0, 200);
  await tx(async (db) => {
    const b = (await db.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId])).rows[0];
    if (!b || b.driver_id !== driver.id) throw new HttpError(404, 'Ride not found.');
    if (!['DRIVER_ACCEPTED', 'DRIVER_ARRIVING'].includes(b.status)) throw new HttpError(409, 'After pickup the ride can only be completed.', 'not_cancellable');
    await move(db, bookingId, b.status, 'DRIVER_SEARCHING', { type: 'driver', id: driver.id }, `Rider cancelled${why ? ': ' + why : ''}`,
      { driver_id: null, vehicle_id: null, accepted_at: null, arrived_at: null,
        expires_at: new Date(Date.now() + config.searchTimeoutSec * 1000) });
    await db.query('INSERT INTO ride_rejections (booking_id, driver_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [bookingId, driver.id]);
  });
  const b = await publish(bookingId, { fresh: true });
  await publishNext(driver.id);
  notifyBoth(`🔁 RIDER CANCELLED, finding another rider\n\nBooking ID: #${b.code}\nCustomer: ${b.customer_name} (${b.customer_phone})${why ? `\nReason: ${why}` : ''}`, bookingId);
  return b;
}

export async function cancelBooking(actor, bookingId, reason = '') {
  const cancellable = { customer: ['DRIVER_SEARCHING', 'DRIVER_ACCEPTED', 'DRIVER_ARRIVING'], driver: ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING'], admin: LIVE };
  await tx(async (db) => {
    const b = (await db.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [bookingId])).rows[0];
    if (!b) throw new HttpError(404, 'Ride not found.');
    if (actor.type === 'customer' && b.customer_id !== actor.id) throw new HttpError(404, 'Ride not found.');
    if (actor.type === 'driver' && b.driver_id !== actor.id) throw new HttpError(404, 'Ride not found.');
    if (!cancellable[actor.type].includes(b.status)) throw new HttpError(409, 'This ride can no longer be cancelled.', 'not_cancellable');
    await move(db, bookingId, b.status, 'CANCELLED', actor, reason || null,
      { cancelled_at: new Date(), cancelled_by: actor.type, cancel_reason: reason ? reason.slice(0, 200) : null });
  });
  const b = await publish(bookingId);
  await publishNext(b.driver_id);
  notifyBoth(`❌ RIDE CANCELLED\n\nBooking ID: #${b.code}\nCancelled by: ${actor.type}${reason ? `\nReason: ${reason}` : ''}`, bookingId);
  return b;
}

export async function regenerateOtp(customer, bookingId) {
  const otp = newOtp();
  await tx(async (db) => {
    const b = (await db.query('SELECT * FROM bookings WHERE id = $1 AND customer_id = $2 FOR UPDATE', [bookingId, customer.id])).rows[0];
    if (!b) throw new HttpError(404, 'Ride not found.');
    if (!['DRIVER_ACCEPTED', 'DRIVER_ARRIVING'].includes(b.status)) throw new HttpError(409, 'A new code can only be made before pickup.');
    const r = await db.query(
      `UPDATE ride_otp SET otp_hash = $2, otp_enc = $3, attempts = 0, regenerated_count = regenerated_count + 1,
              expires_at = now() + ($4 || ' minutes')::interval, updated_at = now()
        WHERE booking_id = $1 AND regenerated_count < 5 AND verified_at IS NULL RETURNING booking_id`,
      [bookingId, otpHash(bookingId, otp), otpEncrypt(otp), String(config.otpTtlMin)]
    );
    if (!r.rows[0]) throw new HttpError(429, 'No more new codes for this ride.');
  });
  return publish(bookingId);
}

/** Requests nobody took in time. */
export async function expireStale() {
  const { rows } = await query(
    `UPDATE bookings SET status = 'NO_DRIVER_AVAILABLE', updated_at = now()
      WHERE status = 'DRIVER_SEARCHING' AND expires_at < now() RETURNING id, code`);
  for (const r of rows) {
    await history({ query }, r.id, 'DRIVER_SEARCHING', 'NO_DRIVER_AVAILABLE', 'system', null, 'No driver accepted in time');
    await publish(r.id);
    notifyBoth(`⌛ NO DRIVER AVAILABLE\n\nBooking ID: #${r.code}\nNo driver accepted in time.`, r.id);
  }
  return rows.length;
}

// ---- live location --------------------------------------------------------------------
const ETA_KMH = 25;
export async function recordDriverLocation(driver, lat, lng, accuracyM = null, fixAtMs = null) {
  await query('UPDATE drivers SET last_lat = $2, last_lng = $3, last_seen_at = now(), updated_at = now() WHERE id = $1', [driver.id, lat, lng]);
  // Only the current ride: passing a next customer's door must not start their waiting time or meter.
  const { rows } = await query(
    `SELECT id, customer_id, status, pickup_lat, pickup_lng, drop_lat, drop_lng, arrived_at FROM bookings
      WHERE driver_id = $1 AND status = ANY($2) ORDER BY (status = 'DRIVER_ACCEPTED'), accepted_at, id LIMIT 1`, [driver.id, DRIVER_ACTIVE]);
  const b = rows[0];
  let target = null;
  if (b) {
    let counted = false;
    let travelled = null;
    if (b.status === 'RIDE_IN_PROGRESS') ({ counted, travelled } = await countDistance(b.id, lat, lng, accuracyM, fixAtMs));
    await query('INSERT INTO ride_locations (booking_id, driver_id, lat, lng, accuracy_m, counted) VALUES ($1,$2,$3,$4,$5,$6)', [b.id, driver.id, lat, lng, accuracyM, counted]);
    if (travelled != null) b.travelled_km = travelled;
    const toPickup = ['DRIVER_ACCEPTED', 'DRIVER_ARRIVING'].includes(b.status);
    target = toPickup ? { lat: b.pickup_lat, lng: b.pickup_lng } : { lat: b.drop_lat, lng: b.drop_lng };
    const km = round(haversineKm({ lat, lng }, target) * 1.3);
    const eta = Math.max(1, Math.round((km / ETA_KMH) * 60));
    // First time the driver is close to the pickup: remember it (waiting time starts here).
    if (toPickup && !b.arrived_at && km * 1000 / 1.3 <= 150) {
      await query('UPDATE bookings SET arrived_at = now() WHERE id = $1 AND arrived_at IS NULL', [b.id]);
      emitTo(`customer:${b.customer_id}`, 'booking:arrived', { id: b.id });
    }
    const payload = { id: b.id, lat, lng, to: toPickup ? 'pickup' : 'drop', distance_km: km, eta_min: eta, at: new Date().toISOString(),
      ...(b.status === 'RIDE_IN_PROGRESS' ? { travelled_km: b.travelled_km != null ? round(Number(b.travelled_km), 3) : 0 } : {}) };
    emitTo(`customer:${b.customer_id}`, 'driver:location', payload);
    emitTo(`driver:${driver.id}`, 'driver:location', payload);
  }
  emitTo('admins', 'driver:location', { driver_id: driver.id, lat, lng, booking_id: b?.id ?? null });
  return b ? { booking_id: b.id, ...(b.status === 'RIDE_IN_PROGRESS' ? { travelled_km: round(Number(b.travelled_km || 0), 3) } : {}) } : {};
}

/**
 * Add the step from the last counted GPS point to this one, if it is real driving:
 *  - fixes worse than GPS_MAX_ACCURACY_M are ignored (not trusted),
 *  - steps shorter than GPS_MIN_STEP_M are GPS drift (a parked car "moves" a few metres),
 *  - steps faster than GPS_MAX_KMH within 30 s are GPS jumps.
 * The step is measured as a straight line between fixes sent every few seconds, so on a road it is
 * within about 1-3% of the true distance; long gaps without signal are counted as a straight line (less).
 */
const GAP_SEC = 30, GAP_M = 250;
/** Road distance for a gap, if believable: not shorter than the straight line, not over 3× it, not faster than GPS_MAX_KMH. */
export function gapStepKm(straightKm, sec, roadKm) {
  if (!(roadKm > 0)) return straightKm;
  if (roadKm < straightKm || roadKm > straightKm * 3) return straightKm;
  if ((roadKm / (sec / 3600)) > config.gpsMaxKmh) return straightKm;
  return roadKm;
}

// fixAtMs: when the phone took the reading. The Android app queues readings while the network is down and
// sends them later in order, so timing must use when the reading was taken, never the arrival time. The app sends
// each reading's age (from the phone's monotonic clock), so a wrong phone clock cannot shift it.
async function countDistance(bookingId, lat, lng, accuracyM, fixAtMs = null) {
  const { rows: [t] } = await query('SELECT track_lat, track_lng, track_at, travelled_km FROM bookings WHERE id = $1', [bookingId]);
  const travelled = Number(t?.travelled_km || 0);
  if (accuracyM != null && accuracyM > config.gpsMaxAccuracyM) return { counted: false, travelled };
  const lastAt = t?.track_at ? new Date(t.track_at).getTime() : 0;
  const now = Date.now();
  // Trust the phone's time only within sane bounds: not in the future, not before the last counted point, at most 6 h old.
  const fixAt = fixAtMs && fixAtMs <= now + 5000 && fixAtMs > now - 6 * 3600_000 ? Math.min(fixAtMs, now) : now;
  if (lastAt && fixAt < lastAt) return { counted: false, travelled }; // older than what we already counted
  const at = new Date(Math.max(fixAt, lastAt));
  if (t?.track_lat == null) {
    await query('UPDATE bookings SET track_lat = $2, track_lng = $3, track_at = $4 WHERE id = $1', [bookingId, lat, lng, at]);
    return { counted: false, travelled };
  }
  const m = haversineKm({ lat: t.track_lat, lng: t.track_lng }, { lat, lng }) * 1000;
  if (m < config.gpsMinStepM) return { counted: false, travelled };
  const sec = Math.max(1, (at.getTime() - lastAt) / 1000);
  if (sec < 30 && (m / sec) * 3.6 > config.gpsMaxKmh) return { counted: false, travelled };
  // After a long gap (screen off, no signal in the forest or ghats) a straight line is shorter than the road:
  // use the road distance between the two points when the routing service knows it.
  let stepKm = m / 1000;
  if (sec > GAP_SEC && m > GAP_M) {
    try {
      const r = await route({ lat: t.track_lat, lng: t.track_lng }, { lat, lng });
      if (r.source === 'osrm') stepKm = gapStepKm(stepKm, sec, r.distanceKm);
    } catch { /* keep the straight line */ }
  }
  // Only count from the point we measured from (two updates arriving together must not both add the same step).
  const { rows: [u] } = await query(
    `UPDATE bookings SET travelled_km = travelled_km + $2, track_lat = $3, track_lng = $4, track_at = $7
      WHERE id = $1 AND status = 'RIDE_IN_PROGRESS' AND track_lat = $5 AND track_lng = $6 RETURNING travelled_km`, [bookingId, stepKm, lat, lng, t.track_lat, t.track_lng, at]);
  return { counted: !!u, travelled: u ? Number(u.travelled_km) : travelled };
}

export const openRequestsFor = async (driverId) => {
  const { rows } = await query(
    `${BOOKING_SQL} WHERE b.status = 'DRIVER_SEARCHING' AND b.expires_at > now()
        AND NOT EXISTS (SELECT 1 FROM ride_rejections r WHERE r.booking_id = b.id AND r.driver_id = $1)
      ORDER BY b.created_at`, [driverId]);
  return rows.map(offerView);
};
