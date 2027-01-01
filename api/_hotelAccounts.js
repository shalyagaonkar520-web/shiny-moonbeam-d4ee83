// The day's money, worked out from the orders: sales, what each hotel is owed
// at its own prices, and what is left. Used by the Telegram bot. The panel's
// Hotel accounts page does the same sum (src/lib/hotelAccount.ts there), from
// the same hotelRates, hotelDays and accountFixes records: change both together.
//
// An order is never edited. Corrections are separate records (accountFixes),
// each with a reason, so every one can be seen and undone:
//   exclude  the order does not count (duplicate, cancelled by phone, ...)
//   move     another hotel made it; amount = what to pay that hotel, if agreed
//   pay      pay the hotel this amount for the order instead of its prices
//   extra    add to or take off a hotel's day (amount may be negative)
//   price    a dish's hotel price was changed (the price itself is in hotelRates)

import { countsAsOrder, istDateKey } from './_alaminReport.js';

export const HOTEL_NAMES = {
  al_amin: 'Hotel Al Amin',
  mumtaz: 'Hotel Mumtaz',
  coastal_crown: 'Coastal Crown',
  malabar: 'Hotel Malabar',
  sankalpa: 'Hotel Sankalpa',
  'chetana-masalapuri-center': 'Chetana Masalapuri Center',
  alameen_veg_cafe: 'Alameen Veg Cafe',
  moidin_vadapav: 'Moidin Vadapav',
  'dev-bakery': 'Dev Bakery',
  'moms-magic': "Mom's Magic Kitchen",
};

/** Used until the owner saves a hotel's prices in the panel. */
export const DEFAULT_RATES = {
  sankalpa: { mode: 'rupees', value: 15, dishes: {} },
  alameen_veg_cafe: { mode: 'rupees', value: 29, dishes: {} },
  'chetana-masalapuri-center': { mode: 'rupees', value: 10, dishes: {} },
  moidin_vadapav: { mode: 'rupees', value: 5, dishes: {} },
  'moms-magic': { mode: 'rupees', value: 10, dishes: {} },
  al_amin: {
    mode: 'unset',
    value: 0,
    dishes: {
      "combo-2-chicken-biryani-half-chicken-kabab-6-pcs": 280,
      "combo-2-veg-biryani-gobi-manchurian": 340,
      "combo-chicken-biryani-full-chicken-kabab-6-pcs": 230,
      "combo-2-chicken-biryani-full-chicken-lollipop": 480,
      "combo-chicken-fried-rice-chicken-manchurian": 340,
      "combo-veg-fried-rice-gobi-manchurian": 180,
      "combo-3-shawarma": 210,
      "combo-palak-paneer-4-chapati-masala-papad": 250,
      "combo-egg-biryani-masala-papad": 160,
      "combo-kaju-masala-2-butter-roti-small-sprite": 270,
      "masala-papad": 40,
      "shawarma": 70,
      "kheema-pav": 25,
      "kushka": 70,
      "egg-biryani": 120,
      "veg-biryani": 130,
      "chicken-biryani-half": 100,
      "chicken-biryani-full": 150,
      "mutton-biryani-half": 150,
      "paneer-biryani": 160,
      "mutton-biryani-full": 250,
      "chicken-crispy": 180,
      "chicken-65": 170,
      "chicken-kabab-12-pcs": 150,
      "chicken-lollipop": 180,
      "chicken-tikka": 190,
      "chicken-65-chinese": 210,
      "chicken-kabab-half-6-pcs": 80,
      "chicken-manchurian": 220,
      "chicken-chilli": 220,
      "paneer-manchurian": 220,
      "paneer-chilli": 220,
      "mushroom-manchurian": 220,
      "mushroom-chilli": 220,
      "gobi-manchurian": 80,
      "veg-fried-rice": 100,
      "egg-fried-rice": 100,
      "chicken-fried-rice": 120,
      "gobi-chilli": 120,
      "veg-pulav": 130,
      "schezwan-egg-rice": 130,
      "mutton-fried-rice": 170,
      "schezwan-mutton-rice": 200,
      "palak-paneer": 170,
      "kaju-masala": 220,
      "4-chapati": 40,
      "2-parota": 30,
      "butter-roti": 20,
      "2-tandoori-roti": 30,
      "2-butter-roti": 40,
      "butter-naan": 50,
      "garlic-naan": 55,
      "veg-manchow-soup": 100,
    },
  },
};
const NO_RATES = { mode: 'unset', value: 0, dishes: {} };

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const ms = (v) => (typeof v === 'string' ? Date.parse(v) : typeof v?.toMillis === 'function' ? v.toMillis() : num(v)) || 0;
export const slugOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export function priceAt(rates, name, appPrice) {
  const typed = rates.dishes?.[slugOf(name)];
  if (typeof typed === 'number') return typed;
  if (rates.mode === 'rupees') return Math.max(0, appPrice - num(rates.value));
  if (rates.mode === 'percent') return Math.max(0, Math.round(appPrice * (1 - num(rates.value) / 100)));
  return null;
}

export const ratesFor = (saved, hotelId) => saved?.[hotelId] || DEFAULT_RATES[hotelId] || NO_RATES;
export const orderTotal = (o) => num(o.totalAmount ?? o.grandTotal ?? o.payableAmount ?? o.total);
export const qtyOf = (i) => Math.max(1, num(i.quantity ?? i.finalQuantity) || 1);
export const isReal = (o) => countsAsOrder(o) && !/awaiting/i.test(String(o.paymentStatus || ''));

/** What a hotel's prices come to for some dishes; missing = dishes with no price. */
export function foodAt(rates, items) {
  let amount = 0;
  const missing = [];
  for (const i of items || []) {
    const p = priceAt(rates, i.name, num(i.price));
    if (p === null) missing.push(String(i.name));
    else amount += p * qtyOf(i);
  }
  return { amount, missing };
}

/** Orders with their corrections applied. `fixes` oldest first; undone ones are skipped. */
export function applyFixes(orders, fixes) {
  const byOrder = new Map();
  for (const f of fixes.filter((x) => !x.undone && x.orderId).sort((a, b) => ms(a.createdAt) - ms(b.createdAt))) {
    const e = byOrder.get(f.orderId) || {};
    if (f.kind === 'exclude') e.excluded = f;
    if (f.kind === 'move') Object.assign(e, { hotelId: f.hotelId, hotelName: f.hotelName, pay: typeof f.amount === 'number' ? f.amount : undefined });
    if (f.kind === 'pay') e.pay = f.amount;
    byOrder.set(f.orderId, e);
  }
  return orders.map((o) => {
    const e = byOrder.get(o.id);
    return e ? { ...o, hotelId: e.hotelId || o.hotelId, hotelName: e.hotelName || o.hotelName, hotelPay: e.pay, excluded: e.excluded || null } : o;
  });
}

/** Saved prices with one dish changed; `price` null goes back to the hotel-wide rule. */
export function withPrice(saved, hotelId, dish, price) {
  const r = ratesFor(saved, hotelId);
  const dishes = { ...r.dishes };
  if (price === null || price === undefined) delete dishes[slugOf(dish)];
  else dishes[slugOf(dish)] = price;
  return { mode: r.mode || 'unset', value: num(r.value), dishes };
}

/** One hotel's day line by line, at its own prices, with corrections applied. */
export function hotelDay({ orders, fixes = [], rates = {}, saved = [] }, hotelId) {
  const mine = applyFixes(orders, fixes).filter((o) => isReal(o) && !o.excluded && o.hotelId === hotelId);
  const rows = new Map();
  for (const o of mine.filter((x) => typeof x.hotelPay !== 'number')) {
    for (const i of o.items || []) {
      const rate = priceAt(ratesFor(rates, hotelId), i.name, num(i.price));
      const k = `${slugOf(i.name)}|${rate}`;
      const row = rows.get(k) || { name: String(i.name), rate, qty: 0 };
      row.qty += qtyOf(i);
      rows.set(k, row);
    }
  }
  const dishes = [...rows.values()].sort((a, b) => (b.rate || 0) * b.qty - (a.rate || 0) * a.qty || a.name.localeCompare(b.name));
  const agreed = mine.filter((o) => typeof o.hotelPay === 'number');
  const extras = fixes.filter((f) => !f.undone && f.kind === 'extra' && f.hotelId === hotelId);
  const worked = dishes.reduce((s, d) => s + (d.rate || 0) * d.qty, 0) + agreed.reduce((s, o) => s + o.hotelPay, 0) + extras.reduce((s, f) => s + num(f.amount), 0);
  const total = computeMoney({ orders, fixes, rates, saved }).hotels.find((h) => h.id === hotelId)?.pay || 0;
  return { orders: mine.length, dishes, agreed, extras, total, panelExtra: total - worked };
}

/** Later orders that look the same as an earlier one: same phone, hotel and dishes within an hour. */
export function findDuplicates(orders) {
  const seen = new Map();
  const out = [];
  for (const o of orders.filter((x) => isReal(x) && !x.excluded).sort((a, b) => ms(a.createdAt) - ms(b.createdAt))) {
    const phone = String(o.userPhone || '').replace(/\D/g, '').slice(-10);
    if (phone.length < 10) continue;
    const key = [phone, o.hotelId, (o.items || []).map((i) => `${slugOf(i.name)}x${qtyOf(i)}`).sort().join(',')].join('|');
    const first = seen.get(key);
    if (first && ms(o.createdAt) - ms(first.createdAt) <= 60 * 60 * 1000) out.push({ order: o, first });
    else seen.set(key, o);
  }
  return out;
}

/**
 * @param input.orders   every order in the period, as stored
 * @param input.fixes    accountFixes of those days
 * @param input.rates    { hotelId: hotelRates record }
 * @param input.saved    hotelDays records of those days
 * @param input.wholeDays false for part of a day: day-level extras are left out
 */
export function computeMoney({ orders, fixes = [], rates = {}, saved = [], wholeDays = true }) {
  const all = applyFixes(orders, fixes);
  const placed = all.filter((o) => !/awaiting/i.test(`${o.orderStatus} ${o.status} ${o.paymentStatus}`));
  const counted = all.filter((o) => isReal(o) && !o.excluded);
  const live = fixes.filter((f) => !f.undone);

  const sales = { total: 0, food: 0, delivery: 0, packaging: 0, discount: 0, cash: 0, online: 0 };
  const days = new Map(); // `${date}|${hotelId}` -> one hotel's day
  const dayOf = (date, id, name) => {
    const k = `${date}|${id}`;
    if (!days.has(k)) days.set(k, { date, hotelId: id, name: HOTEL_NAMES[id] || name || id, orders: 0, food: 0, extra: 0, missing: [] });
    return days.get(k);
  };

  for (const o of counted) {
    const total = orderTotal(o);
    sales.total += total;
    sales.food += (o.items || []).reduce((s, i) => s + num(i.price) * qtyOf(i), 0);
    sales.delivery += num(o.deliveryCharge);
    sales.packaging += num(o.packagingFee);
    sales.discount += num(o.couponDiscount);
    if (/cod|cash/i.test(String(o.paymentMethod || 'cod'))) sales.cash += total;
    else sales.online += total;

    const d = dayOf(istDateKey(new Date(ms(o.createdAt))), o.hotelId || 'unknown', o.hotelName);
    d.orders += 1;
    if (typeof o.hotelPay === 'number') d.food += o.hotelPay;
    else {
      const f = foodAt(ratesFor(rates, o.hotelId), o.items);
      d.food += f.amount;
      d.missing.push(...f.missing);
    }
  }

  if (wholeDays) {
    for (const f of live) if (f.kind === 'extra') dayOf(f.date, f.hotelId, f.hotelName).extra += num(f.amount);
    for (const s of saved) {
      if (!days.has(`${s.date}|${s.hotelId}`) && !num(s.total)) continue;
      const d = dayOf(s.date, s.hotelId, s.hotelName);
      const lastFix = Math.max(0, ...fixes.filter((f) => f.date === s.date && [f.hotelId, f.fromHotelId].includes(s.hotelId)).map((f) => Math.max(ms(f.createdAt), ms(f.undoneAt))));
      // A day saved in the panel stands, unless a correction was made or undone after it.
      if (s.orders === d.orders && ms(s.savedAt) >= lastFix) d.fixed = num(s.total);
      else d.extra += num(s.extra);
    }
  }

  const hotels = new Map();
  for (const d of days.values()) {
    const h = hotels.get(d.hotelId) || { id: d.hotelId, name: d.name, orders: 0, pay: 0, missing: [] };
    h.orders += d.orders;
    h.pay += d.fixed ?? d.food + d.extra;
    if (d.fixed === undefined) h.missing.push(...d.missing);
    hotels.set(d.hotelId, h);
  }
  const list = [...hotels.values()].filter((h) => h.orders || h.pay).sort((a, b) => b.pay - a.pay);
  const toHotels = list.reduce((s, h) => s + h.pay, 0);
  return {
    orders: counted.length,
    cancelled: placed.filter((o) => !isReal(o)).length,
    removed: placed.filter((o) => isReal(o) && o.excluded).length,
    sales,
    hotels: list,
    toHotels,
    left: sales.total - toHotels,
    duplicates: findDuplicates(all),
    changes: live,
  };
}
