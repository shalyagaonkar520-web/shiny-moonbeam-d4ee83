// Super Admin -> storefront: the public catalogue and how the app applies it.
import { build } from 'esbuild';
import { buildCatalog, fromFields, isLive, safeUrl } from '../api/_admin/catalog.js';

const out = await build({
  stdin: { contents: `export * from './src/lib/liveMenuApply'; export { MENU_ITEMS } from './src/data/menuItems'; export { PARTNER_HOTEL_PRODUCTS } from './src/data/partnerHotelItems'; export { HOTEL_MALABAR_MENU } from './src/data/hotelMalabarMenu'; export { menuItemId } from './src/lib/dishAvailability';`, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'silent',
  loader: { '.webp': 'empty', '.png': 'empty', '.jpg': 'empty', '.svg': 'empty', '.css': 'empty' },
});
const lib = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`); if (!ok) failed++; };

// ── Firestore REST parsing ──
const f = fromFields({
  name: { stringValue: 'Biryani' }, price: { integerValue: '159' }, half: { doubleValue: 89.5 },
  on: { booleanValue: true }, tags: { arrayValue: { values: [{ stringValue: 'a' }] } },
  nested: { mapValue: { fields: { x: { integerValue: '1' } } } }, at: { timestampValue: '2026-12-24T00:00:00Z' },
});
check('REST values parse', f.name === 'Biryani' && f.price === 159 && f.half === 89.5 && f.on === true && f.tags[0] === 'a' && f.nested.x === 1 && f.at.startsWith('2026'));

// ── Scheduling ──
const now = Date.parse('2026-12-24T12:00:00Z');
check('inactive is hidden', !isLive({ active: false }, now));
check('future banner is hidden', !isLive({ startAt: '2026-12-25T00:00:00Z' }, now));
check('expired banner is hidden', !isLive({ endAt: '2026-12-23T00:00:00Z' }, now));
check('in-window banner shows', isLive({ startAt: '2026-12-01T00:00:00Z', endAt: '2026-12-31T00:00:00Z' }, now));
check('only https links and images pass', safeUrl('https://a.b/c.jpg') && !safeUrl('http://a.b') && !safeUrl('javascript:alert(1)') && !safeUrl('data:text/html,x'));

// ── Catalogue gate: dish data only when liveMenu is on ──
const docs = {
  banners: [{ id: 'b1', title: 'Offer', image: 'https://x/y.jpg', link: 'restaurant:malabar', sortOrder: 2 }, { id: 'b0', title: 'Hidden', active: false }],
  announcements: [{ id: 'a1', title: 'Hi', subtitle: 'Open late', tone: 'bogus' }],
  homeSections: [],
  menuItems: [{ id: 'malabar__chicken-biryani', hotelId: 'malabar', name: 'Chicken Biryani', price: 99, priceUpdatedAt: 'x', image: 'http://insecure/p.jpg' }],
};
const reader = (liveMenu) => ({ getDoc: async () => ({ liveMenu }), list: async (c) => docs[c] || [] });
const off = await buildCatalog(reader(false), now);
check('liveMenu off: no dishes sent', off.items.length === 0 && off.liveMenu === false);
check('banners still sent, hidden one filtered', off.banners.length === 1 && off.banners[0].id === 'b1');
check('announcement tone sanitised', off.announcements[0].tone === 'info' && off.announcements[0].message === 'Open late');
const on = await buildCatalog(reader(true), now);
check('liveMenu on: dishes sent', on.items.length === 1 && on.items[0].priced === true);
check('insecure image dropped', on.items[0].image === undefined);

// ── Applying to the in-app menus ──
const malabar = lib.HOTEL_MALABAR_MENU.flatMap((c) => c.items);
const target = malabar[0];
const original = target.price;
const id = lib.menuItemId('malabar', target.name);
const homeBefore = lib.PARTNER_HOTEL_PRODUCTS.find((p) => p.hotelId === 'malabar' && p.name === target.name)?.price;

lib.applyLiveMenu([{ id, hotelId: 'malabar', name: target.name, price: original + 40, priced: true }], false);
check('switched off: prices untouched', target.price === original);

lib.applyLiveMenu([{ id, hotelId: 'malabar', name: target.name, price: original + 40, priced: true }], true);
check('switched on: menu page price changes', target.price === original + 40, `${target.price}`);
const homeAfter = lib.PARTNER_HOTEL_PRODUCTS.find((p) => p.hotelId === 'malabar' && p.name === target.name)?.price;
check('home list price changes too', homeAfter === homeBefore + 40, `${homeBefore} -> ${homeAfter}`);

lib.applyLiveMenu([{ id, hotelId: 'malabar', name: target.name, price: original + 40, priced: false }], true);
check('a dish not priced in the panel keeps the app price', target.price === original);

lib.applyLiveMenu([{ id, hotelId: 'malabar', name: target.name, price: 500, salePrice: 450, priced: true }], true);
check('sale price is what customers pay', target.price === 450 && target.originalPrice === 500);

lib.applyLiveMenu([{ id, hotelId: 'malabar', name: target.name, price: 500, priced: true, image: 'http://insecure/x.jpg' }], true);
check('insecure image ignored', !String(target.image).startsWith('http://'));

const before = lib.PARTNER_HOTEL_PRODUCTS.length;
lib.applyLiveMenu([{ id: 'malabar__panel-only-dish', hotelId: 'malabar', name: 'Panel Only Dish', price: 77, priced: true }], true);
const added = lib.PARTNER_HOTEL_PRODUCTS.find((p) => p.id === 'malabar__panel-only-dish');
check('panel-only dish is added under its restaurant', !!added && added.price === 77 && added.hotelId === 'malabar' && !!added.hotelPath);

lib.applyLiveMenu([], true);
check('empty catalogue restores everything', target.price === original && lib.PARTNER_HOTEL_PRODUCTS.length === before && !lib.PARTNER_HOTEL_PRODUCTS.some((p) => p.id === 'malabar__panel-only-dish'));
check('home price restored', lib.PARTNER_HOTEL_PRODUCTS.find((p) => p.hotelId === 'malabar' && p.name === target.name)?.price === homeBefore);

const mmk = lib.PARTNER_HOTEL_PRODUCTS.find((p) => p.hotelId === 'moms_magic_kitchen');
const mmkBefore = mmk.price;
lib.applyLiveMenu([{ id: lib.menuItemId('moms-magic', mmk.name), hotelId: 'moms-magic', name: mmk.name, price: mmkBefore + 5, priced: true }], true);
check('Moms Magic Kitchen maps to the panel id moms-magic', mmk.price === mmkBefore + 5, `${mmkBefore} -> ${mmk.price}`);
lib.applyLiveMenu([], true);
check('and is restored', mmk.price === mmkBefore);

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
