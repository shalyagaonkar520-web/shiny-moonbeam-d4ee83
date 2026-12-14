// Moidin Vadapav dishes: 2 or more of each, in the cart and on the server;
// every dish carries its markup.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const out = await build({ entryPoints: ['src/lib/minQuantity.ts'], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
const web = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const server = await import('../api/_minQuantity.js');

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

const moidin = { id: 'moidin-samosa', hotelId: 'moidin_vadapav', name: 'Samosa' };
const other = { id: 'mumtaz-x', hotelId: 'mumtaz', name: 'X' };
check('Moidin dish needs 2 (web)', web.minQuantityFor(moidin) === 2);
check('Moidin dish needs 2 (server)', server.minQuantityFor(moidin) === 2);
check('by id prefix alone', web.minQuantityFor({ id: 'moidin-goli-bajji' }) === 2 && server.minQuantityFor({ id: 'moidin-goli-bajji' }) === 2);
const plate = { id: 'moidin-mirchi-bajji-plate-of-10-', hotelId: 'moidin_vadapav', name: 'Mirchi Bajji (Plate of 10)' };
check('Mirchi Bajji plate needs only 1', web.minQuantityFor(plate) === 1 && server.minQuantityFor(plate) === 1);
check('1 plate is allowed', web.belowMinimum([{ ...plate, quantity: 1 }]).length === 0 && server.belowMinimum([{ ...plate, quantity: 1 }]).length === 0);
check('other hotels have no minimum', web.minQuantityFor(other) === 1 && server.minQuantityFor(other) === 1);
check('1 of a Moidin dish is below the minimum', web.belowMinimum([{ ...moidin, quantity: 1 }]).length === 1 && server.belowMinimum([{ ...moidin, quantity: 1 }]).length === 1);
check('2 of a Moidin dish is fine', web.belowMinimum([{ ...moidin, quantity: 2 }]).length === 0 && server.belowMinimum([{ ...moidin, quantity: 5 }]).length === 0);
check('1 of another hotel dish is fine', web.belowMinimum([{ ...other, quantity: 1 }]).length === 0);

// Menus: owner's price + markup.
const bundle = async (entry) => {
  const o = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
  return import('data:text/javascript;base64,' + Buffer.from(o.outputFiles[0].text).toString('base64'));
};
const m = await bundle('src/data/moidinVadapavMenu.ts');
const a = await bundle('src/data/alameenVegCafeMenu.ts');
const price = (menu, name) => menu.flatMap((c) => c.items).find((i) => i.name === name)?.price;
check('Moidin: Samosa 20 + 5 = 25', price(m.MOIDIN_VADAPAV_MENU, 'Samosa') === 25);
check('Moidin: Mirchi Bajji plate 50 + 5 = 55', price(m.MOIDIN_VADAPAV_MENU, 'Mirchi Bajji (Plate of 10)') === 55);
check('Moidin: 8 dishes', m.MOIDIN_VADAPAV_MENU.flatMap((c) => c.items).length === 8);
check('Veg Cafe: Aloo Tikka Burger 70 + 29 = 99', price(a.ALAMEEN_VEG_CAFE_MENU, 'Aloo Tikka Burger (Normal)') === 99);
check('Veg Cafe: Almeen special ice cream 150 + 29 = 179', price(a.ALAMEEN_VEG_CAFE_MENU, 'Alameen Veg Cafe Special Ice Cream') === 179);
check('Veg Cafe: 13 dishes, all veg', a.ALAMEEN_VEG_CAFE_MENU.flatMap((c) => c.items).length === 13 && a.ALAMEEN_VEG_CAFE_MENU.flatMap((c) => c.items).every((i) => i.isVeg));

// The server catalog prices them the same way.
const cat = JSON.parse(readFileSync('api/_catalog.json', 'utf8'));
const samosa = Object.values(cat).find((i) => i.name === 'Samosa' && String(i.hotelId) === 'moidin_vadapav');
check('catalog has Moidin Samosa at 25', samosa?.price === 25);

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('all passed');
