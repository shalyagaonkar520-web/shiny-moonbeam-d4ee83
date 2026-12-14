// The home page's own food menu (ff-2 Shawarma, br-5 ...) is Hotel Al Amin's menu.
// Those dishes must be dispatched to Al Amin, not to the Moms Magic Kitchen record.
import { priceOrder } from '../api/_pricing.js';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };
const loc = { lat: 14.9651, lng: 74.7105 };
const hotelsOf = async (items) => (await priceOrder({ items, location: loc })).groups.map((g) => g.hotelId).sort().join(',');

check('home Shawarma (ff-2) goes to Al Amin', (await hotelsOf([{ id: 'ff-2', name: 'Shawarma', price: 99, quantity: 1 }])) === 'al_amin');
check('home Chicken Biryani Full (br-5) goes to Al Amin', (await hotelsOf([{ id: 'br-5', name: 'Chicken Biryani Full', price: 179, quantity: 1 }])) === 'al_amin');
check('an Al Amin menu dish stays Al Amin', (await hotelsOf([{ id: 'alamin-ff-2', name: 'Shawarma', price: 99, quantity: 1 }])) === 'al_amin');
check('a Moms Magic Kitchen dish is not moved', (await hotelsOf([{ id: 'mmk-veg-fried-rice', name: 'x', price: 100, quantity: 1 }])) === 'moms-magic');
check('cakes (no Al Amin twin) stay with the own kitchen', (await hotelsOf([{ id: 'ice-cake-1-05', name: 'Butterscotch Cake (0.5kg)', price: 380, quantity: 1 }])) === 'moms-magic');
check('mixed cart is split by kitchen', (await hotelsOf([{ id: 'ff-2', name: 'Shawarma', price: 99, quantity: 1 }, { id: 'sankalpa-masala-papad', name: 'Masala Papad', price: 45, quantity: 1 }])) === 'al_amin,sankalpa');
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('all passed');
