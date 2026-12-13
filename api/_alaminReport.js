// Hotel Al Amin money report for the Telegram bot's /alamin command.
//
// For one day (IST) it adds up, over the Al Amin orders:
//   price difference = (app price - hotel's own price) x quantity
//   delivery charges, extra charges (packaging) and taxes, each on its own line
//   TOTAL = price difference + delivery + extra charges + taxes
// The price difference deliberately leaves delivery, extra charges and taxes
// out; they are only added in the TOTAL line.
//
// The app charges no platform fee and no tax (see Checkout.tsx), so "taxes"
// is always 0 today. It is read from the order (`taxAmount`, if one is ever
// stored) so the line starts working the day a tax is introduced.

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_MS = 5.5 * 60 * 60 * 1000;

// What the hotel charges Minto per dish ("Getting Price" on the hotel's own
// price list photo), keyed by the app's menu id (src/data/hotelAlAminMenu.ts).
// A dish that is on the app but not on the photo has no entry: it is counted
// in the report as "no hotel price" and left out of the difference.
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
 * @param {any[]} orders order documents (any hotel)
 * @returns the day's Al Amin figures
 */
export function computeAlAmin(orders) {
  const mine = orders.filter((o) => o && o.hotelId === AL_AMIN_HOTEL_ID && countsAsOrder(o));
  let priceDifference = 0, delivery = 0, extra = 0, taxes = 0;
  const unpriced = new Map();
  const perOrder = mine.map((o) => {
    let diff = 0;
    for (const line of Array.isArray(o.items) ? o.items : []) {
      const qty = Math.max(1, num(line.quantity ?? line.finalQuantity) || 1);
      const hotelPrice = AL_AMIN_HOTEL_PRICE[line.id];
      if (hotelPrice === undefined) {
        unpriced.set(line.name || line.id, (unpriced.get(line.name || line.id) || 0) + qty);
        continue;
      }
      diff += (num(line.price) - hotelPrice) * qty;
    }
    const d = num(o.deliveryCharge), e = num(o.packagingFee), t = num(o.taxAmount);
    priceDifference += diff; delivery += d; extra += e; taxes += t;
    return { id: o.orderGroupId || o.id, diff, delivery: d, extra: e, taxes: t, total: diff + d + e + t };
  });
  return {
    orders: mine.length,
    priceDifference, delivery, extra, taxes,
    total: priceDifference + delivery + extra + taxes,
    perOrder,
    unpriced: [...unpriced].map(([name, qty]) => ({ name, qty })),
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
    lines.push(
      `Hotel price difference: <b>${rs(r.priceDifference)}</b>`,
      '<i>(app price − hotel price)</i>',
      `Delivery charges: <b>${rs(r.delivery)}</b>`,
      `Extra charges: <b>${rs(r.extra)}</b>`,
      `Taxes: <b>${rs(r.taxes)}</b>`,
      '━━━━━━━━━━━━',
      `<b>TOTAL: ${rs(r.total)}</b>`,
      '<i>= difference + delivery + extra + taxes</i>',
    );
    const shown = r.perOrder.slice(0, 8);
    if (shown.length) {
      lines.push('', '<b>Orders</b>');
      for (const o of shown) {
        lines.push(`• #${esc(String(o.id).slice(-6))}: diff ${rs(o.diff)} + del ${rs(o.delivery)} + extra ${rs(o.extra)} + tax ${rs(o.taxes)} = <b>${rs(o.total)}</b>`);
      }
      if (r.perOrder.length > shown.length) lines.push(`…and ${r.perOrder.length - shown.length} more`);
    }
    if (r.unpriced.length) {
      lines.push('', '⚠️ <b>No hotel price on file</b> (left out of the difference):');
      lines.push(r.unpriced.slice(0, 10).map((u) => `${esc(u.name)} ×${u.qty}`).join(', '));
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
 *   call         async (method, payload) => void, a Telegram Bot API call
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
  const report = computeAlAmin(await deps.loadOrders(start, end));
  const text = formatReport(report, dateKey, now);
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
