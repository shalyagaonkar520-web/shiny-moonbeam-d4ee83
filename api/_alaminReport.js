// Hotel Al Amin daily account (lekka) for the Telegram bot's /alamin command.
//
// For one day (IST) it lists every Al Amin dish ordered, at the hotel's own
// price, and the total to pay the hotel:
//   TOTAL = sum of (hotel's own price x quantity)
// App prices, delivery, packaging and other app charges are never shown, so
// the message can be forwarded to the hotel as it is.

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;

// What the hotel charges Minto per dish ("Getting Price" on the hotel's own
// price list photo), keyed by the app's menu id (src/data/hotelAlAminMenu.ts).
// A dish that is on the app but not on the photo has no entry: the report
// lists it as "price not on list" and leaves it out of the total.
export const AL_AMIN_HOTEL_PRICE = {
  'alamin-br-1': 70, // Khuska (Full)
  'alamin-br-2': 120, // Egg Biryani
  'alamin-br-3': 130, // Veg Biryani
  'alamin-br-4': 100, // 1/2 Chicken Biryani
  'alamin-br-5': 150, // Full Chicken Biryani
  'alamin-br-6': 150, // 1/2 Mutton Biryani
  'alamin-br-7': 160, // Paneer Biryani
  'alamin-br-8': 250, // Mutton Biryani (the photo also lists "Mutton Biryani (Full) 350")
  'alamin-st-1': 180, // CH Crispy
  'alamin-st-2': 170, // CH 65 (Indian)
  'alamin-st-3': 150, // CH Kabab
  'alamin-st-4': 180, // CH Lollipop
  'alamin-st-5': 190, // CH Tikka (8 pcs)
  'alamin-st-6': 210, // Chicken 65 Chinese
  'alamin-st-7': 80, // 1/2 Chicken Kabab
  'alamin-st-9': 220, // CH Manchurian
  'alamin-st-10': 220, // CH Chilli
  'alamin-st-11': 220, // Paneer Manchurian
  'alamin-st-12': 220, // Paneer Chilli
  'alamin-st-13': 220, // Mushroom Manchurian
  'alamin-st-14': 220, // Mushroom Chilli
  'alamin-rn-3': 80, // Gobi Manchurian
  'alamin-rn-4': 100, // Veg Fried Rice
  'alamin-rn-5': 100, // Egg Fried Rice
  'alamin-rn-7': 120, // CH Fried Rice
  'alamin-rn-8': 120, // Gobi Chilli
  'alamin-rn-9': 130, // Veg Pulao
  'alamin-rn-10': 130, // Schezwan Egg Rice
  'alamin-rn-11': 170, // Mutton Fried Rice
  'alamin-rn-12': 200, // Schezwan Mutton Rice
  'alamin-vg-1': 170, // Palak Paneer
  'alamin-vg-2': 220, // Kaju Masala
  'alamin-rt-1': 40, // 4 Chapati (10 each)
  'alamin-rt-2': 30, // 2 Parota (15 each)
  'alamin-rt-3': 20, // Butter Roti
  'alamin-rt-4': 30, // 2 Tandoori Roti (15 each)
  'alamin-rt-5': 40, // 2 Butter Roti (20 each)
  'alamin-rt-6': 50, // Butter Naan
  'alamin-rt-7': 55, // Garlic Naan
  'alamin-sp-1': 100, // Veg Manchow Soup
  'alamin-ff-1': 40, // Masala Papad
  'alamin-ff-2': 70, // Shawarma
  'alamin-ff-3': 25, // Keema Pav
  // Combos (src/data/combos.ts): the dishes above added up. Combos 1-8 sell
  // for Rs 50 more than this; 9 and 10 have the owner's own price (Rs 329), so
  // 9 makes Rs 49 and 10 LOSES Rs 11.
  'alamin-cb-1': 230, // Full Chicken Biryani 150 + 1/2 Kabab 80
  'alamin-cb-2': 480, // 2 Full Chicken Biryani 300 + Lollipop 180
  'alamin-cb-3': 340, // CH Fried Rice 120 + CH Manchurian 220
  'alamin-cb-4': 180, // Veg Fried Rice 100 + Gobi Manchurian 80
  'alamin-cb-5': 210, // 3 Shawarma
  'alamin-cb-6': 250, // Palak Paneer 170 + 4 Chapati 40 + Masala Papad 40
  'alamin-cb-7': 160, // Egg Biryani 120 + Masala Papad 40
  'alamin-cb-8': 270, // Kaju Masala 220 + 2 Butter Roti 40 + small Sprite 10
  'alamin-cb-9': 280, // 2 x 1/2 Chicken Biryani 200 + 1/2 Kabab 80
  'alamin-cb-10': 340, // 2 Veg Biryani 260 + Gobi Manchurian 80
};

export const AL_AMIN_HOTEL_ID = 'al_amin';

/** 'YYYY-MM-DD' of the IST calendar day that contains `date`. */
export function istDateKey(date = new Date()) {
  return new Date(date.getTime() + IST_MS).toISOString().slice(0, 10);
}

/** [startIso, endIso) of an IST calendar day given as 'YYYY-MM-DD'. */
export function istDayRange(dateKey) {
  const startMs = Date.parse(`${dateKey}T00:00:00.000Z`) - IST_MS;
  return { start: new Date(startMs).toISOString(), end: new Date(startMs + DAY_MS).toISOString() };
}

export function isValidDateKey(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00.000Z`));
}

const NOT_COUNTED = /CANCEL|REJECT|AWAITING|FAIL|EXPIRED/i;
/** An order that is a real kitchen order (not cancelled and not an unpaid online order). */
export function countsAsOrder(o) {
  return !NOT_COUNTED.test(String(o.orderStatus || '')) && !NOT_COUNTED.test(String(o.status || ''));
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * The hotel's own price for an order line, or undefined. The home page sells
 * the same dishes under the id without "alamin-" (br-5 = alamin-br-5), and
 * orders keep whichever id the customer added.
 */
export function hotelPriceOf(id) {
  const key = String(id || '');
  return AL_AMIN_HOTEL_PRICE[key] ?? AL_AMIN_HOTEL_PRICE[`alamin-${key}`];
}

const slugOf = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/**
 * The hotel's price for an order line. Once the owner has saved Al Amin's
 * prices in the panel (hotelRates/al_amin) those are used, so the bot and the
 * panel's Hotel accounts page agree (src/lib/hotelAccount.ts there).
 */
export function lineRate(line, saved) {
  if (!saved) return hotelPriceOf(line.id);
  const typed = saved.dishes?.[slugOf(line.name || line.id)];
  if (typeof typed === 'number') return typed;
  const app = num(line.price), off = num(saved.value);
  if (saved.mode === 'rupees') return Math.max(0, app - off);
  if (saved.mode === 'percent') return Math.max(0, Math.round(app * (1 - off / 100)));
  return undefined;
}

/**
 * @param {any[]} orders order documents (any hotel)
 * @param {any} saved the panel's hotelRates/al_amin record, if there is one
 * @returns the day's Al Amin dishes at the hotel's price, and their total
 */
export function computeAlAmin(orders, saved = null) {
  const mine = orders.filter((o) => o && o.hotelId === AL_AMIN_HOTEL_ID && countsAsOrder(o));
  const priced = new Map(), unpriced = new Map();
  for (const o of mine) {
    for (const line of Array.isArray(o.items) ? o.items : []) {
      const qty = Math.max(1, num(line.quantity ?? line.finalQuantity) || 1);
      const name = String(line.name || line.id);
      const rate = lineRate(line, saved);
      const into = rate === undefined ? unpriced : priced;
      // Same dish from the home page and the hotel page is one line.
      const key = `${String(line.id || name).replace(/^alamin-/, '')}|${rate}`;
      const row = into.get(key) || { name, rate, qty: 0 };
      row.qty += qty;
      into.set(key, row);
    }
  }
  const dishes = [...priced.values()].map((d) => ({ ...d, amount: d.rate * d.qty })).sort((x, y) => y.amount - x.amount);
  return {
    orders: mine.length,
    dishes,
    total: dishes.reduce((sum, d) => sum + d.amount, 0),
    unpriced: [...unpriced.values()].map(({ name, qty }) => ({ name, qty })),
  };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rs = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today, Sun 13 Dec 2026" / "Yesterday, ..." / "Sat 12 Dec 2026". */
export function calendarLabel(dateKey, now = new Date()) {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  const base = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const today = istDateKey(now);
  if (dateKey === today) return `Today, ${base}`;
  if (dateKey === istDateKey(new Date(now.getTime() - DAY_MS))) return `Yesterday, ${base}`;
  return base;
}

export function formatReport(r, dateKey, now = new Date()) {
  const lines = [
    `📅 <b>${calendarLabel(dateKey, now)}</b>`,
    '🏨 <b>Hotel Al Amin</b>',
    `${r.orders} order${r.orders === 1 ? '' : 's'}`,
    '',
  ];
  if (r.orders === 0) {
    lines.push('No Al Amin orders on this day.');
  } else {
    for (const d of r.dishes) lines.push(`${esc(d.name)}: ${d.qty} × ${rs(d.rate)} = <b>${rs(d.amount)}</b>`);
    lines.push('━━━━━━━━━━━━', `<b>TOTAL: ${rs(r.total)}</b>`);
    if (r.unpriced.length) {
      lines.push('', '⚠️ <b>Price not on list, NOT added to the total:</b>');
      for (const u of r.unpriced) lines.push(`${esc(u.name)} × ${u.qty}`);
    }
  }
  return lines.join('\n').slice(0, 4000);
}

/** Inline keyboard: today plus the six days before it, newest first. */
export function dayKeyboard(now = new Date()) {
  const row = [];
  for (let i = 0; i < 7; i++) {
    const key = istDateKey(new Date(now.getTime() - i * DAY_MS));
    const d = new Date(`${key}T00:00:00.000Z`);
    row.push({
      text: i === 0 ? 'Today' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`,
      callback_data: `al:${key}`,
    });
  }
  return { inline_keyboard: [row.slice(0, 3), row.slice(3)] };
}

/**
 * Handles one Telegram update. `deps`:
 *   chatId       the only chat allowed to use the bot (TELEGRAM_CHAT_ID)
 *   loadOrders   async (startIso, endIso) => order documents created in that range
 *   loadRates    optional async () => the panel's saved hotel prices, or null
 *   call         async (method, payload) => void, a Telegram Bot API call
 *   report       optional async (dateKey) => message text, used instead of the two loaders
 *   now          optional Date
 */
export async function handleUpdate(update, deps) {
  const now = deps.now || new Date();
  const msg = update?.message || update?.edited_message;
  const cb = update?.callback_query;
  const chat = String(msg?.chat?.id ?? cb?.message?.chat?.id ?? '');
  if (!chat || chat !== String(deps.chatId || '')) return 'ignored';

  let dateKey = null;
  if (msg) {
    const cmd = String(msg.text || '').trim().split(/\s+/)[0].toLowerCase().replace(/@\w+$/, '');
    if (cmd !== '/alamin') return 'ignored';
    dateKey = istDateKey(now);
  } else if (cb) {
    const m = /^al:(\d{4}-\d{2}-\d{2})$/.exec(String(cb.data || ''));
    if (!m || !isValidDateKey(m[1])) {
      await deps.call('answerCallbackQuery', { callback_query_id: cb.id });
      return 'ignored';
    }
    dateKey = m[1];
  } else return 'ignored';

  const { start, end } = istDayRange(dateKey);
  const text = deps.report
    ? await deps.report(dateKey)
    : formatReport(computeAlAmin(await deps.loadOrders(start, end), deps.loadRates ? await deps.loadRates() : null), dateKey, now);
  const reply_markup = dayKeyboard(now);

  if (cb) {
    await deps.call('answerCallbackQuery', { callback_query_id: cb.id });
    await deps.call('editMessageText', {
      chat_id: chat, message_id: cb.message.message_id, text, parse_mode: 'HTML', reply_markup,
    });
  } else {
    await deps.call('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', reply_markup });
  }
  return 'answered';
}
