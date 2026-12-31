// Combos: known profit each, a true struck-through price, and sent to Al Amin.
import { readFileSync } from 'node:fs';
import { priceOrder } from '../api/_pricing.js';
import { AL_AMIN_HOTEL_PRICE as COST, computeAlAmin } from '../api/_alaminReport.js';
import { build } from 'esbuild';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };
const out = await build({ entryPoints: ['src/data/combos.ts'], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
const { COMBOS } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const catalog = JSON.parse(readFileSync('api/_catalog.json', 'utf8'));
const PARTS = {
  'cb-1': ['br-5', 'st-7'], 'cb-2': ['br-5', 'br-5', 'st-4'], 'cb-3': ['rn-7', 'st-9'], 'cb-4': ['rn-4', 'rn-3'],
  'cb-5': ['ff-2', 'ff-2', 'ff-2'], 'cb-6': ['vg-1', 'rt-1', 'ff-1'], 'cb-7': ['br-2', 'ff-1'], 'cb-8': ['vg-2', 'rt-5'],
  'cb-9': ['br-4', 'br-4', 'st-7'], 'cb-10': ['br-3', 'br-3', 'rn-3'],
};
// The owner set these two prices; everything else makes Rs 50.
const OWNER_PRICED = { 'cb-9': 49, 'cb-10': -11 };
const SMALL_SPRITE = 10; // hotel price; only in cb-8
const sum = (ids, f) => ids.reduce((n, id) => n + f(id), 0);
check('10 combos', COMBOS.length === 10);
for (const c of COMBOS) {
  const profit = OWNER_PRICED[c.key] ?? 50;
  const parts = PARTS[c.key], sprite = /Sprite/.test(c.name) ? SMALL_SPRITE : 0;
  const cost = sum(parts, (id) => COST[`alamin-${id}`]) + sprite, apart = sum(parts, (id) => catalog[id].price);
  check(`${c.key}: hotel ${cost}, sold ${c.price}, profit ${profit}`, COST[`alamin-${c.key}`] === cost && c.price - cost === profit);
  if (sprite) check(`${c.key}: no struck-through price`, c.originalPrice === undefined);
  else check(`${c.key}: cheaper than buying apart (${apart})`, c.originalPrice === apart && c.price < apart);
}
for (const id of ['cb-1', 'alamin-cb-1']) {
  const o = await priceOrder({ items: [{ id, name: COMBOS.find((c) => c.key === 'cb-1').name, price: 280, quantity: 2 }], location: { lat: 14.9651, lng: 74.7105 } });
  check(`${id} is priced by the server and sent to Al Amin`, o.subtotal === 560 && o.groups.length === 1 && o.groups[0].hotelId === 'al_amin' && !o.flags?.length);
}
check('/alamin counts a combo at the hotel price', computeAlAmin([{ hotelId: 'al_amin', items: [{ id: 'cb-1', name: 'x', quantity: 2 }] }]).total === 460);
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('all passed');
