import express from 'express';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { HttpError, wrap } from '../util.js';
import { requireReady, hashPassword, passwordProblem } from '../auth.js';
import { audit } from '../audit.js';
import { adminView, cancelBooking, loadBooking, LIVE } from '../rides.js';
import { currentFareSettings } from '../fare.js';
import { emitAll } from '../realtime.js';
import { config } from '../config.js';
import { serviceArea, saveArea, publicArea } from '../area.js';
import { rideRules, saveRules } from '../rules.js';
import { appLocked, saveLock } from '../lock.js';
import { placeStats, syncPlaces } from '../places.js';

export const adminRouter = express.Router();
adminRouter.use(requireReady('admin'));

const uuid = z.string().uuid();
adminRouter.param('id', (_req, _res, next, id) => next());

adminRouter.get('/stats', wrap(async (_req, res) => {
  const c = (await query(`
    SELECT count(*) AS total,
           count(*) FILTER (WHERE status = ANY($1)) AS active,
           count(*) FILTER (WHERE status = 'COMPLETED') AS completed,
           count(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
           count(*) FILTER (WHERE status IN ('EXPIRED','NO_DRIVER_AVAILABLE')) AS unanswered,
           COALESCE(sum(final_fare) FILTER (WHERE status = 'COMPLETED'), 0) AS fare_recorded
      FROM bookings`, [LIVE])).rows[0];
  const d = (await query(`
    SELECT count(*) FILTER (WHERE u.active) AS drivers,
           count(*) FILTER (WHERE u.active AND dr.is_online) AS online,
           count(*) FILTER (WHERE u.active AND dr.is_online AND NOT EXISTS
             (SELECT 1 FROM bookings b WHERE b.driver_id = dr.id AND b.status IN ('DRIVER_ACCEPTED','DRIVER_ARRIVING','PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS'))) AS available
      FROM drivers dr JOIN users u ON u.id = dr.user_id`)).rows[0];
  res.json({
    total_bookings: c.total, active_rides: c.active, completed_rides: c.completed, cancelled_rides: c.cancelled, unanswered: c.unanswered,
    total_fare_recorded: c.fare_recorded, drivers: d.drivers, online_drivers: d.online, available_drivers: d.available,
  });
}));

// ---- fares ------------------------------------------------------------------------------
adminRouter.get('/fare', wrap(async (_req, res) => res.json({ fare: await currentFareSettings() })));

const money = z.number().min(0).max(100000);
const fareBody = z.object({
  base_fare: money, min_fare: money, per_km: money, waiting_per_min: money,
  free_wait_minutes: z.number().int().min(0).max(120),
  additional_charge: money, additional_label: z.string().trim().max(60).default(''),
});
adminRouter.put('/fare', wrap(async (req, res) => {
  const b = fareBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Check the fare values: numbers, zero or more.');
  const f = b.data;
  const { rows } = await query(
    `INSERT INTO fare_settings (base_fare, min_fare, per_km, waiting_per_min, free_wait_minutes, additional_charge, additional_label, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [f.base_fare, f.min_fare, f.per_km, f.waiting_per_min, f.free_wait_minutes, f.additional_charge, f.additional_label, req.user.id]);
  await audit(req, 'fare.update', 'fare_settings', rows[0].id, f);
  const pub = { base_fare: f.base_fare, min_fare: f.min_fare, per_km: f.per_km, waiting_per_min: f.waiting_per_min, free_wait_minutes: f.free_wait_minutes, additional_charge: f.additional_charge, additional_label: f.additional_label };
  emitAll('fare:update', pub);
  res.json({ fare: rows[0] });
}));

// ---- service area --------------------------------------------------------------
adminRouter.get('/service-area', wrap(async (_req, res) => res.json({ area: serviceArea(), center: config.center })));

const areaBody = z.object({
  mode: z.enum(['india', 'radius']),
  radius_km: z.number().min(1).max(3500),
  max_trip_km: z.number().min(1).max(4000),
  search_radius_km: z.number().min(1).max(3500).optional(),
});
adminRouter.put('/service-area', wrap(async (req, res) => {
  const b = areaBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Radius and search distance must be 1 to 3500 km and the trip limit 1 to 4000 km.');
  const area = await saveArea(b.data, req.user.id);
  await audit(req, 'service_area.update', 'service_area_settings', area.id, b.data);
  emitAll('area:update', publicArea());
  res.json({ area });
}));

// ---- map places (local OpenStreetMap copy) ---------------------------------------
adminRouter.get('/places', wrap(async (_req, res) => res.json(await placeStats())));
// The whole place list as a spreadsheet (opens in Excel), nearest to Yellapur first.
adminRouter.get('/places.csv', wrap(async (_req, res) => {
  const { lat, lng } = config.center;
  const { rows } = await query(
    `SELECT name, kind, address, lat, lng, osm_type || osm_id AS osm,
            round((sqrt(power((lat - $1) * 110.6, 2) + power((lng - $2) * 111.32 * cos(radians($1)), 2)))::numeric, 2) AS km
       FROM places ORDER BY km`, [lat, lng]);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = ['name,type,address,distance_km,lat,lng,openstreetmap_id'];
  for (const r of rows) lines.push([esc(r.name), esc(r.kind), esc(r.address), r.km, r.lat, r.lng, r.osm].join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="yellapur-places.csv"');
  res.send('\ufeff' + lines.join('\n'));
}));

adminRouter.post('/places/sync', wrap(async (req, res) => {
  const stats = await placeStats();
  if (!stats.running) syncPlaces({ reason: `admin ${req.user.email}` }).catch(() => {});
  await audit(req, 'places.sync', 'places', null, {});
  res.status(202).json({ started: true });
}));

// ---- places added by the admin (grounds, cross roads, lanes, shops missing from the maps) ----
const PLACE_TYPES = ['ground', 'road', 'cross', 'area', 'shop', 'school', 'college', 'temple', 'hospital', 'bank', 'office', 'landmark', 'other'];
const customPlace = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(PLACE_TYPES),
  address: z.string().trim().max(200).optional().default(''),
  lat: z.number().min(6).max(37.5),
  lng: z.number().min(68).max(97.5),
});
adminRouter.get('/custom-places', wrap(async (_req, res) => {
  const { rows } = await query("SELECT osm_id::text AS id, name, split_part(kind, '=', 2) AS type, address, lat, lng, updated_at FROM places WHERE osm_type = 'a' ORDER BY updated_at DESC");
  res.json({ places: rows, types: PLACE_TYPES });
}));
adminRouter.post('/custom-places', wrap(async (req, res) => {
  const b = customPlace.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'invalid', 'Give a name (2–120 letters), a type and a point on the map.');
  const p = b.data;
  const search = [p.name, p.address].filter(Boolean).join(' | ').toLowerCase();
  const { rows: [r] } = await query(
    `INSERT INTO places (osm_type, osm_id, name, name_search, kind, address, lat, lng, updated_at)
     VALUES ('a', (SELECT COALESCE(MAX(osm_id), 0) + 1 FROM places WHERE osm_type = 'a'), $1, $2, $3, $4, $5, $6, now())
     RETURNING osm_id::text AS id`, [p.name, search, 'custom=' + p.type, p.address, p.lat, p.lng]);
  await query("DELETE FROM geo_cache WHERE key LIKE 'search%'");
  await audit(req, 'place.add', 'places', r.id, p);
  res.status(201).json({ id: r.id });
}));
adminRouter.delete('/custom-places/:id', wrap(async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) throw new HttpError(400, 'invalid', 'Bad id.');
  const { rows } = await query("DELETE FROM places WHERE osm_type = 'a' AND osm_id = $1 RETURNING name", [req.params.id]);
  if (!rows.length) throw new HttpError(404, 'not_found', 'Place not found.');
  await query("DELETE FROM geo_cache WHERE key LIKE 'search%'");
  await audit(req, 'place.delete', 'places', req.params.id, { name: rows[0].name });
  res.json({ ok: true });
}));

// ---- app lock + access IDs -------------------------------------------------------
const accessUsers = async () => (await query('SELECT id, username, label, active, created_at, last_login_at FROM access_users ORDER BY created_at DESC')).rows;
adminRouter.get('/app-lock', wrap(async (_req, res) => res.json({ locked: appLocked(), users: await accessUsers() })));
adminRouter.put('/app-lock', wrap(async (req, res) => {
  const b = z.object({ locked: z.boolean() }).safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Say locked true or false.');
  await saveLock(b.data.locked, req.user.id);
  await audit(req, b.data.locked ? 'app.lock' : 'app.unlock', 'app_lock_settings', null, b.data);
  emitAll('lock:update', { locked: b.data.locked });
  res.json({ locked: appLocked() });
}));
const accessUser = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/),
  password: z.string().min(6).max(128),
  label: z.string().trim().max(80).optional().default(''),
});
adminRouter.post('/access-users', wrap(async (req, res) => {
  const b = accessUser.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'ID: 3–40 letters, numbers, dot, dash or underscore. Password: at least 6 characters.');
  try {
    const { rows: [u] } = await query('INSERT INTO access_users (username, password_hash, label, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
      [b.data.username, await hashPassword(b.data.password), b.data.label, req.user.id]);
    await audit(req, 'access_user.add', 'access_users', u.id, { username: b.data.username, label: b.data.label });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'That ID already exists.', 'exists');
    throw e;
  }
  res.status(201).json({ users: await accessUsers() });
}));
adminRouter.put('/access-users/:aid', wrap(async (req, res) => {
  const b = z.object({ active: z.boolean().optional(), password: z.string().min(6).max(128).optional() }).safeParse(req.body);
  if (!b.success || !/^\d+$/.test(req.params.aid)) throw new HttpError(400, 'Password must be at least 6 characters.');
  if (b.data.active != null) await query('UPDATE access_users SET active = $2 WHERE id = $1', [req.params.aid, b.data.active]);
  if (b.data.password) await query('UPDATE access_users SET password_hash = $2 WHERE id = $1', [req.params.aid, await hashPassword(b.data.password)]);
  await audit(req, 'access_user.update', 'access_users', req.params.aid, { active: b.data.active, password_changed: !!b.data.password });
  res.json({ users: await accessUsers() });
}));
adminRouter.delete('/access-users/:aid', wrap(async (req, res) => {
  if (!/^\d+$/.test(req.params.aid)) throw new HttpError(400, 'Bad id.');
  const { rows } = await query('DELETE FROM access_users WHERE id = $1 RETURNING username', [req.params.aid]);
  if (!rows.length) throw new HttpError(404, 'Not found.');
  await audit(req, 'access_user.delete', 'access_users', req.params.aid, { username: rows[0].username });
  res.json({ users: await accessUsers() });
}));

// ---- ride rules (location checks) ----------------------------------------------
adminRouter.get('/ride-rules', wrap(async (_req, res) => res.json({ rules: rideRules() })));

const metres = z.number().int().min(50).max(50000);
const rulesBody = z.object({ otp_near_required: z.boolean(), otp_near_m: metres, complete_near_required: z.boolean(), complete_near_m: metres, otp_required: z.boolean().optional() });
adminRouter.put('/ride-rules', wrap(async (req, res) => {
  const b = rulesBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Distances must be whole metres from 50 to 50000.');
  const rules = await saveRules(b.data, req.user.id);
  await audit(req, 'ride_rules.update', 'ride_rules_settings', rules.id, b.data);
  emitAll('rules:update', rideRules());
  res.json({ rules });
}));

// ---- bookings ---------------------------------------------------------------------------
const BOOKING_LIST = `
  SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, u.name AS driver_name, u.phone AS driver_phone,
         d.last_lat, d.last_lng, v.type AS v_type, v.make_model AS v_model, v.plate AS v_plate, v.color AS v_color,
         NULL::boolean AS otp_verified_at, NULL::text AS otp_enc
    FROM bookings b JOIN customers c ON c.id = b.customer_id
    LEFT JOIN drivers d ON d.id = b.driver_id LEFT JOIN users u ON u.id = d.user_id LEFT JOIN vehicles v ON v.id = b.vehicle_id`;

adminRouter.get('/bookings', wrap(async (req, res) => {
  const filter = String(req.query.filter || 'all');
  const where = { all: 'TRUE', active: 'b.status = ANY($1)', completed: "b.status = 'COMPLETED'", cancelled: "b.status IN ('CANCELLED','EXPIRED','NO_DRIVER_AVAILABLE')" }[filter];
  if (!where) throw new HttpError(400, 'Unknown filter.');
  const { rows } = await query(`${BOOKING_LIST} WHERE ${where} ORDER BY b.created_at DESC LIMIT 200`, filter === 'active' ? [LIVE] : []);
  res.json({ bookings: rows.map(adminView) });
}));

adminRouter.get('/bookings/:id', wrap(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) throw new HttpError(404, 'Ride not found.');
  const b = await loadBooking(req.params.id);
  if (!b) throw new HttpError(404, 'Ride not found.');
  const hist = (await query('SELECT from_status, to_status, actor_type, note, created_at FROM ride_history WHERE booking_id = $1 ORDER BY id', [b.id])).rows;
  res.json({ booking: adminView(b), history: hist });
}));

adminRouter.post('/bookings/:id/cancel', wrap(async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) throw new HttpError(404, 'Ride not found.');
  const b = await cancelBooking({ type: 'admin', id: req.user.id }, req.params.id, String(req.body?.reason || 'Cancelled by admin').slice(0, 200));
  await audit(req, 'booking.cancel', 'booking', b.code);
  res.json({ booking: adminView(b) });
}));

// ---- drivers ----------------------------------------------------------------------------
const DRIVER_LIST = `
  SELECT dr.id, u.id AS user_id, u.email, u.name, u.phone, u.active, u.must_change_password, dr.is_online, dr.last_lat, dr.last_lng, dr.last_seen_at,
         v.id AS vehicle_id, v.type, v.make_model, v.plate, v.color,
         EXISTS (SELECT 1 FROM bookings b WHERE b.driver_id = dr.id AND b.status IN ('DRIVER_ACCEPTED','DRIVER_ARRIVING','PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS')) AS on_ride
    FROM drivers dr JOIN users u ON u.id = dr.user_id
    LEFT JOIN LATERAL (SELECT * FROM vehicles WHERE driver_id = dr.id AND active ORDER BY id LIMIT 1) v ON TRUE`;
const driverOut = (r) => ({
  id: r.id, email: r.email, name: r.name, phone: r.phone, active: r.active, must_change_password: r.must_change_password,
  is_online: r.is_online, on_ride: r.on_ride, location: r.last_lat != null ? { lat: r.last_lat, lng: r.last_lng, at: r.last_seen_at } : null,
  vehicle: r.vehicle_id ? { type: r.type, make_model: r.make_model, plate: r.plate, color: r.color } : null,
});

adminRouter.get('/drivers', wrap(async (_req, res) => {
  const { rows } = await query(DRIVER_LIST + ' ORDER BY u.created_at');
  res.json({ drivers: rows.map(driverOut) });
}));

const vehicleBody = z.object({
  type: z.string().trim().max(30).default('Car'), make_model: z.string().trim().max(60).default(''),
  plate: z.string().trim().max(20).default(''), color: z.string().trim().max(30).default(''),
});
const phoneField = z.string().trim().max(20).regex(/^[0-9+\s-]*$/, 'Phone can only have digits.').default('');
const newDriver = z.object({
  email: z.string().trim().toLowerCase().email(), name: z.string().trim().min(2).max(60), phone: phoneField,
  password: z.string().max(128), vehicle: vehicleBody.default({}),
});

adminRouter.post('/drivers', wrap(async (req, res) => {
  const b = newDriver.safeParse(req.body);
  if (!b.success) throw new HttpError(400, b.error.issues[0]?.message || 'Check the driver details.');
  const problem = passwordProblem(b.data.password, b.data.email);
  if (problem) throw new HttpError(400, problem);
  const hash = await hashPassword(b.data.password);
  let id;
  try {
    id = await tx(async (db) => {
      const u = (await db.query(`INSERT INTO users (email, password_hash, role, name, phone, must_change_password) VALUES ($1,$2,'driver',$3,$4,TRUE) RETURNING id`,
        [b.data.email, hash, b.data.name, b.data.phone])).rows[0];
      const d = (await db.query('INSERT INTO drivers (user_id) VALUES ($1) RETURNING id', [u.id])).rows[0];
      const v = b.data.vehicle;
      await db.query('INSERT INTO vehicles (driver_id, type, make_model, plate, color) VALUES ($1,$2,$3,$4,$5)', [d.id, v.type, v.make_model, v.plate, v.color]);
      return d.id;
    });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'A user with this email already exists.');
    throw e;
  }
  await audit(req, 'driver.create', 'driver', id, { email: b.data.email });
  const { rows } = await query(DRIVER_LIST + ' WHERE dr.id = $1', [id]);
  res.status(201).json({ driver: driverOut(rows[0]) });
}));

const patchDriver = z.object({
  name: z.string().trim().min(2).max(60).optional(), phone: phoneField.optional(), active: z.boolean().optional(),
  vehicle: vehicleBody.partial().optional(), reset_password: z.string().max(128).optional(),
});
adminRouter.patch('/drivers/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(404, 'Driver not found.');
  const b = patchDriver.safeParse(req.body);
  if (!b.success) throw new HttpError(400, b.error.issues[0]?.message || 'Check the details.');
  const cur = (await query(DRIVER_LIST + ' WHERE dr.id = $1', [id])).rows[0];
  if (!cur) throw new HttpError(404, 'Driver not found.');
  const p = b.data;
  await tx(async (db) => {
    if (p.name !== undefined || p.phone !== undefined || p.active !== undefined) {
      await db.query('UPDATE users SET name = COALESCE($2, name), phone = COALESCE($3, phone), active = COALESCE($4, active), updated_at = now() WHERE id = $1', [cur.user_id, p.name ?? null, p.phone ?? null, p.active ?? null]);
    }
    if (p.active === false) await db.query('UPDATE drivers SET is_online = FALSE, updated_at = now() WHERE id = $1', [id]);
    if (p.reset_password) {
      const problem = passwordProblem(p.reset_password, cur.email);
      if (problem) throw new HttpError(400, problem);
      await db.query('UPDATE users SET password_hash = $2, must_change_password = TRUE, failed_logins = 0, locked_until = NULL, updated_at = now() WHERE id = $1', [cur.user_id, await hashPassword(p.reset_password)]);
    }
    if (p.vehicle) {
      const v = { type: cur.type ?? 'Car', make_model: cur.make_model ?? '', plate: cur.plate ?? '', color: cur.color ?? '', ...p.vehicle };
      if (cur.vehicle_id) await db.query('UPDATE vehicles SET type=$2, make_model=$3, plate=$4, color=$5, updated_at = now() WHERE id = $1', [cur.vehicle_id, v.type, v.make_model, v.plate, v.color]);
      else await db.query('INSERT INTO vehicles (driver_id, type, make_model, plate, color) VALUES ($1,$2,$3,$4,$5)', [id, v.type, v.make_model, v.plate, v.color]);
    }
  });
  await audit(req, 'driver.update', 'driver', id, { ...p, reset_password: p.reset_password ? '(set)' : undefined });
  const { rows } = await query(DRIVER_LIST + ' WHERE dr.id = $1', [id]);
  res.json({ driver: driverOut(rows[0]) });
}));

// ---- live map ---------------------------------------------------------------------------
adminRouter.get('/live', wrap(async (_req, res) => {
  const drivers = (await query(DRIVER_LIST + ' WHERE dr.is_online AND u.active')).rows.map(driverOut);
  const rides = (await query(`${BOOKING_LIST} WHERE b.status = ANY($1) ORDER BY b.created_at`, [LIVE])).rows.map(adminView);
  res.json({ drivers, rides, center: config.center });
}));

adminRouter.get('/audit', wrap(async (_req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.details, a.created_at, u.email AS actor
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100`);
  res.json({ logs: rows });
}));
