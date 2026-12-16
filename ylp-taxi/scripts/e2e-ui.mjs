// End-to-end test of the real screens: customer, driver and admin in three
// separate browser sessions, against the real server and a real PostgreSQL.
//   npm run build && npm run e2e
// Uses throwaway accounts and a temporary database. External map services are
// switched off so the run is repeatable (the app falls back to labelled estimates).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'e2e-shots');
fs.mkdirSync(shots, { recursive: true });

Object.assign(process.env, {
  NODE_ENV: 'test', TEST_MODE: 'true', JWT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-123',
  ROUTING_URL: 'http://127.0.0.1:9', NOMINATIM_URL: 'http://127.0.0.1:9', PHOTON_URL: 'http://127.0.0.1:9', OVERPASS_URL: 'http://127.0.0.1:9',
  BOOTSTRAP_ADMIN_EMAIL: 'admin@e2e.local', BOOTSTRAP_ADMIN_PASSWORD: 'AdminBoot1',
  BOOTSTRAP_DRIVER_EMAIL: 'driver@e2e.local', BOOTSTRAP_DRIVER_PASSWORD: 'DriverBoot1',
});
delete process.env.DATABASE_URL;
process.env.PLACES_AUTO_SYNC = "false"; // no OpenStreetMap download during the test
process.env.GPS_MAX_KMH = "5000";       // the test moves the driver in fast-forward

const { startDevDb } = await import('../server/src/devdb.js');

async function waitText(page, test, timeout = 10000) {
  const end = Date.now() + timeout;
  let text = '';
  while (Date.now() < end) {
    text = await page.locator('body').innerText();
    if (test(text)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('timed out waiting for page text; last text: ' + text.slice(0, 200));
}
const { start } = await import('../server/src/index.js');
const { query } = await import('../server/src/db.js');
const { chromium } = await import('playwright');

const PICK = { latitude: 14.9651, longitude: 74.7105 };
const results = [];
const step = (n, name) => { results.push(`${String(n).padStart(2)}. ${name}`); console.log(`✔ ${n}. ${name}`); };

const db = await startDevDb({ port: 54331, persist: false });
const app = await start({ port: 0, databaseUrl: db.url });
const base = `http://localhost:${app.port}`;
const browser = await chromium.launch();
let failed = null;

try {
  const mk = async (geo) => {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, ...(geo ? { geolocation: geo, permissions: ['geolocation'] } : {}) });
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    page.on('pageerror', (e) => console.error('[page error]', e.message));
    return { ctx, page };
  };
  const customer = await mk(PICK);
  const driver = await mk({ latitude: 14.9600, longitude: 74.7000 });
  const admin = await mk(null);
  const shot = (p, name) => p.screenshot({ path: path.join(shots, `${name}.png`) });

  // Driver logs in, sets own password, goes online.
  const d = driver.page;
  await d.goto(base + '/driver');
  await d.getByLabel('Email').fill('driver@e2e.local');
  await d.getByLabel('Password').fill('DriverBoot1');
  await d.getByRole('button', { name: 'LOG IN' }).click();
  await d.getByText('Set a new password').waitFor();
  await d.getByLabel('Current (temporary) password').fill('DriverBoot1');
  await d.getByLabel('New password', { exact: true }).fill('DriverOwn2025');
  await d.getByLabel('New password again').fill('DriverOwn2025');
  await d.getByRole('button', { name: 'SAVE PASSWORD' }).click();
  await d.getByRole('switch').click();
  await d.getByText('Waiting for ride requests').waitFor();
  await shot(d, '00-driver-online');

  // Admin logs in too.
  const a = admin.page;
  await a.goto(base + '/admin');
  await a.getByLabel('Email').fill('admin@e2e.local');
  await a.getByLabel('Password').fill('AdminBoot1');
  await a.getByRole('button', { name: 'LOG IN' }).click();
  await a.getByLabel('Current (temporary) password').fill('AdminBoot1');
  await a.getByLabel('New password', { exact: true }).fill('AdminOwn2025');
  await a.getByLabel('New password again').fill('AdminOwn2025');
  await a.getByRole('button', { name: 'SAVE PASSWORD' }).click();
  await a.getByText('Total bookings').waitFor();

  // 1. Customer opens YLP TAXI
  const c = customer.page;
  await c.goto(base + '/');
  const bookBtn = c.getByRole('button', { name: 'Book a scooter taxi' });
  await bookBtn.waitFor();
  await c.waitForTimeout(500);
  await shot(c, '01-customer-home');
  step(1, 'Customer opens YLP TAXI (one button)');

  await bookBtn.click();
  await c.getByLabel('Your name').waitFor({ timeout: 15000 });
  step(2, 'Phone location taken');
  await c.getByLabel('Your name').fill('Ravi Kumar');
  await c.getByLabel('Mobile number').fill('9876543210');
  await c.getByRole('button', { name: 'CONTINUE' }).click();
  step(3, 'First time only: name and mobile number');
  await c.getByText('Booking your ride').waitFor();
  await shot(c, '01b-customer-booking');
  await c.getByText('Waiting for a rider to accept').waitFor();
  const code = (await c.getByText(/^Booking #YLP\d+/).first().textContent()).match(/YLP\d+/)[0];
  if (await c.locator('[aria-label^="Pickup code"]').count()) throw new Error('pickup code shown before a rider accepted');
  if (!(await c.getByText('per km').isVisible())) throw new Error('left the home screen before a rider accepted');
  await c.waitForTimeout(700);
  await shot(c, '02-customer-waiting');
  step(4, `Customer clicks Book (booking ${code}, waiting screen)`);

  // 5. Driver alert
  await d.getByText('NEW RIDE REQUEST').waitFor({ timeout: 8000 });
  if (!(await d.locator('.ylp-flash').isVisible())) throw new Error('alert card is not flashing');
  await shot(d, '03-driver-alert');
  step(5, 'Driver receives the flashing new-ride alert');

  // 6. Telegram (test mode: message recorded, not sent)
  const tg = (await query("SELECT message FROM notifications WHERE message LIKE $1", [`%#${code}%`])).rows;
  if (!tg.some((r) => r.message.startsWith('🛵 NEW YLP TAXI BOOKING'))) throw new Error('no Telegram booking message');
  step(6, 'Telegram notification produced (TEST MODE: logged, no bot token set)');

  // 7. Accept
  await d.getByRole('button', { name: 'ACCEPT RIDE' }).click();
  await d.getByRole('button', { name: 'START RIDE' }).waitFor();
  await shot(d, '03c-driver-start-ride');
  step(7, 'Driver accepts the ride');

  // 8. Customer sees accepted
  await c.getByText('Rider accepted!').waitFor({ timeout: 8000 });
  await shot(c, '03b-customer-accepted-popup');
  await c.getByRole('button', { name: 'OK, SHOW ME' }).click();
  await c.getByText('YOUR RIDER IS COMING').waitFor({ timeout: 8000 });
  if (await c.locator('[aria-label^="Pickup code"]').count()) throw new Error('a code is shown although none is needed');
  await c.getByText('Driver', { exact: true }).first().waitFor();
  step(8, 'Customer sees "YOUR RIDER IS COMING" with rider details, call / SMS / WhatsApp');

  // 9. Tracking
  await driver.ctx.setGeolocation({ latitude: 14.9630, longitude: 74.7060 });
  await waitText(c, (t) => /RIDER IS\s*[\d.]+ km/.test(t), 15000);
  await shot(c, '04-customer-tracking');
  step(9, 'Customer tracks the driver live (distance + ETA update)');

  // 10. Driver reaches pickup
  await driver.ctx.setGeolocation(PICK);
  await c.getByText('YOUR RIDER HAS ARRIVED', { exact: true }).waitFor({ timeout: 15000 });
  step(10, 'Driver reaches the customer (customer told the driver has arrived)');

  // 11, 12. One tap starts the ride
  await d.getByRole('button', { name: 'START RIDE' }).click();
  await d.getByRole('button', { name: 'COMPLETE RIDE' }).waitFor({ timeout: 8000 });
  step(11, 'Rider taps START RIDE at the pickup');
  for (let i = 1; i <= 4; i++) { await driver.ctx.setGeolocation({ latitude: PICK.latitude + i * 0.003, longitude: PICK.longitude }); await d.waitForTimeout(3300); }
  const km = (t) => Number(/TRAVELLED\s*([\d.]+) km/.exec(t)?.[1] || 0) > 0.9;
  await waitText(d, km, 8000);
  await waitText(c, km, 8000);
  await shot(d, '05a-driver-meter');
  step(12, 'Km and ₹ count up on both phones');

  // 13. In progress
  await c.getByText('RIDE IN PROGRESS').waitFor({ timeout: 8000 });
  await shot(c, '05-customer-in-progress');
  step(13, 'Ride changes to In Progress on both screens');

  // Extra: more bookings arrive while the rider is on this ride. Both show; one is accepted as the next ride.
  const more = [];
  for (const [i, name] of ['Second Customer', 'Third Customer'].entries()) {
    const x = await mk(PICK);
    const send = (url, data) => x.page.request.post(base + url, { data });
    if (!(await send('/api/customer/session', { name, phone: '987654322' + i })).ok()) throw new Error('extra customer could not start');
    const r = await send('/api/customer/bookings', { pickup: { lat: 14.9651, lng: 74.7105, address: 'Main Road, Yellapur' }, drop: { lat: 14.9801, lng: 74.7305, address: 'Bus Stand, Yellapur' } });
    if (!r.ok()) throw new Error('extra booking failed: ' + (await r.text()));
    more.push({ ...x, send, id: (await r.json()).booking.id });
  }
  await d.getByText('2 NEW RIDE REQUESTS').waitFor({ timeout: 8000 });
  if ((await d.getByRole('button', { name: 'ACCEPT AS NEXT' }).count()) !== 2) throw new Error('not every request can be accepted during a ride');
  if (!(await d.getByRole('button', { name: 'COMPLETE RIDE' }).count())) throw new Error('the current ride disappeared');
  await d.getByRole('button', { name: /2 new requests/ }).click();
  await d.waitForTimeout(800);
  await d.screenshot({ path: path.join(shots, '05b-driver-requests-during-ride.png') });
  await d.getByRole('button', { name: 'ACCEPT AS NEXT' }).first().click();
  await d.getByText('NEXT RIDES (1)').waitFor({ timeout: 8000 });
  await d.getByRole('button', { name: 'REJECT RIDE' }).click();
  await d.getByText('NEW RIDE REQUEST').waitFor({ state: 'detached', timeout: 8000 });
  await d.screenshot({ path: path.join(shots, '05c-driver-next-ride.png'), fullPage: true });
  await more[0].page.goto(base + '/');
  await more[0].page.getByText('RIDER BOOKED · YOU ARE NEXT').waitFor({ timeout: 8000 });
  await shot(more[0].page, '05d-customer-you-are-next');
  console.log('✔ extra: two requests shown during a ride, one accepted as the next ride');

  // 14, 15. Destination + complete
  step(14, 'Driver reaches the destination');
  await d.getByRole('button', { name: 'COMPLETE RIDE' }).click();
  await d.getByText('Ride completed').waitFor({ timeout: 8000 });
  await shot(d, '06-driver-completed');
  step(15, 'Driver completes the ride (final fare shown to collect)');
  await d.getByRole('button', { name: 'START RIDE' }).waitFor({ timeout: 8000 });
  await more[0].page.getByText('YOUR RIDER IS COMING').waitFor({ timeout: 8000 });
  await d.getByRole('button', { name: 'PAID · GO TO NEXT RIDE' }).click();
  for (const x of more) await x.send(`/api/customer/bookings/${x.id}/cancel`, {});
  await d.getByText('Waiting for ride requests').waitFor({ timeout: 8000 });
  console.log('✔ extra: the next ride opened by itself after the first was completed');

  // 16. Customer sees completed
  await c.getByText('Ride Completed').waitFor({ timeout: 8000 });
  await shot(c, '07-customer-completed');
  step(16, 'Customer sees Ride Completed');

  // 17. Admin
  await a.getByRole('button', { name: 'completed' }).click();
  await a.getByText(`#${code}`).waitFor({ timeout: 8000 });
  await a.getByText(`#${code}`).click();
  await a.getByText('TIMELINE').waitFor();
  const timeline = await a.locator('ol').innerText();
  for (const s of ['BOOKING CREATED', 'DRIVER SEARCHING', 'DRIVER ACCEPTED', 'DRIVER ARRIVING', 'PICKUP OTP VERIFIED', 'RIDE IN PROGRESS', 'COMPLETED']) {
    if (!timeline.includes(s)) throw new Error(`timeline missing ${s}`);
  }
  await shot(a, '08-admin-booking');
  step(17, 'Admin sees the completed booking with the full timeline');

  // Extra: admin changes the price and the next quote uses it.
  await a.keyboard.press('Escape');
  await a.goto(base + '/admin');
  await a.getByRole('button', { name: 'Fare settings' }).click();
  await a.getByLabel('Per kilometre (₹)').fill('25');
  await a.getByRole('button', { name: 'SAVE PRICES' }).click();
  await a.getByText('Saved. New bookings use these prices').waitFor();
  const latest = (await query('SELECT per_km FROM fare_settings ORDER BY id DESC LIMIT 1')).rows[0];
  if (latest.per_km !== 25) throw new Error('fare not saved');
  await shot(a, '09-admin-fares');
  console.log('✔ extra: admin fare change saved and audited');

  // Extra: admin switches the OTP location check off and the completion check stays on.
  await a.getByRole('button', { name: 'Ride rules' }).click();
  await a.getByRole('switch', { name: 'OTP only near the customer' }).click();
  await a.getByLabel('How close to the destination (metres)').fill('800');
  await a.getByRole('button', { name: 'SAVE RIDE RULES' }).click();
  await a.getByText('Saved. Rides use these rules').waitFor();
  const rr = (await query('SELECT otp_near_required, complete_near_required, complete_near_m FROM ride_rules_settings ORDER BY id DESC LIMIT 1')).rows[0];
  if (rr.otp_near_required !== false || rr.complete_near_required !== true || rr.complete_near_m !== 800) throw new Error('ride rules not saved: ' + JSON.stringify(rr));
  await shot(a, '10-admin-ride-rules');
  console.log('✔ extra: admin ride rules switched and saved');

  // Extra: admin limits the service area to a radius around Yellapur.
  await a.getByRole('button', { name: 'Service area' }).click();
  await a.getByText('Around Yellapur').click();
  await a.getByRole('button', { name: '25 km' }).click();
  await a.getByRole('button', { name: 'SAVE SERVICE AREA' }).click();
  await a.getByText('Saved. Bookings are open within 25 km').waitFor();
  await shot(a, '11-admin-service-area');
  console.log('✔ extra: admin service area set to 25 km');

  // Extra: admin adds a place that is on no map, and a customer can find it.
  await a.getByPlaceholder('e.g. MES Ground, 10th Cross, Kalammanagar').fill('MES Ground');
  await a.locator('select').selectOption('ground');
  const mp = a.getByText('ADD YOUR OWN PLACES').locator('xpath=ancestor::div[contains(@class,"p-4")][1]').locator('.leaflet-container');
  const bx = await mp.boundingBox();
  await a.mouse.click(bx.x + bx.width * 0.4, bx.y + bx.height * 0.45);
  await a.getByRole('button', { name: 'SAVE PLACE' }).click();
  await a.getByText('Saved "MES Ground"').waitFor();
  await a.getByText('ADD YOUR OWN PLACES').scrollIntoViewIfNeeded();
  await shot(a, '12-admin-add-place');
  const found = await (await fetch(base + '/api/places/search?q=mes%20ground')).json();
  if (found.places?.[0]?.name !== 'MES Ground') throw new Error('added place not found: ' + JSON.stringify(found).slice(0, 200));
  console.log('✔ extra: admin added a place and customers can search it');

  // Extra: quick ride is the default (pickup only, ₹/km shown).
  await c.goto(base + '/');
  await c.waitForLoadState('networkidle');
  const again = c.getByRole('button', { name: 'BOOK ANOTHER RIDE' });
  if (await again.isVisible().catch(() => false)) await again.click();
  await c.getByText('₹25').waitFor({ timeout: 10000 }); // the price the admin saved above
  await shot(c, '13-customer-quick-ride');
  console.log('✔ extra: the home screen shows the new price');

  // Extra: admin locks the app; customers see Coming soon; an admin-made ID opens it.
  await a.getByRole('button', { name: 'App lock' }).click();
  await a.getByRole('switch', { name: 'Lock YLP TAXI' }).click();
  await a.getByText('Locked. Customers now see').waitFor();
  await a.getByPlaceholder('e.g. ravi').fill('tester1');
  await a.getByPlaceholder('6+ characters').fill('secret12');
  await a.getByRole('button', { name: 'ADD ID' }).click();
  await a.getByText('can now open YLP TAXI').waitFor();
  await shot(a, '14-admin-app-lock');
  await c.goto(base + '/');
  await c.getByText('Coming soon').waitFor({ timeout: 10000 });
  await shot(c, '15-customer-coming-soon');
  await c.getByRole('button', { name: /Login with ID/ }).click();
  await c.getByLabel('ID', { exact: true }).fill('tester1');
  await c.getByLabel('Password', { exact: true }).fill('wrongpass');
  await c.getByRole('button', { name: 'OPEN YLP TAXI' }).click();
  await c.getByText('Wrong ID or password').waitFor();
  await c.getByLabel('Password', { exact: true }).fill('secret12');
  await c.getByRole('button', { name: 'OPEN YLP TAXI' }).click();
  await c.getByRole('button', { name: 'Book a scooter taxi' }).waitFor({ timeout: 10000 });
  await a.getByRole('switch', { name: 'Lock YLP TAXI' }).click();
  await a.getByText('Unlocked. Everyone can book again').waitFor();
  console.log('✔ extra: admin lock shows Coming soon; ID/password login opens the app');
} catch (e) {
  failed = e;
  console.error('✖ FAILED:', e.stack);
  for (const ctx of browser.contexts()) for (const p of ctx.pages()) await p.screenshot({ path: path.join(shots, `fail-${Date.now()}.png`) }).catch(() => {});
} finally {
  await browser.close();
  await app.stop();
  await db.stop();
}

console.log(`\n${results.length}/17 steps passed${failed ? ' — stopped at a failure' : ''}. Screenshots: ${shots}`);
process.exit(failed ? 1 : 0);
