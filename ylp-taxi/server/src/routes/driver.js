import express from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { query } from '../db.js';
import { HttpError, wrap } from '../util.js';
import { requireReady } from '../auth.js';
import {
  acceptBooking, rejectBooking, startPickup, beginRide, verifyPickupOtp, completeRide, riderDropRide,
  recordDriverLocation, driverRides, driverView, openRequestsFor, DRIVER_ACTIVE,
} from '../rides.js';
import { emitTo } from '../realtime.js';

export const driverRouter = express.Router();
driverRouter.use(requireReady('driver'));
driverRouter.use((req, _res, next) => (req.user.driver_id ? next() : next(new HttpError(403, 'No driver profile.'))));

const uuid = z.string().uuid();
driverRouter.param('id', (_req, _res, next, id) => (uuid.safeParse(id).success ? next() : next(new HttpError(404, 'Ride not found.'))));
const me = (req) => ({ id: req.user.driver_id });

driverRouter.get('/state', wrap(async (req, res) => {
  const driverId = req.user.driver_id;
  const d = (await query('SELECT is_online, last_lat, last_lng, last_seen_at FROM drivers WHERE id = $1', [driverId])).rows[0];
  const veh = (await query('SELECT type, make_model, plate, color FROM vehicles WHERE driver_id = $1 AND active ORDER BY id LIMIT 1', [driverId])).rows[0] || null;
  const [active, ...next] = (await driverRides(driverId)).map(driverView);
  const hist = (await query(
    `SELECT code, status, pickup_address, drop_address, distance_km, fare, final_fare, completed_at, created_at FROM bookings
      WHERE driver_id = $1 AND status IN ('COMPLETED','CANCELLED') ORDER BY created_at DESC LIMIT 20`, [driverId])).rows;
  res.json({
    driver: { name: req.user.name, email: req.user.email, phone: req.user.phone, vehicle: veh, is_online: d.is_online, location: d.last_lat != null ? { lat: d.last_lat, lng: d.last_lng, at: d.last_seen_at } : null },
    active: active || null,
    next, // accepted already, to do after the current ride
    requests: d.is_online ? await openRequestsFor(driverId) : [],
    history: hist,
  });
}));

driverRouter.post('/online', wrap(async (req, res) => {
  const b = z.object({ online: z.boolean() }).safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Bad request.');
  if (!b.data.online) {
    const busy = (await query('SELECT 1 FROM bookings WHERE driver_id = $1 AND status = ANY($2)', [req.user.driver_id, DRIVER_ACTIVE])).rows[0];
    if (busy) throw new HttpError(409, 'Finish your current ride before going offline.', 'driver_busy');
  }
  await query('UPDATE drivers SET is_online = $2, last_seen_at = now(), updated_at = now() WHERE id = $1', [req.user.driver_id, b.data.online]);
  emitTo('admins', 'driver:status', { driver_id: req.user.driver_id, online: b.data.online });
  res.json({ online: b.data.online, requests: b.data.online ? await openRequestsFor(req.user.driver_id) : [] });
}));

const loc = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100000).optional(), age: z.number().min(0).max(6 * 3600_000).optional() });
driverRouter.post('/location', rateLimit({ windowMs: 60_000, limit: 120 }), wrap(async (req, res) => {
  const b = loc.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Bad location.');
  res.json(await recordDriverLocation(me(req), b.data.lat, b.data.lng, b.data.accuracy ?? null, b.data.age != null ? Date.now() - b.data.age : null));
}));

const act = (fn) => wrap(async (req, res) => {
  const b = await fn(req);
  res.json({ booking: driverView(b) });
});

driverRouter.post('/bookings/:id/accept', act((req) => acceptBooking(me(req), req.params.id)));
driverRouter.post('/bookings/:id/start', act((req) => startPickup(me(req), req.params.id)));
driverRouter.post('/bookings/:id/begin', act((req) => beginRide(me(req), req.params.id)));
driverRouter.post('/bookings/:id/complete', act((req) => completeRide(me(req), req.params.id)));
// The rider drops the ride before pickup: it goes back to the other riders, the customer keeps their booking.
driverRouter.post('/bookings/:id/cancel', wrap(async (req, res) => {
  await riderDropRide(me(req), req.params.id, String(req.body?.reason || '').slice(0, 200));
  res.json({ ok: true });
}));
driverRouter.post('/bookings/:id/reject', wrap(async (req, res) => {
  await rejectBooking(me(req), req.params.id);
  res.json({ ok: true });
}));
driverRouter.post('/bookings/:id/verify-otp', rateLimit({ windowMs: 60_000, limit: 20 }), act(async (req) => {
  const b = z.object({ otp: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.') }).safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Enter the 4-digit code.');
  return verifyPickupOtp(me(req), req.params.id, b.data.otp);
}));
