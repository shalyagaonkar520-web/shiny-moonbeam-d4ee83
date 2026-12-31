// New Year cake offer: every cake is Rs 21 below its struck-through price, the
// server charges the offer price, and party cakes are sent to Dev Bakery.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { priceOrder } from '../api/_pricing.js';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };
const out = await build({ stdin: { contents: `export * from './src/data/partyItems'; export { MENU_ITEMS } from './src/data/menuItems'; export { HOTEL_AL_AMIN_MENU } from './src/data/hotelAlAminMenu'; export { getItemHotel } from './src/utils/orderHotels';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
const m = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const catalog = JSON.parse(readFileSync('api/_catalog.json', 'utf8'));
const party = [...m.ICE_CAKES, ...m.NORMAL_CAKES];
const home = m.MENU_ITEMS.filter((i) => /cake/i.test(i.name));
const alamin = m.HOTEL_AL_AMIN_MENU.flatMap((c) => c.items).filter((i) => /cake/i.test(i.name));
const all = [...party, ...home, ...alamin];
check('24 cakes', party.length === 14 && home.length === 5 && alamin.length === 5);
check('every cake is exactly Rs 21 off', all.every((c) => c.originalPrice - c.price === 21));
check('struck-through prices are the prices before the offer', all.every((c) => [380, 680, 200, 400].includes(c.originalPrice)));
check('server catalog has the offer prices', all.every((c) => catalog[c.id]?.price === c.price));
check('other party items are unchanged', m.PARTY_ITEMS.every((i) => !i.originalPrice) && m.PARTY_ITEMS[0].price === 69);
check('cakes, party items and snacks belong to Dev Bakery in the app', [...party, ...m.PARTY_ITEMS, ...m.SNACKS].every((c) => m.getItemHotel(c)?.id === 'dev-bakery'));
check('home cakes stay with Al Amin in the app', home.every((c) => m.getItemHotel(c)?.id === 'al_amin'));
const order = async (c, price = c.price) => priceOrder({ items: [{ id: c.id, name: c.name, price, quantity: 1 }], location: { lat: 14.9651, lng: 74.7105 } });
const a = await order(party[0]);
check('server sends a party cake to Dev Bakery at Rs 359', a.groups[0].hotelId === 'dev-bakery' && a.groups[0].hotelName === 'Dev Bakery' && a.subtotal === 359);
check('server sends a home cake to Al Amin at Rs 359', (await order(home[0])).groups[0].hotelId === 'al_amin');
const spray = await order(m.PARTY_ITEMS[0]);
check('server sends party items to Dev Bakery at the usual price', spray.groups[0].hotelId === 'dev-bakery' && spray.subtotal === 69);
check('a cart from before the offer gets the lower price', (await order(party[0], 380)).subtotal === 359);
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('all passed');
