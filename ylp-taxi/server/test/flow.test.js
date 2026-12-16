import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Everything the app reads from the environment is set before it is loaded.
process.env.NODE_ENV = 'test';
process.env.TEST_MODE = 'true';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.ROUTING_URL = 'http://127.0.0.1:9';      // unreachable: forces the labelled straight-line estimate
process.env.NOMINATIM_URL = 'http://127.0.0.1:9';
process.env.PHOTON_URL = 'http://127.0.0.1:9';          // unreachable: search uses the local place copy only
process.env.PLACES_AUTO_SYNC = 'false';
process.env.GPS_MAX_KMH = '20000';                     // the test drives in fast-forward; real jumps are still far faster                 // no OpenStreetMap download in tests
process.env.PICKUP_RADIUS_M = '500';
process.env.SEARCH_TIMEOUT_SEC = '180';
process.env.OTP_MAX_ATTEMPTS = '3';
process.env.GEO_RATE_PER_MIN = '1000';
process.env.BOOK_RATE_PER_10MIN = '1000';
process.env.ACCESS_RATE_PER_10MIN = '1000';
process.env.LOGIN_RATE_PER_15MIN = '1000';
process.env.SESSION_RATE_PER_15MIN = '1000';
process.env.BOOTSTRAP_ADMIN_EMAIL = 'admin@test.local';
process.env.BOOTSTRAP_ADMIN_PASSWORD = 'Boot1234';
process.env.BOOTSTRAP_DRIVER_EMAIL = 'driver@test.local';
process.env.BOOTSTRAP_DRIVER_PASSWORD = 'Boot5678';
delete process.env.DATABASE_URL;

const { startDevDb } = await import('../src/devdb.js');
const { start } = await import('../src/index.js');
const { query } = await import('../src/db.js');
const { loadRules } = await import('../src/rules.js');
const { Client, allClients } = await import('./helpers.js');

let app, db, base;
const PICK = { lat: 14.9651, lng: 74.7105, address: 'Main Road, Yellapur' };
const DROP = { lat: 14.9801, lng: 74.7305, address: 'Bus Stand, Yellapur' };

before(async () => {
  db = await startDevDb({ port: 54330, persist: false });
  app = await start({ port: 0, databaseUrl: db.url });
  base = `http://localhost:${app.port}`;
  // Most tests use the customer's code; starting without it has its own test.
  await query('UPDATE ride_rules_settings SET otp_required = true');
  await loadRules();
});
after(async () => { allClients.forEach((c) => c.close()); await app?.stop(); await db?.stop(); });

async function staff(email, password) {
  const c = new Client(base);
  const r = await c.post('/api/auth/login', { email, password });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { c, user: r.body.user };
}
async function readyDriver() {
  const { c } = await staff('driver@test.local', 'Boot5678');
  let r = await c.get('/api/driver/state');
  assert.equal(r.status, 403, 'first-login account must change password first');
  r = await c.post('/api/auth/change-password', { current_password: 'Boot5678', new_password: 'Driver2024x' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c;
}
async function readyAdmin() {
  const { c } = await staff('admin@test.local', 'Boot1234');
  const r = await c.post('/api/auth/change-password', { current_password: 'Boot1234', new_password: 'Admin2024x' });
  assert.equal(r.status, 200);
  return c;
}
async function newCustomer(name = 'Ravi', phone = '9876543210') {
  const c = new Client(base);
  const r = await c.post('/api/customer/session', { name, phone });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c;
}

test('bootstrap accounts need a password change; passwords are stored hashed', async () => {
  const { rows } = await query("SELECT password_hash, must_change_password FROM users WHERE email = 'admin@test.local'");
  assert.match(rows[0].password_hash, /^\$2[aby]\$/);
  assert.notEqual(rows[0].password_hash, 'Boot1234');
  assert.equal(rows[0].must_change_password, true);
  const c = new Client(base);
  assert.equal((await c.post('/api/auth/login', { email: 'admin@test.local', password: 'wrong' })).status, 401);
});

test('roles are enforced: nobody reaches another role\'s API', async () => {
  const anon = new Client(base);
  assert.equal((await anon.get('/api/admin/stats')).status, 401);
  assert.equal((await anon.get('/api/driver/state')).status, 401);
  assert.equal((await anon.post('/api/customer/bookings', {})).status, 401);
  const d = await readyDriver();
  assert.equal((await d.get('/api/admin/stats')).status, 403);
  const cust = await newCustomer('Asha', '9000000001');
  assert.equal((await cust.get('/api/admin/stats')).status, 401);
  assert.equal((await cust.get('/api/driver/state')).status, 401);
});

test('the server works out the fare, and the admin can change the price', async () => {
  const admin = await readyAdmin();
  const cust = await newCustomer('Fare', '9000000002');
  const q1 = await cust.post('/api/quote', { pickup: PICK, drop: DROP });
  assert.equal(q1.status, 200);
  assert.ok(q1.body.distance_km > 0 && q1.body.fare >= 19);
  assert.equal(q1.body.route_source, 'estimate');

  const put = await admin.put('/api/admin/fare', { base_fare: 100, min_fare: 150, per_km: 20, waiting_per_min: 2, free_wait_minutes: 3, additional_charge: 10, additional_label: 'Night' });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const q2 = await cust.post('/api/quote', { pickup: PICK, drop: DROP });
  assert.equal(q2.body.fare, Math.round(Math.max(150, 100 + 20 * q2.body.distance_km) + 10));
  assert.notEqual(q2.body.fare, q1.body.fare);
  // Booking at a fare the customer was not shown is refused.
  const stale = await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP, expected_fare: q1.body.fare });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, 'fare_changed');
  // A fare sent from the browser is ignored.
  const hack = await cust.post('/api/quote', { pickup: PICK, drop: DROP, fare: 1 });
  assert.equal(hack.body.fare, q2.body.fare);
  // Outside Yellapur is refused.
  const far = await cust.post('/api/quote', { pickup: PICK, drop: { lat: 15.35, lng: 75.12 } });
  assert.equal(far.status, 422);
  assert.ok((await query("SELECT 1 FROM audit_logs WHERE action = 'fare.update'")).rows.length >= 1);
});

test('FULL RIDE: book, alert, race for acceptance, track, OTP, complete, admin sees it', async () => {
  const admin = await readyAdmin().catch(async () => (await staff('admin@test.local', 'Admin2024x')).c);
  const driver = await (async () => { const { c } = await staff('driver@test.local', 'Driver2024x'); return c; })();

  // A second driver, to prove only one can win.
  const add = await admin.post('/api/admin/drivers', { email: 'second@test.local', name: 'Second Driver', phone: '9111111111', password: 'Temp12345', vehicle: { type: 'Auto', plate: 'KA 31 B 2222' } });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  const d2 = new Client(base);
  assert.equal((await d2.post('/api/auth/login', { email: 'second@test.local', password: 'Temp12345' })).status, 200);
  assert.equal((await d2.post('/api/auth/change-password', { current_password: 'Temp12345', new_password: 'Second2024x' })).status, 200);

  const s1 = await driver.connect();
  const s2 = await d2.connect();
  assert.equal((await driver.post('/api/driver/online', { online: true })).status, 200);
  assert.equal((await d2.post('/api/driver/online', { online: true })).status, 200);
  await driver.post('/api/driver/location', { lat: 14.9600, lng: 74.7000 });

  const cust = await newCustomer('Ravi Kumar', '9876543210');
  const sc = await cust.connect();
  const sa = await admin.connect();

  // 4,5. book -> both drivers are alerted at once
  const booked = await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP });
  assert.equal(booked.status, 201, JSON.stringify(booked.body));
  const bk = booked.body.booking;
  assert.match(bk.code, /^YLP\d{4,}$/);
  assert.equal(bk.status, 'DRIVER_SEARCHING');
  assert.match(bk.otp, /^\d{4}$/, 'customer is shown the pickup code');
  const offer1 = await s1.waitFor('ride:new', (p) => p.id === bk.id);
  await s2.waitFor('ride:new', (p) => p.id === bk.id);
  assert.equal(offer1.fare, bk.fare);
  assert.equal(offer1.customer, undefined, 'a request does not reveal who the customer is');
  assert.equal(offer1.otp, undefined);

  // a second booking while one is live is refused
  assert.equal((await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).status, 409);

  // 7. two drivers press ACCEPT at the same moment: exactly one wins
  const [a1, a2] = await Promise.all([
    driver.post(`/api/driver/bookings/${bk.id}/accept`),
    d2.post(`/api/driver/bookings/${bk.id}/accept`),
  ]);
  assert.deepEqual([a1.status, a2.status].sort(), [200, 409], `got ${a1.status}/${a2.status}`);
  const winner = a1.status === 200 ? driver : d2;
  const loser = a1.status === 200 ? d2 : driver;
  assert.equal((await query('SELECT count(*)::int AS n FROM ride_history WHERE booking_id = $1 AND to_status = $2', [bk.id, 'DRIVER_ACCEPTED'])).rows[0].n, 1);

  // 8. customer sees the rider accepted, with details
  const acc = await sc.waitFor('booking:update', (p) => p.id === bk.id && p.status === 'DRIVER_ACCEPTED');
  assert.ok(acc.driver.name && acc.driver.vehicle);
  const gone = await (a1.status === 200 ? s2 : s1).waitFor('ride:gone', (p) => p.id === bk.id);
  assert.equal(gone.status, 'DRIVER_ACCEPTED');
  assert.equal((await loser.post(`/api/driver/bookings/${bk.id}/start`)).status, 404, 'the other driver cannot touch this ride');

  // the driver sees the customer only now, and never the code
  const dstate = await winner.get('/api/driver/state');
  assert.equal(dstate.body.active.customer.name, 'Ravi Kumar');
  assert.equal(JSON.stringify(dstate.body).includes(bk.otp), false, 'the code never reaches the driver');

  // 9. live tracking
  const winnerSocket = winner === driver ? s1 : s2;
  assert.equal((await winner.post(`/api/driver/bookings/${bk.id}/start`)).status, 200);
  await winner.post('/api/driver/location', { lat: 14.9620, lng: 74.7050 });
  const loc = await sc.waitFor('driver:location', (p) => p.id === bk.id);
  assert.equal(loc.to, 'pickup');
  assert.ok(loc.distance_km > 0 && loc.eta_min >= 1);
  const cview = (await cust.get(`/api/customer/bookings/${bk.id}`)).body.booking;
  assert.equal(cview.driver.location.lat, 14.9620);
  assert.equal(cview.status, 'DRIVER_ARRIVING');

  // 11,12. OTP: too far, wrong, then right
  assert.equal((await winner.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp })).status, 409, 'not at the pickup yet');
  await winner.post('/api/driver/location', { lat: PICK.lat + 0.0005, lng: PICK.lng });
  await sc.waitFor('booking:arrived', (p) => p.id === bk.id);
  const wrong = bk.otp === '0000' ? '1111' : '0000';
  const w1 = await winner.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: wrong });
  assert.equal(w1.status, 400);
  assert.equal((await query('SELECT status FROM bookings WHERE id = $1', [bk.id])).rows[0].status, 'DRIVER_ARRIVING');
  const ok = await winner.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.booking.status, 'RIDE_IN_PROGRESS');
  const inprog = await sc.waitFor('booking:update', (p) => p.id === bk.id && p.status === 'RIDE_IN_PROGRESS');
  assert.equal(inprog.otp, null, 'the code is hidden once used');

  // 13,14. drive to the destination and complete
  await winner.post('/api/driver/location', { lat: 14.9700, lng: 74.7150 });
  await winner.post('/api/driver/location', { lat: DROP.lat, lng: DROP.lng });
  const done = await winner.post(`/api/driver/bookings/${bk.id}/complete`);
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.booking.status, 'COMPLETED');
  assert.ok(done.body.booking.final_fare > 0, "final fare follows the meter");
  const fin = await sc.waitFor('booking:update', (p) => p.id === bk.id && p.status === 'COMPLETED');
  assert.equal(fin.final_fare, done.body.booking.final_fare);
  // completing again is refused
  assert.equal((await winner.post(`/api/driver/bookings/${bk.id}/complete`)).status, 409);

  // 17. admin sees it
  const stats = (await admin.get('/api/admin/stats')).body;
  assert.ok(stats.completed_rides >= 1 && stats.total_fare_recorded >= fin.final_fare);
  const list = (await admin.get('/api/admin/bookings?filter=completed')).body.bookings;
  const mine = list.find((b) => b.id === bk.id);
  assert.ok(mine && mine.customer.name === 'Ravi Kumar' && mine.driver.name);
  const hist = (await admin.get(`/api/admin/bookings/${bk.id}`)).body.history.map((h) => h.to_status);
  assert.deepEqual(hist, ['BOOKING_CREATED', 'DRIVER_SEARCHING', 'DRIVER_ACCEPTED', 'DRIVER_ARRIVING', 'PICKUP_OTP_VERIFIED', 'RIDE_IN_PROGRESS', 'COMPLETED']);
  // driver is free again, and Telegram messages were produced (test mode)
  assert.equal((await winner.get('/api/driver/state')).body.active, null);
  // Telegram messages are recorded in the background (they never hold up a ride), so give them a moment.
  const want = ['NEW YLP TAXI BOOKING', 'DRIVER ACCEPTED', 'RIDE STARTED', 'RIDE COMPLETED'];
  let msgs = [];
  for (let i = 0; i < 20; i++) {
    msgs = (await query("SELECT message FROM notifications WHERE booking_id = $1 AND audience = 'admin'", [bk.id])).rows.map((r) => r.message);
    if (want.every((w) => msgs.some((m) => m.includes(w)))) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(msgs.some((m) => m.startsWith('🛵 NEW YLP TAXI BOOKING') && m.includes(bk.code) && m.includes('Customer: ') && m.includes('Phone: ')), 'booking message names the customer and phone');
  for (const w of want) assert.ok(msgs.some((m) => m.includes(w)), w);

  // a customer cannot read someone else's ride
  const other = await newCustomer('Other', '9000000099');
  assert.equal((await other.get(`/api/customer/bookings/${bk.id}`)).status, 404);
  [driver, d2, cust, admin].forEach((c) => c.close());
});

test('OTP: locks after too many wrong tries; the customer can make a new one', async () => {
  const { c: driver } = await staff('driver@test.local', 'Driver2024x');
  await driver.post('/api/driver/online', { online: true });
  await driver.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng });
  const cust = await newCustomer('Otp Tester', '9000000003');
  const bk = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  await driver.post(`/api/driver/bookings/${bk.id}/start`);
  const wrong = bk.otp === '0000' ? '1111' : '0000';
  for (let i = 0; i < 3; i++) await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: wrong });
  const locked = await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp });
  assert.equal(locked.status, 429, 'even the right code is refused once locked');
  const regen = await cust.post(`/api/customer/bookings/${bk.id}/otp/regenerate`);
  assert.equal(regen.status, 200);
  const fresh = regen.body.booking.otp;
  assert.match(fresh, /^\d{4}$/);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: fresh })).status, 200);
  await driver.post('/api/driver/location', { lat: DROP.lat, lng: DROP.lng });
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/complete`)).status, 200);
  driver.close(); cust.close();
});

test('ride rules: the admin switches the OTP and completion location checks on and off', async () => {
  const admin = new Client(base);
  assert.equal((await admin.post('/api/auth/login', { email: 'admin@test.local', password: 'Admin2024x' })).status, 200);
  const { c: driver } = await staff('driver@test.local', 'Driver2024x');
  await driver.post('/api/driver/online', { online: true });
  const FAR = { lat: 14.9400, lng: 74.6900 }; // ~3.6 km from the pickup, ~6 km from the drop

  // Both checks are on by default.
  const def = await admin.get('/api/admin/ride-rules');
  assert.equal(def.status, 200);
  assert.equal(def.body.rules.otp_near_required, true);
  assert.equal(def.body.rules.complete_near_required, true);

  // Only the admin may change them; bad values are refused.
  assert.equal((await driver.put('/api/admin/ride-rules', { otp_near_required: false, otp_near_m: 500, complete_near_required: false, complete_near_m: 500 })).status, 403);
  assert.equal((await admin.put('/api/admin/ride-rules', { otp_near_required: true, otp_near_m: 10, complete_near_required: true, complete_near_m: 500 })).status, 400);

  // ON: far from the pickup the OTP is refused; far from the drop completion is refused.
  await driver.post('/api/driver/location', FAR);
  const cust = await newCustomer('Rules', '9000000011');
  let bk = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  await driver.post(`/api/driver/bookings/${bk.id}/start`);
  let r = await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'too_far_from_pickup');

  // OFF: the same driver, still far away, can verify and then complete.
  assert.equal((await admin.put('/api/admin/ride-rules', { otp_near_required: false, otp_near_m: 500, complete_near_required: true, complete_near_m: 500 })).status, 200);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp })).status, 200);
  r = await driver.post(`/api/driver/bookings/${bk.id}/complete`);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'too_far_from_destination');
  // A wider distance counts too: 10 km covers the driver's spot (~6 km away).
  assert.equal((await admin.put('/api/admin/ride-rules', { otp_near_required: false, otp_near_m: 500, complete_near_required: true, complete_near_m: 10000 })).status, 200);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/complete`)).status, 200);

  // Both OFF: a full ride from far away.
  assert.equal((await admin.put('/api/admin/ride-rules', { otp_near_required: false, otp_near_m: 500, complete_near_required: false, complete_near_m: 500 })).status, 200);
  bk = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  await driver.post(`/api/driver/bookings/${bk.id}/start`);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp })).status, 200);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/complete`)).status, 200);

  // Back to the defaults for the other tests.
  assert.equal((await admin.put('/api/admin/ride-rules', { otp_near_required: true, otp_near_m: 500, complete_near_required: true, complete_near_m: 500 })).status, 200);
  assert.ok((await query("SELECT 1 FROM audit_logs WHERE action = 'ride_rules.update'")).rows.length >= 1);
  driver.close(); cust.close();
});

test('cancel, expiry and offline rules', async () => {
  const { c: driver } = await staff('driver@test.local', 'Driver2024x');
  const cust = await newCustomer('Cancel Tester', '9000000004');
  const bk = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  // an offline driver cannot accept
  await driver.post('/api/driver/online', { online: false });
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/accept`)).status, 409);
  // customer cancels while searching
  const c1 = await cust.post(`/api/customer/bookings/${bk.id}/cancel`, { reason: 'changed my mind' });
  assert.equal(c1.status, 200);
  assert.equal(c1.body.booking.status, 'CANCELLED');
  assert.equal((await cust.post(`/api/customer/bookings/${bk.id}/cancel`)).status, 409);

  // unanswered requests expire
  const bk2 = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  await query("UPDATE bookings SET expires_at = now() - interval '1 second' WHERE id = $1", [bk2.id]);
  const { expireStale } = await import('../src/rides.js');
  assert.equal(await expireStale(), 1);
  assert.equal((await cust.get(`/api/customer/bookings/${bk2.id}`)).body.booking.status, 'NO_DRIVER_AVAILABLE');
  // and an expired request can no longer be accepted
  await driver.post('/api/driver/online', { online: true });
  assert.equal((await driver.post(`/api/driver/bookings/${bk2.id}/accept`)).status, 409);
  driver.close(); cust.close();
});

test('service area: all India by default; the admin can limit it to a radius around Yellapur', async () => {
  const admin = new Client(base);
  assert.equal((await admin.post('/api/auth/login', { email: 'admin@test.local', password: 'Admin2024x' })).status, 200);
  const cust = await newCustomer('Area', '9000000009');

  // Default: anywhere in India.
  const cfg = await new Client(base).get('/api/config');
  assert.equal(cfg.body.serviceArea.mode, 'india');
  const HUBLI = { lat: 15.3647, lng: 75.124 }; // ~55 km away
  const hubliTrip = await cust.post('/api/quote', { pickup: HUBLI, drop: { lat: 15.38, lng: 75.14 } });
  assert.equal(hubliTrip.status, 200, JSON.stringify(hubliTrip.body));
  const abroad = await cust.post('/api/quote', { pickup: { lat: 51.5, lng: -0.12 }, drop: { lat: 51.51, lng: -0.1 } });
  assert.equal(abroad.status, 422);
  assert.equal(abroad.body.code, 'out_of_area');

  // Only the admin can change it, and bad values are refused.
  assert.equal((await cust.put('/api/admin/service-area', { mode: 'india', radius_km: 5, max_trip_km: 40 })).status, 401);
  assert.equal((await admin.put('/api/admin/service-area', { mode: 'radius', radius_km: 0, max_trip_km: 40 })).status, 400);

  // Limit to 10 km around Yellapur.
  const put = await admin.put('/api/admin/service-area', { mode: 'radius', radius_km: 10, max_trip_km: 40 });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal((await new Client(base).get('/api/config')).body.serviceArea.radiusKm, 10);
  const out = await cust.post('/api/quote', { pickup: HUBLI, drop: { lat: 15.38, lng: 75.14 } });
  assert.equal(out.status, 422);
  assert.match(out.body.error, /10 km of Yellapur/);
  assert.equal((await cust.post('/api/quote', { pickup: PICK, drop: DROP })).status, 200);

  // The trip-length limit is the admin's too.
  assert.equal((await admin.put('/api/admin/service-area', { mode: 'radius', radius_km: 10, max_trip_km: 1 })).status, 200);
  const long = await cust.post('/api/quote', { pickup: PICK, drop: DROP });
  assert.equal(long.status, 422);
  assert.equal(long.body.code, 'too_far');

  // Back to all India for the other tests.
  assert.equal((await admin.put('/api/admin/service-area', { mode: 'india', radius_km: 12, max_trip_km: 40 })).status, 200);
  assert.ok((await query("SELECT 1 FROM audit_logs WHERE action = 'service_area.update'")).rows.length >= 1);
});

test('places: every saved place is searchable, nearest and best match first; any typed place can be booked', async () => {
  // A small stand-in for the OpenStreetMap download.
  const rows = [
    ['n', 1, 'Yellapur Bus Stand', 'yellapur bus stand', 'amenity=bus_station', 14.9668, 74.7096],
    ['n', 2, 'Bus Stop Kirwatti', 'bus stop kirwatti', 'highway=bus_stop', 15.0300, 74.7600],
    ['n', 3, 'Government Hospital', 'government hospital | ಸರ್ಕಾರಿ ಆಸ್ಪತ್ರೆ', 'amenity=hospital', 14.9640, 74.7130],
    ['n', 4, 'Sri Gramadevi Temple', 'sri gramadevi temple', 'amenity=place_of_worship', 14.9700, 74.7150],
    ['n', 5, 'Bisgod', 'bisgod', 'place=village', 14.8990, 74.6560],
  ];
  for (const r of rows) await query('INSERT INTO places (osm_type, osm_id, name, name_search, kind, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7)', r);
  await query("INSERT INTO place_syncs (radius_km, ok, total, by_kind, finished_at) VALUES (25, true, 5, '{\"amenity\":3,\"highway\":1,\"place\":1}', now())");

  const pub = new Client(base);
  let r = await pub.get('/api/places/search?q=bus&lat=14.9651&lng=74.7105');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.places.map((p) => p.name), ['Yellapur Bus Stand', 'Bus Stop Kirwatti'], 'a word starting with what was typed counts as a match; then nearest');
  assert.ok(r.body.places[0].distance_km < 1);
  r = await pub.get('/api/places/search?q=' + encodeURIComponent('ಆಸ್ಪತ್ರೆ'));
  assert.equal(r.body.places[0]?.name, 'Government Hospital', 'Kannada names are searched too');
  r = await pub.get('/api/places/search?q=temple gram');
  assert.equal(r.body.places[0]?.name, 'Sri Gramadevi Temple', 'every word typed must match');
  r = await pub.get('/api/places/all?lat=14.9651&lng=74.7105');
  assert.equal(r.body.total, 5);
  assert.equal(r.body.places[0].name, 'Yellapur Bus Stand', 'nearest first (210 m, then the hospital at 295 m)');
  assert.equal(r.body.places[1].name, 'Government Hospital');

  const admin = new Client(base);
  assert.equal((await admin.post('/api/auth/login', { email: 'admin@test.local', password: 'Admin2024x' })).status, 200);
  const st = await admin.get('/api/admin/places');
  assert.equal(st.body.total, 5);
  assert.equal(st.body.last_ok.total, 5);

  // Search only shows places near the pickup (admin setting, default 20 km): never other towns.
  assert.equal((await admin.put('/api/admin/service-area', { mode: 'india', radius_km: 12, max_trip_km: 40, search_radius_km: 5 })).status, 200);
  r = await pub.get('/api/places/search?q=bus&lat=14.9651&lng=74.7105');
  assert.deepEqual(r.body.places.map((p) => p.name), ['Yellapur Bus Stand'], 'Kirwatti (~9 km) is outside a 5 km search distance');
  r = await pub.get('/api/places/search?q=bus&lat=15.3647&lng=75.1240');
  assert.equal(r.body.places.length, 0, 'a Hubli pickup does not see Yellapur places');
  assert.equal((await admin.get('/api/admin/service-area')).body.search_radius_km ?? (await admin.get('/api/admin/service-area')).body.area?.search_radius_km, 5);
  assert.equal((await admin.put('/api/admin/service-area', { mode: 'india', radius_km: 12, max_trip_km: 40 })).status, 200, 'older clients without the field still save');
  assert.equal((await admin.put('/api/admin/service-area', { mode: 'india', radius_km: 12, max_trip_km: 40, search_radius_km: 20 })).status, 200);

  // The admin can add places missing from every map (grounds, cross roads) and customers find them.
  assert.equal((await pub.post('/api/admin/custom-places', { name: 'X', type: 'ground', lat: 14.96, lng: 74.71 })).status, 401);
  assert.equal((await admin.post('/api/admin/custom-places', { name: 'M', type: 'ground', lat: 14.96, lng: 74.71 })).status, 400);
  const add = await admin.post('/api/admin/custom-places', { name: 'MES Ground', type: 'ground', address: 'near Bus Stand', lat: 14.9670, lng: 74.7120 });
  assert.equal(add.status, 201);
  await admin.post('/api/admin/custom-places', { name: '10th Cross', type: 'cross', lat: 14.9640, lng: 74.7090 });
  r = await pub.get('/api/places/search?q=mes gro&lat=14.9651&lng=74.7105');
  assert.equal(r.body.places[0]?.name, 'MES Ground');
  r = await pub.get('/api/places/search?q=10th&lat=14.9651&lng=74.7105');
  assert.equal(r.body.places[0]?.name, '10th Cross');
  const mine = await admin.get('/api/admin/custom-places');
  assert.equal(mine.body.places.length, 2);
  assert.equal((await admin.del('/api/admin/custom-places/' + add.body.id)).status, 200);
  r = await pub.get('/api/places/search?q=mes gro&lat=14.9651&lng=74.7105');
  assert.equal(r.body.places.length, 0, 'removed places disappear from search');

  // A place that is on no map: the customer types a name and drops a pin.
  const cust = await newCustomer('Manual', '9000000012');
  const own = { lat: 14.9750, lng: 74.7200, address: 'Hegde House, near Sri Gramadevi Temple' };
  const bk = await cust.post('/api/customer/bookings', { pickup: PICK, drop: own });
  assert.equal(bk.status, 201, JSON.stringify(bk.body));
  assert.equal(bk.body.booking.drop.address, own.address);
  await cust.post(`/api/customer/bookings/${bk.body.booking.id}/cancel`, {});
});

test('distance: added up from GPS while riding; drift, bad fixes and jumps are ignored', async () => {
  const { c: driver } = await staff('driver@test.local', 'Driver2024x');
  await driver.post('/api/driver/online', { online: true });
  await driver.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng, accuracy: 8 });
  const cust = await newCustomer('Meter', '9000000013');
  const bk = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  await driver.post(`/api/driver/bookings/${bk.id}/start`);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp })).status, 200);

  // Drive north in 0.001° steps (~110.6 m each), with noise mixed in.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let lat = PICK.lat;
  const send = async (la, ln, acc = 8) => (await driver.post('/api/driver/location', { lat: la, lng: ln, accuracy: acc })).body;
  let res;
  for (let i = 0; i < 10; i++) {
    lat += 0.001;
    res = await send(lat, PICK.lng);
    await send(lat + 0.00005, PICK.lng + 0.00003);       // ~6 m of drift: not driving
    await send(lat + 0.01, PICK.lng, 300);               // a fix with ±300 m accuracy: not trusted
    await sleep(120);
  }
  await send(lat + 0.05, PICK.lng);                      // 5.5 km in a moment: a GPS jump
  res = await send(lat, PICK.lng);                       // back where we really are: no step
  const expected = 10 * 0.1106;                          // ~1.106 km really driven
  assert.ok(Math.abs(res.travelled_km - expected) < 0.02, `travelled ${res.travelled_km} km, expected ~${expected}`);

  // The customer sees the running total too.
  const view = (await cust.get(`/api/customer/bookings/${bk.id}`)).body.booking;
  assert.ok(Math.abs(view.travelled_km - expected) < 0.02);

  await query('UPDATE ride_rules_settings SET complete_near_required = false');
  const { loadRules } = await import('../src/rules.js'); await loadRules();
  const done = await driver.post(`/api/driver/bookings/${bk.id}/complete`);
  assert.equal(done.status, 200);
  assert.ok(Math.abs(done.body.booking.actual_distance_km - expected) < 0.02, 'final distance recorded');
  { const bd = done.body.booking.fare_breakdown; const per = Number(bd.per_km), base = Number(bd.base_fare), min = Number(bd.min_fare), add = Number(bd.additional_charge || 0);
    assert.equal(done.body.booking.final_fare, Math.round(Math.max(min, base + per * done.body.booking.actual_distance_km) + add) + Number(done.body.booking.waiting_charge || 0), 'final fare = km travelled × rate'); }
  await query('UPDATE ride_rules_settings SET complete_near_required = true'); await loadRules();
  driver.close(); cust.close();
});

test('input is validated', async () => {
  const cust = new Client(base);
  assert.equal((await cust.post('/api/customer/session', { name: 'X', phone: '123' })).status, 400);
  assert.equal((await cust.post('/api/customer/session', { name: 'Good Name', phone: '+91 98765 43211' })).status, 200);
  assert.equal((await cust.post('/api/quote', { pickup: { lat: 'a', lng: 1 }, drop: DROP })).status, 400);
  assert.equal((await cust.post('/api/customer/bookings', { pickup: PICK })).status, 400);
  assert.equal((await cust.get('/api/customer/bookings/not-a-uuid')).status, 404);
  assert.equal((await new Client(base).post('/api/auth/login', { email: 'nope', password: 'x' })).status, 400);
});

test('quick ride: pickup only, the meter sets the fare, completes anywhere', async () => {
  const { c: driver } = await staff('driver@test.local', 'Driver2024x');
  await driver.post('/api/driver/online', { online: true });
  await driver.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng, accuracy: 8 });
  const cust = await newCustomer('Quick', '9000000014');
  assert.equal((await cust.post('/api/customer/bookings', { pickup: PICK })).status, 400, 'no destination and not quick');
  const r = await cust.post('/api/customer/bookings', { pickup: PICK, quick: true });
  assert.equal(r.status, 201);
  const bk = r.body.booking;
  assert.equal(bk.quick, true);
  assert.equal(bk.fare, Number(bk.fare_breakdown.min_fare) + Number(bk.fare_breakdown.additional_charge || 0), 'shown price is the minimum');
  const tg = (await query("SELECT message FROM notifications WHERE booking_id = $1 AND audience = 'admin'", [bk.id])).rows;
  for (let i = 0; i < 20 && !tg.length; i++) { await new Promise((s) => setTimeout(s, 100)); tg.push(...(await query("SELECT message FROM notifications WHERE booking_id = $1 AND audience = 'admin'", [bk.id])).rows); }
  assert.ok(tg.some((m) => m.message.includes('QUICK RIDE')), 'Telegram says it is a quick ride');

  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  await driver.post(`/api/driver/bookings/${bk.id}/start`);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp })).status, 200);
  let lat = PICK.lat;
  for (let i = 0; i < 20; i++) { lat += 0.001; await driver.post('/api/driver/location', { lat, lng: PICK.lng, accuracy: 8 }); await new Promise((s) => setTimeout(s, 60)); }
  // ~2.2 km away from the pickup; "complete only near the destination" is on but a quick ride has no destination.
  const done = await driver.post(`/api/driver/bookings/${bk.id}/complete`);
  assert.equal(done.status, 200);
  const b = done.body.booking;
  assert.ok(Math.abs(b.actual_distance_km - 2.212) < 0.03, `travelled ${b.actual_distance_km}`);
  assert.equal(b.final_fare, Math.round(Math.max(Number(b.fare_breakdown.min_fare), Number(b.fare_breakdown.base_fare) + Number(b.fare_breakdown.per_km) * b.actual_distance_km) + Number(b.fare_breakdown.additional_charge || 0)) + Number(b.waiting_charge || 0));
  driver.close(); cust.close();
});

test('app lock: customers see coming soon; only admin-made IDs get in', async () => {
  const admin = new Client(base);
  assert.equal((await admin.post('/api/auth/login', { email: 'admin@test.local', password: 'Admin2024x' })).status, 200);
  const cust = await newCustomer('Locked', '9000000015');
  const body = { pickup: PICK, drop: DROP };
  assert.equal((await cust.put('/api/admin/app-lock', { locked: true })).status, 401, 'customers cannot lock');
  assert.equal((await admin.put('/api/admin/app-lock', { locked: true })).status, 200);
  let cfg = (await cust.get('/api/config')).body;
  assert.equal(cfg.locked, true); assert.equal(cfg.access, false);
  assert.equal((await cust.post('/api/quote', body)).status, 423);
  assert.equal((await cust.post('/api/customer/bookings', { pickup: PICK, quick: true })).status, 423);
  assert.equal((await admin.post('/api/quote', body)).status, 200, 'the admin can still try it');

  assert.equal((await admin.post('/api/admin/access-users', { username: 'ab', password: 'secret12' })).status, 400);
  const add = await admin.post('/api/admin/access-users', { username: 'Tester1', password: 'secret12', label: 'Ravi' });
  assert.equal(add.status, 201);
  assert.equal((await admin.post('/api/admin/access-users', { username: 'tester1', password: 'secret99' })).status, 409);
  const id = add.body.users.find((u) => u.username === 'tester1').id;

  assert.equal((await cust.post('/api/access/login', { username: 'tester1', password: 'wrong123' })).status, 401);
  assert.equal((await cust.post('/api/access/login', { username: 'nobody', password: 'secret12' })).status, 401);
  assert.equal((await cust.post('/api/access/login', { username: 'TESTER1', password: 'secret12' })).status, 200);
  cfg = (await cust.get('/api/config')).body;
  assert.equal(cfg.access, true);
  assert.equal((await cust.post('/api/quote', body)).status, 200, 'with an ID the app works');

  assert.equal((await admin.put(`/api/admin/access-users/${id}`, { active: false })).status, 200);
  assert.equal((await cust.post('/api/quote', body)).status, 423, 'a disabled ID stops working at once');
  assert.equal((await admin.put(`/api/admin/access-users/${id}`, { active: true })).status, 200);
  assert.equal((await cust.post('/api/quote', body)).status, 200);
  assert.equal((await admin.del(`/api/admin/access-users/${id}`)).status, 200);
  assert.equal((await cust.post('/api/quote', body)).status, 423, 'a removed ID stops working');

  assert.equal((await admin.put('/api/admin/app-lock', { locked: false })).status, 200);
  assert.equal((await cust.post('/api/quote', body)).status, 200, 'unlocked: open to everyone');
  assert.ok((await query("SELECT 1 FROM audit_logs WHERE action = 'app.lock'")).rows.length >= 1);
  cust.close();
});

test('distance after a GPS gap uses the road distance only when it is believable', async () => {
  const { gapStepKm } = await import('../src/rides.js');
  assert.equal(gapStepKm(1.0, 120, 1.4), 1.4, 'winding road after 2 min without GPS: road km counted');
  assert.equal(gapStepKm(1.0, 120, 0.8), 1.0, 'never less than the straight line');
  assert.equal(gapStepKm(1.0, 120, 3.5), 1.0, 'a detour over 3× the straight line is not believed');
  assert.equal(gapStepKm(1.0, 120, 0), 1.0);
});

test('readings queued offline by the app count in order; an older reading never counts', async () => {
  const { c: driver } = await staff('driver@test.local', 'Driver2024x');
  await driver.post('/api/driver/online', { online: true });
  await driver.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng, accuracy: 6 });
  const cust = await newCustomer('Queue', '9000000019');
  const bk = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  await driver.post(`/api/driver/bookings/${bk.id}/start`);
  assert.equal((await driver.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp })).status, 200);

  // The pickup was verified 2 minutes ago; then the network was down for 50 s and readings 10 s apart arrive together.
  await query("UPDATE bookings SET track_at = now() - interval '2 minutes' WHERE id = $1", [bk.id]);
  const t0 = Date.now() - 60_000;
  let res;
  for (let i = 0; i <= 5; i++) {
    res = (await driver.post('/api/driver/location', { lat: PICK.lat + 0.001 * i, lng: PICK.lng, accuracy: 6, age: Date.now() - (t0 + i * 10_000) })).body;
  }
  assert.ok(Math.abs(res.travelled_km - 5 * 0.1106) < 0.02, `travelled ${res.travelled_km}`);
  // A late reading from before the last counted one (sent twice by a retry, say) adds nothing.
  const late = (await driver.post('/api/driver/location', { lat: PICK.lat + 0.02, lng: PICK.lng, accuracy: 6, age: Date.now() - (t0 + 5_000) })).body;
  assert.equal(late.travelled_km, res.travelled_km);
  // A fresh reading with no age counts as now.
  const ok = await driver.post('/api/driver/location', { lat: PICK.lat + 0.006, lng: PICK.lng, accuracy: 6 });
  assert.equal(ok.status, 200);
  assert.ok(Math.abs(ok.body.travelled_km - 6 * 0.1106) < 0.02);
  await query("UPDATE bookings SET status = 'CANCELLED' WHERE id = $1", [bk.id]); // free the rider for the next test
  driver.close(); cust.close();
});

test('more requests show during a ride; the next ride is queued, and only one can be under way', async () => {
  const { c: d } = await staff('driver@test.local', 'Driver2024x');
  await d.post('/api/driver/online', { online: true });
  await d.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng, accuracy: 5 });
  const sd = await d.connect();
  const custs = [];
  for (let i = 0; i < 4; i++) custs.push(await newCustomer('Multi' + i, '900000003' + i));
  const book = async (c) => (await c.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  const p = (b, a, body) => d.post(`/api/driver/bookings/${b.id}/${a}`, body);
  const state = async () => (await d.get('/api/driver/state')).body;
  const see = async (i, b) => (await custs[i].get(`/api/customer/bookings/${b.id}`)).body.booking;

  const a = await book(custs[0]);
  assert.equal((await p(a, 'accept')).status, 200);
  await p(a, 'start');
  assert.equal((await p(a, 'verify-otp', { otp: a.otp })).status, 200);

  // On a ride: new requests still arrive live and are listed.
  const live = sd.waitFor('ride:new', (x) => x.id !== a.id, 4000);
  const b = await book(custs[1]);
  assert.equal((await live).id, b.id);
  const c = await book(custs[2]);
  const e = await book(custs[3]);
  let s = await state();
  assert.equal(s.active.id, a.id);
  for (const x of [b, c, e]) assert.ok(s.requests.some((r) => r.id === x.id));

  // Accept two as next; a fourth ride at once is refused.
  assert.equal((await p(b, 'accept')).status, 200);
  assert.equal((await p(c, 'accept')).status, 200);
  const full = await p(e, 'accept');
  assert.equal(full.status, 409);
  assert.equal(full.body.code, 'driver_busy');
  s = await state();
  assert.equal(s.active.id, a.id);
  assert.deepEqual(s.next.map((r) => r.id), [b.id, c.id]);
  let v = await see(1, b);
  assert.equal(v.queued, true);
  assert.equal(v.driver.location, null, 'no live position while carrying someone else');
  assert.equal((await p(b, 'start')).status, 409, 'only one ride under way');

  // Being at the next customer's pickup during this ride does not start their waiting time.
  const loc = await d.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng, accuracy: 5 });
  assert.equal(loc.body.booking_id, a.id);
  assert.equal((await see(1, b)).arrived_at, null);

  // Finish the first: the next one becomes current and its customer is told.
  const sc = await custs[1].connect();
  const told = sc.waitFor('booking:update', (x) => x.id === b.id && x.queued === false, 4000);
  await query("UPDATE drivers SET last_lat = $1, last_lng = $2, last_seen_at = now() WHERE id = (SELECT driver_id FROM bookings WHERE id = $3)", [DROP.lat, DROP.lng, a.id]);
  const done = await p(a, 'complete');
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.ok((await told).driver.location);
  s = await state();
  assert.equal(s.active.id, b.id);
  assert.deepEqual(s.next.map((r) => r.id), [c.id]);

  // The current customer cancels: the one after moves up.
  assert.equal((await custs[1].post(`/api/customer/bookings/${b.id}/cancel`)).status, 200);
  s = await state();
  assert.equal(s.active.id, c.id);
  assert.equal((await see(2, c)).queued, false);
  assert.equal((await p(c, 'start')).status, 200);
  await query("UPDATE bookings SET status = 'CANCELLED' WHERE id = ANY($1)", [[c.id, e.id]]);
  [d, ...custs].forEach((x) => x.close());
});

test('start without a code: one tap near the pickup, then the meter runs', async () => {
  const { c: d } = await staff('driver@test.local', 'Driver2024x');
  await d.post('/api/driver/online', { online: true });
  await d.post('/api/driver/location', { lat: 14.94, lng: 74.69, accuracy: 5 }); // far away
  const cust = await newCustomer('OneTap', '9000000041');
  const bk = (await cust.post('/api/customer/bookings', { pickup: PICK, quick: true })).body.booking;
  assert.equal((await d.post(`/api/driver/bookings/${bk.id}/begin`)).status, 400, 'a code is needed while the rule is on');
  await query('UPDATE ride_rules_settings SET otp_required = false');
  await loadRules();
  assert.equal((await d.post(`/api/driver/bookings/${bk.id}/begin`)).status, 404, 'not this rider\'s ride');
  assert.equal((await d.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  assert.equal((await cust.get(`/api/customer/bookings/${bk.id}`)).body.booking.otp, null);
  const far = await d.post(`/api/driver/bookings/${bk.id}/begin`);
  assert.equal(far.status, 409);
  assert.equal(far.body.code, 'too_far_from_pickup');
  await d.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng, accuracy: 5 });
  const go = await d.post(`/api/driver/bookings/${bk.id}/begin`);
  assert.equal(go.status, 200, JSON.stringify(go.body));
  assert.equal(go.body.booking.status, 'RIDE_IN_PROGRESS');
  const m = await d.post('/api/driver/location', { lat: PICK.lat + 0.01, lng: PICK.lng, accuracy: 5 });
  assert.ok(m.body.travelled_km > 1, 'km count from the tap');
  assert.equal((await d.post(`/api/driver/bookings/${bk.id}/complete`)).status, 200);
  await query('UPDATE ride_rules_settings SET otp_required = true');
  await loadRules();
  d.close(); cust.close();
});

test('a rider who cancels before pickup passes the ride to the other riders; the customer keeps it', async () => {
  const { c: d1 } = await staff('driver@test.local', 'Driver2024x');
  const d2 = new Client(base);
  assert.equal((await d2.post('/api/auth/login', { email: 'second@test.local', password: 'Second2024x' })).status, 200);
  for (const d of [d1, d2]) { await d.post('/api/driver/online', { online: true }); await d.post('/api/driver/location', { lat: PICK.lat, lng: PICK.lng, accuracy: 5 }); }
  const s2 = await d2.connect();
  const cust = await newCustomer('Dropped', '9000000021');
  const sc = await cust.connect();
  const bk = (await cust.post('/api/customer/bookings', { pickup: PICK, drop: DROP })).body.booking;
  assert.equal((await d1.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200);
  await d1.post(`/api/driver/bookings/${bk.id}/start`);

  const reoffer = s2.waitFor('ride:new', (p) => p.id === bk.id, 4000);
  const back = sc.waitFor('booking:update', (p) => p.id === bk.id && p.status === 'DRIVER_SEARCHING', 4000);
  const r = await d1.post(`/api/driver/bookings/${bk.id}/cancel`, { reason: 'Scooter problem' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await reoffer;                                   // the other rider is alerted again
  const seen = await back;                         // the customer is told, and keeps the booking
  assert.equal(seen.driver, null);
  assert.equal((await d1.get('/api/driver/state')).body.active, null, 'the rider who cancelled is free');
  assert.ok(!(await d1.get('/api/driver/state')).body.requests.some((o) => o.id === bk.id), 'never offered back to them');
  assert.ok((await d2.get('/api/driver/state')).body.requests.some((o) => o.id === bk.id));
  assert.equal((await d1.post(`/api/driver/bookings/${bk.id}/accept`)).status, 409, 'cannot take it back');
  assert.equal((await d2.post(`/api/driver/bookings/${bk.id}/accept`)).status, 200, 'another rider takes it');
  const view = (await cust.get(`/api/customer/bookings/${bk.id}`)).body.booking;
  assert.equal(view.status, 'DRIVER_ACCEPTED');
  assert.equal(view.driver.name, 'Second Driver');
  // After pickup a rider cannot drop the ride.
  await d2.post(`/api/driver/bookings/${bk.id}/start`);
  assert.equal((await d2.post(`/api/driver/bookings/${bk.id}/verify-otp`, { otp: bk.otp })).status, 200);
  assert.equal((await d2.post(`/api/driver/bookings/${bk.id}/cancel`, { reason: 'x' })).status, 409);
  await query("UPDATE bookings SET status = 'CANCELLED' WHERE id = $1", [bk.id]);
  [d1, d2, cust].forEach((c) => c.close());
});
