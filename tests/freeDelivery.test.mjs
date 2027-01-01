// Delivery is free every Saturday and Sunday (IST). The browser and the server
// apply the same rule, in IST whatever the machine's time zone.
import { build } from 'esbuild';

const out = await build({ entryPoints: ['src/lib/freeDeliveryDays.ts'], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
const web = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const server = await import('../api/_freeDeliveryDays.js');

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };
// IST is UTC+5:30. 21 Nov 2026 is a Saturday, 22 Nov a Sunday.
const ist = (d, h = 12, m = 0, s = 0) => new Date(Date.UTC(2026, 10, d, h, m, s) - 330 * 60 * 1000);
const both = (d) => [web.isWeekendFreeDelivery(d), server.isWeekendFreeDelivery(d)];

const cases = [
  ['Fri 20 Nov midday is charged', ist(20), false],
  ['Fri 20 Nov 11:59:59 PM IST is charged', ist(20, 23, 59, 59), false],
  ['Sat 21 Nov 12:00:00 AM IST is free', ist(21, 0, 0, 0), true],
  ['Sat 21 Nov midday is free', ist(21), true],
  ['Sun 22 Nov midday is free', ist(22), true],
  ['Sun 22 Nov 11:59:59 PM IST is free', ist(22, 23, 59, 59), true],
  ['Mon 23 Nov 12:00:00 AM IST is charged', ist(23, 0, 0, 0), false],
  ['Wed 25 Nov is charged', ist(25), false],
  ['Sat 28 Nov (next weekend) is free', ist(28), true],
];
for (const [name, d, want] of cases) { const [w, s] = both(d); check(name, w === want && s === want); }
check('reason text matches', web.WEEKEND_FREE_DELIVERY_REASON === server.WEEKEND_FREE_DELIVERY_REASON);

// The server's real price calculation uses the same rule.
const { priceOrder } = await import('../api/_pricing.js');
const home = { lat: 14.9651, lng: 74.7105 };
const order = (now) => priceOrder({ items: [{ id: 'ff-1', name: 'Masala Papad', price: 1, quantity: 2 }], location: home, now });
const fri = await order(ist(20)); const sat = await order(ist(21)); const sun = await order(ist(22)); const mon = await order(ist(23));
check('Friday order pays delivery', fri.deliveryCharge === 20 && fri.freeDeliveryReason === '');
check('Saturday order has free delivery', sat.deliveryCharge === 0 && sat.freeDeliveryReason === 'Weekend Free Delivery');
check('Sunday order has free delivery', sun.deliveryCharge === 0 && sun.grandTotal === sun.subtotal);
check('Monday order pays delivery again', mon.deliveryCharge === 20);

// Free every day 24-30 Dec; the look runs a day longer.
const istD = (y, mo, d, h = 12, m = 0, s = 0) => new Date(Date.UTC(y, mo, d, h, m, s) - 330 * 60 * 1000);
const xmasCases = [
  ['Wed 23 Dec 11:59:59 PM IST is charged', istD(2026, 11, 23, 23, 59, 59), ''],
  ['Mon 28 Dec 12:00:00 AM IST is free', istD(2026, 11, 28, 0, 0, 0), 'Christmas Free Delivery'],
  ['Wed 30 Dec 11:59:59 PM IST is free', istD(2026, 11, 30, 23, 59, 59), 'Christmas Free Delivery'],
  ['Thu 31 Dec 12:00:00 AM IST is charged', istD(2026, 11, 31, 0, 0, 0), ''],
  ['Thu 31 Dec is charged', istD(2026, 11, 31), ''],
  ['Fri 1 Jan 2027 12:00:00 AM IST is free', istD(2027, 0, 1, 0, 0, 0), 'Free Delivery Offer'],
  ['Mon 4 Jan 2027 is free', istD(2027, 0, 4), 'Free Delivery Offer'],
  ['Wed 16 Jun 2027 is still free', istD(2027, 5, 16), 'Free Delivery Offer'],
];
for (const [name, d, want] of xmasCases) check(name, web.freeDeliveryReasonAt(d) === want && server.freeDeliveryReasonAt(d) === want);
const tue29 = await order(istD(2026, 11, 29));
check('Tue 29 Dec order has free delivery', tue29.deliveryCharge === 0 && tue29.freeDeliveryReason === 'Christmas Free Delivery');
const thu31 = await order(istD(2026, 11, 31));
check('Thu 31 Dec order pays delivery', thu31.deliveryCharge === 20 && thu31.freeDeliveryReason === '');
const mon4 = await order(istD(2027, 0, 4));
check('Mon 4 Jan 2027 order has free delivery', mon4.deliveryCharge === 0 && mon4.grandTotal === mon4.subtotal);
check('Every-day start matches', web.EVERY_DAY_START_MS === server.EVERY_DAY_START_MS);

// The panel's two switches. 4 Jan 2027 is a Monday, 9 Jan a Saturday.
const monday = istD(2027, 0, 4), saturday = istD(2027, 0, 9);
const switchCases = [
  ['both on', { freeDeliveryEveryDay: true, freeDeliveryWeekends: true }, true, true],
  ['every day off, weekends on', { freeDeliveryEveryDay: false, freeDeliveryWeekends: true }, false, true],
  ['both off', { freeDeliveryEveryDay: false, freeDeliveryWeekends: false }, false, false],
  ['every day on, weekends off', { freeDeliveryEveryDay: true, freeDeliveryWeekends: false }, true, true],
  ['never touched', {}, true, true],
];
for (const [name, sw, mon, sat] of switchCases) {
  check(`${name}: site`, !!web.freeDeliveryReasonAt(monday, sw) === mon && !!web.freeDeliveryReasonAt(saturday, sw) === sat);
  const price = (now) => priceOrder({ items: [{ id: 'ff-1', name: 'Masala Papad', price: 1, quantity: 2 }], location: home, now, settings: sw });
  const [m, s] = [await price(monday), await price(saturday)];
  check(`${name}: server`, m.deliveryCharge === (mon ? 0 : 20) && s.deliveryCharge === (sat ? 0 : 20));
}
check('Offer windows match', web.FREE_OFFER_START_MS === server.FREE_OFFER_START_MS && web.FREE_OFFER_END_MS === server.FREE_OFFER_END_MS);
check('Christmas look is on till 31 Dec 11:59:59 PM IST', web.isChristmasSeason(istD(2026, 11, 31, 23, 59, 59)));
check('Christmas look is off from 1 Jan 12:00:00 AM IST', !web.isChristmasSeason(istD(2027, 0, 1, 0, 0, 0)));
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
