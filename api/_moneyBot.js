// The Telegram bot's conversation about money. Anything typed in the owner's
// chat is understood by _ai.js; the commands below work without it.
//
// Under every account there are buttons: cancel or change an order, change a
// dish's hotel price, add or take off money. They need no AI.
//
//   /today  /yesterday  /hotels  /alamin  /orders  /duplicates  /changes  /status  /help
//
// A correction is shown first, with its effect, and saved only when Save is
// pressed. Without a reason the bot asks for one. Saved corrections are
// accountFixes records, which the panel's Hotel accounts page also reads.

import { istDateKey, istDayRange, calendarLabel, isValidDateKey } from './_alaminReport.js';
import { computeMoney, applyFixes, isReal, orderTotal, qtyOf, foodAt, ratesFor, slugOf, HOTEL_NAMES, hotelDay, withPrice } from './_hotelAccounts.js';
import { systemPrompt } from './_ai.js';
import { isKannada, plainDigits } from './_voice.js';
import { kannada, kannadaButtons } from './_kannada.js';

const DAY_MS = 86400000;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rs = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
const shift = (day, by) => new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);
const time = (v) => new Date(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const code = (o) => String(o.orderGroupId || o.id).slice(-6).toUpperCase();
const dishes = (o) => (o.items || []).map((i) => `${qtyOf(i)} x ${i.name}`).join(', ');
const byTime = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
const numbered = (orders) => orders.filter((o) => !/awaiting/i.test(`${o.orderStatus} ${o.status} ${o.paymentStatus}`)).sort(byTime);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const HELP = [
  '<b>Ask me or tell me, in your own words.</b>',
  '',
  'Ask: <i>how much today?</i>, <i>sales from 1 to 4</i>, <i>how much to give Mumtaz yesterday?</i>',
  'Tell: <i>order 5 is duplicate</i>, <i>order 3 was taken from Mumtaz, give them 220, Al Amin was closed</i>, <i>Sankalpa took 500 advance</i>',
  '',
  '/today  /yesterday',
  '/hotels - one hotel\'s account, with buttons to edit it',
  '/orders - today\'s orders with their numbers',
  '/duplicates - find repeated orders',
  '/changes - corrections made, with undo',
  '/status - check the bot is set up',
].join('\n');

export function moneyText(m, label) {
  const s = m.sales;
  const lines = [`📅 <b>${esc(label)}</b>`];
  const notCounted = [m.cancelled && `${m.cancelled} cancelled`, m.removed && `${m.removed} removed`].filter(Boolean);
  lines.push(`${plural(m.orders, 'order')}${notCounted.length ? ` (not counting ${notCounted.join(', ')})` : ''}`);
  if (!m.orders && !m.hotels.length) return [...lines, '', 'No sales in this time.'].join('\n');
  lines.push('', `💰 <b>Gross sales: ${rs(s.total)}</b>`);
  lines.push(`Food ${rs(s.food)}, delivery ${rs(s.delivery)}${s.packaging ? `, packaging ${rs(s.packaging)}` : ''}${s.discount ? `, discounts -${rs(s.discount)}` : ''}`);
  lines.push(`Cash ${rs(s.cash)}, online ${rs(s.online)}`);
  lines.push('', '🏨 <b>To pay hotels</b>');
  for (const h of m.hotels) lines.push(`${esc(h.name)}: <b>${rs(h.pay)}</b> (${plural(h.orders, 'order')})`);
  lines.push(`Total to hotels: <b>${rs(m.toHotels)}</b>`);
  lines.push('', `✅ <b>Profit: ${rs(m.left)}</b>`, '<i>Before rider pay and payment charges.</i>');
  const missing = m.hotels.filter((h) => h.missing.length);
  if (missing.length) {
    lines.push('', '⚠️ <b>Profit looks higher than it is.</b> These dishes have no hotel price yet, so nothing is counted for them:');
    for (const h of missing) lines.push(`${esc(h.name)}: ${esc([...new Set(h.missing)].slice(0, 8).join(', '))}`);
    lines.push('Set them in the panel, Hotel accounts.');
  }
  if (m.duplicates.length) lines.push('', `🔁 ${plural(m.duplicates.length, 'order')} may be repeated and ${m.duplicates.length === 1 ? 'is' : 'are'} still counted. Send /duplicates to check.`);
  if (m.changes.length) {
    lines.push('', '✏️ <b>Changes</b>');
    for (const c of m.changes.slice(0, 12)) lines.push(`${esc(c.what)}. Reason: ${esc(c.reason)}`);
    if (m.changes.length > 12) lines.push(`and ${m.changes.length - 12} more: /changes`);
  }
  return lines.join('\n').slice(0, 4000);
}

/** One hotel's day at its own prices. Safe to forward to the hotel. */
export function hotelText(d, hotelId, day, now = new Date()) {
  const h = hotelDay(d, hotelId);
  const lines = [`📅 <b>${calendarLabel(day, now)}</b>`, `🏨 <b>${esc(HOTEL_NAMES[hotelId] || hotelId)}</b>`, plural(h.orders, 'order'), ''];
  if (!h.orders && !h.extras.length && !h.total) return [...lines, 'No orders on this day.'].join('\n');
  for (const x of h.dishes.filter((x) => x.rate !== null)) lines.push(`${esc(x.name)}: ${x.qty} × ${rs(x.rate)} = <b>${rs(x.rate * x.qty)}</b>`);
  for (const o of h.agreed) lines.push(`${esc(dishes(o))} (order ${code(o)}) = <b>${rs(o.hotelPay)}</b>`);
  for (const f of h.extras) lines.push(`${esc(f.reason)}: <b>${rs(f.amount)}</b>`);
  if (h.panelExtra) lines.push(`Adjusted in the panel: <b>${rs(h.panelExtra)}</b>`);
  lines.push('━━━━━━━━━━━━', `<b>TOTAL: ${rs(h.total)}</b>`);
  const missing = h.dishes.filter((x) => x.rate === null);
  if (missing.length) lines.push('', '⚠️ <b>No price yet, NOT in the total:</b>', ...missing.map((x) => `${esc(x.name)} × ${x.qty}`));
  return lines.join('\n').slice(0, 4000);
}

const btn = (text, data) => ({ text: text.slice(0, 60), callback_data: data });
export const dayButtons = (day) => [[btn('✏️ Edit or cancel an order', `mx:o:${day}`)], [btn('🏨 Hotel accounts', `mx:l:${day}`), btn('📝 Changes', `mx:c:${day}`)]];
const hotelButtons = (day, id, today) => [
  [btn('✏️ Edit or cancel an order', `mx:o:${day}:${id}`)],
  [btn('💰 Change a dish price', `mx:d:${day}:${id}`)],
  [btn('➕ Add money', `mx:x:${day}:${id}:1`), btn('➖ Take off', `mx:x:${day}:${id}:-1`)],
  [btn('◀ Day before', `mx:h:${shift(day, -1)}:${id}`), ...(day < today ? [btn('Next day ▶', `mx:h:${shift(day, 1)}:${id}`)] : []), btn('All hotels', `mx:l:${day}`)],
];

/** "220 al amin was closed" -> the amount and the reason. */
export function amountAndReason(text) {
  const m = /-?\d[\d,]*(\.\d+)?/.exec(text);
  const rest = (m ? text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length) : text).replace(/₹|\b(rs|rupees|inr)\b\.?/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s,.:;/-]+|[\s,:;-]+$/g, '').replace(/^(because|reason)\b[\s:]*/i, '');
  return { amount: m ? Math.round(Number(m[0].replace(/,/g, ''))) : null, reason: rest };
}

/**
 * Checks what the model asked for against the real orders and turns it into
 * records to save. Returns { fixes, problem, needReason }.
 */
export function resolveChanges(changes, ctx) {
  const fixes = [];
  let needReason = false;
  for (const c of (Array.isArray(changes) ? changes : []).slice(0, 20)) {
    const hotelName = c.hotel ? HOTEL_NAMES[c.hotel] : null;
    if (c.hotel && !hotelName) return { problem: 'I do not know that hotel.' };
    const amount = c.amount === null || c.amount === undefined || c.amount === '' ? null : Math.round(Number(c.amount));
    if (amount !== null && (!Number.isFinite(amount) || Math.abs(amount) > 200000)) return { problem: 'That amount does not look right.' };
    let reason = String(c.reason || '').trim().slice(0, 200);

    if (c.type === 'extra') {
      if (!hotelName) return { problem: 'Which hotel is that for?' };
      if (!amount) return { problem: `How much should I add or take off for ${hotelName}?` };
      if (!reason) needReason = true;
      fixes.push({ kind: 'extra', date: ctx.day, orderId: null, hotelId: c.hotel, hotelName, amount, reason, cause: 'other', what: `${hotelName}: ${amount > 0 ? 'add' : 'take off'} ${rs(Math.abs(amount))}` });
      continue;
    }

    const o = ctx.byRef.get(String(c.order ?? '').trim().toUpperCase().replace(/^#/, ''));
    if (!o) return { problem: 'Which order is that? Send /orders to see the numbers.' };
    const ref = `Order ${o.ref} (${code(o)})`;
    const from = { orderId: o.id, orderNo: code(o), fromHotelId: o.hotelId, fromHotelName: HOTEL_NAMES[o.hotelId] || o.hotelName || o.hotelId, date: istDateKey(new Date(o.createdAt)) };
    if (o.excluded) return { problem: `${ref} was already removed. Use /changes to bring it back first.` };
    if (!isReal(o)) return { problem: `${ref} is already cancelled, so it is not counted.` };

    if (c.type === 'exclude') {
      const cause = ['duplicate', 'cancelled'].includes(c.cause) ? c.cause : 'other';
      if (!reason && cause === 'duplicate') reason = 'Repeated order';
      if (!reason && cause === 'cancelled') reason = 'Order was cancelled';
      if (!reason) needReason = true;
      fixes.push({ ...from, kind: 'exclude', hotelId: o.hotelId, hotelName: from.fromHotelName, amount: null, reason, cause, what: `${ref} not counted, ${rs(orderTotal(o))} less sales` });
    } else if (c.type === 'move') {
      if (!hotelName) return { problem: `Which hotel was order ${o.ref} taken from?` };
      if (c.hotel === o.hotelId && amount === null) return { problem: `Order ${o.ref} is already with ${hotelName}.` };
      if (amount !== null && amount < 0) return { problem: 'The amount to pay cannot be below zero.' };
      const own = foodAt(ratesFor(ctx.rates, c.hotel), o.items);
      if (amount === null && own.missing.length) return { problem: `How much should I give ${hotelName} for order ${o.ref}? I do not have their price for ${own.missing[0]}.` };
      if (!reason) needReason = true;
      fixes.push({ ...from, kind: 'move', hotelId: c.hotel, hotelName, amount, reason, cause: 'other', what: `${ref} taken from ${hotelName} instead of ${from.fromHotelName}, pay ${rs(amount ?? own.amount)}` });
    } else if (c.type === 'pay' || c.type === 'rate') {
      let pay = amount;
      if (c.type === 'rate') {
        const rate = Number(c.rate);
        const line = (o.items || []).filter((i) => slugOf(i.name) === slugOf(c.dish));
        if (!line.length) return { problem: `Which dish in order ${o.ref}? It has ${dishes(o)}.` };
        if (!Number.isFinite(rate) || rate < 0 || c.rate === null) return { problem: `What is the new price for ${c.dish}?` };
        const rest = foodAt(ratesFor(ctx.rates, o.hotelId), (o.items || []).filter((i) => !line.includes(i)));
        if (rest.missing.length) return { problem: `I do not have the hotel price for ${rest.missing[0]}. What is the total to pay for order ${o.ref}?` };
        pay = Math.round(rest.amount + line.reduce((s, i) => s + rate * qtyOf(i), 0));
      }
      if (pay === null || pay < 0) return { problem: `How much should I pay for order ${o.ref}?` };
      if (!reason) needReason = true;
      fixes.push({ ...from, kind: 'pay', hotelId: o.hotelId, hotelName: from.fromHotelName, amount: pay, reason, cause: 'other', what: `${ref}: pay ${from.fromHotelName} ${rs(pay)}` });
    } else return { problem: 'I did not understand that change.' };
  }
  return { fixes, needReason };
}

/**
 * Handles one update for the owner's chat. `deps`: chatId, call(method, body),
 * db (see _moneyStore.js), ask(system, user), me() and optional now.
 * Returns false when the update is not for this part of the bot.
 */
export async function handleMoney(update, deps) {
  const now = deps.now || new Date();
  const msg = update?.message;
  const cb = update?.callback_query;
  const chat = String(msg?.chat?.id ?? cb?.message?.chat?.id ?? '');
  const text = plainDigits(msg?.text).replace(/(^|\s)@\w*bot\b/gi, ' ').trim();
  // Spoken messages are answered in Kannada, and so is anything written in it.
  let kn = !!deps.spoken || isKannada(text) || isKannada(cb?.message?.text);
  const say = (t, buttons) => deps.call('sendMessage', { chat_id: chat, text: kn ? kannada(t) : t, parse_mode: 'HTML', disable_web_page_preview: true, ...(buttons ? { reply_markup: { inline_keyboard: kn ? kannadaButtons(buttons) : buttons } } : {}) });
  const command = text.startsWith('/') ? text.split(/\s+/)[0].toLowerCase().replace(/@\w+$/, '') : '';

  // Works anywhere, so the owner can find the id of a private chat. Says nothing else.
  if (command === '/id') { await say(`This chat's id is <code>${esc(chat)}</code>`); return true; }
  if (!chat || chat !== String(deps.chatId || '')) return false;
  if (msg?.from?.is_bot) return false;

  const today = istDateKey(now);
  const load = async (day, dayTo = day) => {
    const [orders, fixes, rates, saved] = await Promise.all([
      deps.db.orders(istDayRange(day).start, istDayRange(dayTo).end), deps.db.fixes(day, dayTo), deps.db.rates(), deps.db.savedDays(day, dayTo),
    ]);
    return { orders, fixes, rates, saved };
  };
  const report = async (day, dayTo = day, fromTime = null, toTime = null) => {
    const d = await load(day, dayTo);
    let orders = d.orders, label = day === dayTo ? calendarLabel(day, now) : `${calendarLabel(day, now)} to ${calendarLabel(dayTo, now)}`;
    const part = day === dayTo && (fromTime || toTime);
    if (part) {
      const at = (t) => Date.parse(`${day}T${t}:00+05:30`);
      const a = fromTime ? at(fromTime) : -Infinity, b = toTime ? at(toTime) : Infinity;
      orders = orders.filter((o) => { const t = Date.parse(o.createdAt); return t >= a && t < b; });
      label += `, ${fromTime ? time(a) : 'start'} to ${toTime ? time(b) : 'now'}`;
    }
    const ids = new Set(orders.map((o) => o.id));
    const fixes = part ? d.fixes.filter((f) => ids.has(f.orderId)) : d.fixes;
    return say(moneyText(computeMoney({ ...d, orders, fixes, wholeDays: !part }), label), !part && day === dayTo ? dayButtons(day) : undefined);
  };
  const listOrders = async (day) => {
    const d = await load(day);
    const rows = numbered(applyFixes(d.orders, d.fixes));
    if (!rows.length) return say(`No orders on ${calendarLabel(day, now)}.`);
    const lines = rows.map((o, i) => {
      const off = o.excluded ? ` (removed: ${o.excluded.reason})` : isReal(o) ? '' : ' (cancelled)';
      return `<b>${i + 1}.</b> ${time(o.createdAt)}, ${esc(HOTEL_NAMES[o.hotelId] || o.hotelName)}, ${esc(dishes(o))}, ${rs(orderTotal(o))}${esc(off)}`;
    });
    for (let i = 0, head = `<b>Orders, ${calendarLabel(day, now)}</b>\n`; i < lines.length; i += 25, head = '') await say((head + lines.slice(i, i + 25).join('\n')).slice(0, 4000));
  };
  const listChanges = async (day) => {
    const fixes = (await deps.db.fixes(day, day)).filter((f) => !f.undone);
    if (!fixes.length) return say(`No changes on ${calendarLabel(day, now)}.`);
    await say([`<b>Changes, ${calendarLabel(day, now)}</b>`, ...fixes.slice(0, 20).map((f, i) => `<b>${i + 1}.</b> ${esc(f.what)}. Reason: ${esc(f.reason)}`)].join('\n'),
      fixes.slice(0, 20).map((f, i) => [{ text: `Undo ${i + 1}`, callback_data: `mx:u:${f.id}` }]));
  };
  /** Shows corrections and what they do to the day, and waits for Save. */
  const propose = async (fixes, day, d) => {
    const before = computeMoney(d);
    const stamp = now.toISOString();
    let rates = d.rates;
    for (const f of fixes) if (f.kind === 'price') rates = { ...rates, [f.hotelId]: withPrice(rates, f.hotelId, f.dish, f.amount) };
    const after = computeMoney({ ...d, rates, fixes: [...d.fixes, ...fixes.map((f, i) => ({ ...f, createdAt: new Date(now.getTime() + i).toISOString() }))] });
    const id = await deps.db.savePending({ fixes, by: String(msg?.from?.first_name || cb?.from?.first_name || ''), at: stamp });
    const shiftLine = (n, a, b) => (a === b ? null : `${n}: ${rs(a)} → <b>${rs(b)}</b>`);
    await say([
      '<b>Save this?</b>', '',
      ...fixes.map((f) => `• ${esc(f.what)}\n  Reason: ${esc(f.reason)}`),
      '', `<b>${calendarLabel(day, now)}</b>`,
      shiftLine('Gross sales', before.sales.total, after.sales.total), shiftLine('To hotels', before.toHotels, after.toHotels), shiftLine('Profit', before.left, after.left),
    ].filter((x) => x !== null).join('\n').slice(0, 4000), [[{ text: '✅ Save', callback_data: `mx:y:${id}` }, { text: 'Cancel', callback_data: `mx:n:${id}` }]]);
  };
  const duplicates = async (day) => {
    const d = await load(day);
    const all = numbered(applyFixes(d.orders, d.fixes));
    const ref = (o) => all.findIndex((x) => x.id === o.id) + 1;
    const found = computeMoney(d).duplicates;
    if (!found.length) return say(`No repeated orders found on ${calendarLabel(day, now)}.`);
    await propose(found.map(({ order: o, first }) => ({
      kind: 'exclude', date: day, orderId: o.id, orderNo: code(o), hotelId: o.hotelId, hotelName: HOTEL_NAMES[o.hotelId] || o.hotelName || o.hotelId, fromHotelId: o.hotelId, fromHotelName: HOTEL_NAMES[o.hotelId] || o.hotelName || o.hotelId,
      amount: null, cause: 'duplicate', reason: `Same customer and dishes as order ${ref(first)} at ${time(first.createdAt)}`,
      what: `Order ${ref(o)} (${code(o)}) not counted, ${rs(orderTotal(o))} less sales`,
    })), day, d);
  };

  /** The day's orders, numbered as everywhere else. */
  const rowsOf = (d) => numbered(applyFixes(d.orders, d.fixes)).map((o, i) => ({ ...o, ref: String(i + 1) }));
  const find = (rows, n, c) => (rows[n - 1] && code(rows[n - 1]) === c ? rows[n - 1] : rows.filter((o) => code(o) === c).length === 1 ? rows.find((o) => code(o) === c) : null);
  const showHotel = async (day, id) => say(hotelText(await load(day), id, day, now), hotelButtons(day, id, today));
  const showHotels = async (day) => {
    const m = computeMoney(await load(day));
    await say(`<b>Hotel accounts, ${calendarLabel(day, now)}</b>\nChoose a hotel.`, Object.entries(HOTEL_NAMES).map(([id, name]) => [btn(`${name}: ${rs(m.hotels.find((h) => h.id === id)?.pay || 0)}`, `mx:h:${day}:${id}`)]));
  };
  /** Waits for the next message to fill in an amount and a reason. */
  const askForm = async (form, question) => { await deps.db.keepQuestion({ form, kn, question, text: '', at: now.toISOString() }); await say(`${esc(question)}\n<i>Send "stop" to leave it.</i>`); };
  const finishForm = async (form) => {
    const d = await load(form.day);
    const got = form.got === undefined ? amountAndReason(text) : { amount: form.got, reason: text };
    if (form.type === 'exclude') got.reason = text;
    const amount = form.type === 'exclude' ? null : got.amount;
    if (amount === null && ['pay', 'extra', 'price'].includes(form.type)) return askForm(form, 'Send the amount as a number, and the reason. For example: 220 small plates');
    if (got.reason.length < 3) return askForm({ ...form, got: amount }, 'What is the reason? I save it with the change.');
    if (form.type === 'price') {
      if (amount < 0 || amount > 20000) return askForm(form, 'That price does not look right. Send it again with the reason.');
      const old = ratesFor(d.rates, form.hotel).dishes?.[slugOf(form.dish)];
      return propose([{ kind: 'price', date: form.day, orderId: null, hotelId: form.hotel, hotelName: HOTEL_NAMES[form.hotel], dish: form.dish, dishKey: slugOf(form.dish), amount, oldAmount: typeof old === 'number' ? old : null, reason: got.reason.slice(0, 200), cause: 'other', what: `${HOTEL_NAMES[form.hotel]} price of ${form.dish} is now ${rs(amount)}` }], form.day, d);
    }
    const o = form.code ? find(rowsOf(d), form.n, form.code) : null;
    const r = resolveChanges([{ type: form.type, order: o?.ref, hotel: form.hotel || null, amount: form.type === 'extra' ? form.sign * Math.abs(amount) : amount, cause: 'other', reason: got.reason }], { byRef: new Map(o ? [[o.ref, o]] : []), rates: d.rates, day: form.day });
    if (r.problem) return form.type === 'move' && amount === null ? askForm(form, r.problem) : say(esc(r.problem));
    return propose(r.fixes, form.day, d);
  };
  const press = async (op, day, rest) => {
    if (op === 'l') return showHotels(day);
    if (op === 'c') return listChanges(day);
    if (op === 'h') return HOTEL_NAMES[rest[0]] && showHotel(day, rest[0]);
    if (op === 'o') {
      const rows = rowsOf(await load(day)).filter((o) => isReal(o) && !o.excluded && (!rest[0] || o.hotelId === rest[0]));
      if (!rows.length) return say('No orders to edit on this day.');
      return say(`<b>Which order?</b>\n${calendarLabel(day, now)}${rows.length > 80 ? '\nShowing the last 80.' : ''}`, rows.slice(-80).map((o) => [btn(`${o.ref}. ${time(o.createdAt)} ${rs(orderTotal(o))} ${dishes(o)}`, `mx:e:${day}:${o.ref}:${code(o)}`)]));
    }
    if (op === 'd') {
      const list = hotelDay(await load(day), rest[0]).dishes;
      if (!list.length) return say('No dishes sold on this day. Other dish prices can be changed in the panel.');
      return say(`<b>Which dish?</b>\n${esc(HOTEL_NAMES[rest[0]])}`, list.slice(0, 80).map((x, i) => [btn(`${x.name}: ${x.rate === null ? 'no price' : rs(x.rate)}`, `mx:q:${day}:${rest[0]}:${i}`)]));
    }
    if (op === 'q') {
      const x = hotelDay(await load(day), rest[0]).dishes[Number(rest[1])];
      return x ? askForm({ type: 'price', day, hotel: rest[0], dish: x.name }, `What is ${HOTEL_NAMES[rest[0]]}'s price for one ${x.name}, and why? It is now ${x.rate === null ? 'not set' : rs(x.rate)}. The new price is used from now on.`) : say('That list is old. Please open it again.');
    }
    if (op === 'x') return askForm({ type: 'extra', day, hotel: rest[0], sign: Number(rest[1]) < 0 ? -1 : 1 }, `How much should I ${Number(rest[1]) < 0 ? 'take off' : 'add for'} ${HOTEL_NAMES[rest[0]]}, and why? For example: 500 advance paid`);

    const d = await load(day);
    const o = find(rowsOf(d), Number(rest[0]), rest[1]);
    if (!o) return say('I cannot find that order any more. Please open the list again.');
    const at = `${day}:${o.ref}:${code(o)}`;
    const hotel = HOTEL_NAMES[o.hotelId] || o.hotelName;
    if (op === 'e') {
      const own = typeof o.hotelPay === 'number' ? o.hotelPay : foodAt(ratesFor(d.rates, o.hotelId), o.items).amount;
      return say(`<b>Order ${o.ref}</b> (${code(o)}), ${time(o.createdAt)}\n${esc(hotel)}\n${esc(dishes(o))}\nCustomer paid ${rs(orderTotal(o))}, hotel gets ${rs(own)}\n\nWhat should I change?`, [
        [btn('❌ Cancelled', `mx:a:${at}:c`), btn('🔁 Repeated', `mx:a:${at}:r`)],
        [btn('💰 Change what the hotel gets', `mx:a:${at}:p`)],
        [btn('🏨 Taken from another hotel', `mx:a:${at}:m`)],
        [btn('🚫 Do not count, other reason', `mx:a:${at}:o`)],
      ]);
    }
    if (op === 'm') return HOTEL_NAMES[rest[2]] && askForm({ type: 'move', day, n: Number(o.ref), code: code(o), hotel: rest[2] }, `How much should I give ${HOTEL_NAMES[rest[2]]} for order ${o.ref}, and why? Send only the reason to use their own prices.`);
    if (op !== 'a') return null;
    const form = { day, n: Number(o.ref), code: code(o) };
    if (rest[2] === 'p') return askForm({ ...form, type: 'pay' }, `How much should ${hotel} get for order ${o.ref}, and why? For example: 220 small plates`);
    if (rest[2] === 'o') return askForm({ ...form, type: 'exclude' }, `Why should order ${o.ref} not be counted?`);
    if (rest[2] === 'm') return say(`<b>Which hotel made order ${o.ref}?</b>`, Object.entries(HOTEL_NAMES).filter(([id]) => id !== o.hotelId).map(([id, name]) => [btn(name, `mx:m:${at}:${id}`)]));
    const r = resolveChanges([{ type: 'exclude', order: o.ref, cause: rest[2] === 'r' ? 'duplicate' : 'cancelled' }], { byRef: new Map([[o.ref, o]]), rates: d.rates, day });
    return r.problem ? say(esc(r.problem)) : propose(r.fixes, day, d);
  };

  if (cb) {
    const go = /^mx:([lchodqxeam]):(\d{4}-\d{2}-\d{2})((?::[\w-]+)*)$/.exec(String(cb.data || ''));
    if (go) {
      await deps.call('answerCallbackQuery', { callback_query_id: cb.id });
      if (isValidDateKey(go[2])) await press(go[1], go[2], go[3].split(':').slice(1));
      return true;
    }
    const m = /^mx:([ynu]):([\w-]{1,50})$/.exec(String(cb.data || ''));
    if (!m) return false;
    const by = String(cb.from?.first_name || '').slice(0, 60);
    const result = m[1] === 'y' ? await deps.db.commitPending(m[2], by, now)
      : m[1] === 'n' ? await deps.db.dropPending(m[2])
      : await deps.db.undo(m[2], by, now);
    const note = { saved: '✅ Saved. It shows in the panel too.', dropped: 'Cancelled. Nothing was saved.', undone: '↩️ Undone.', gone: 'This was already handled.', changed: 'That price was changed again later. Please set it from the hotel account.', expired: 'This is too old. Please tell me again.' }[result] || 'Could not do that.';
    await deps.call('answerCallbackQuery', { callback_query_id: cb.id, text: kn ? kannada(note) : note });
    if (m[1] === 'u') await say(note);
    else await deps.call('editMessageText', { chat_id: chat, message_id: cb.message.message_id, text: `${esc(cb.message.text || '')}\n\n${kn ? kannada(note) : note}`.slice(0, 4000), parse_mode: 'HTML' });
    return true;
  }

  if (!text) return false;
  if (deps.spoken) await say(`🎤 <i>${esc(text)}</i>`);
  if (command) {
    const arg = text.split(/\s+/)[1];
    const day = isValidDateKey(arg || '') ? arg : today;
    if (command === '/today' || command === '/report') await report(day);
    else if (command === '/yesterday') await report(shift(today, -1));
    else if (command === '/hotels' || command === '/hotel') await showHotels(day);
    else if (command === '/alamin') await showHotel(day, 'al_amin');
    else if (command === '/orders') await listOrders(day);
    else if (command === '/duplicates') await duplicates(day);
    else if (command === '/changes') await listChanges(day);
    else if (command === '/help' || command === '/start') await say(HELP);
    else if (command === '/status') await say(await deps.status());
    else return false;
    return true;
  }

  // An answer to a button: an amount, a reason, or both.
  const open = await deps.db.takeQuestion(now);
  if (open?.kn) kn = true;
  if (open?.form) {
    if (/^(stop|cancel|no|leave it|beda|ಬೇಡ|ನಿಲ್ಲಿಸು|ನಿಲ್ಲಿಸಿ)[\s.!]*$/i.test(text)) await say('Left as it was. Nothing was changed.');
    else await finishForm(open.form);
    return true;
  }

  // A greeting is answered at once, and a few plain questions work without the AI.
  if (/^(hi+|hii+|hello+|hey+|hai|helo|yo|namaste|namaskara?|ನಮಸ್ಕಾರ|ನಮಸ್ತೆ|ಹಲೋ|ಹಾಯ್|salaam?|good (morning|afternoon|evening))( (bot|there|minto))?[\s!.?]*$/i.test(text)) {
    const name = String(msg.from?.first_name || '').slice(0, 40);
    await say(`Hi${name ? ` ${esc(name)}` : ''}! 👋 I look after Minto's accounts. Ask me how today is going, or tell me if an order was repeated, cancelled or taken from another hotel.`);
    return true;
  }
  if (/^(today|aaj|how much today|today'?s? (sales?|profit|gross|income|report))\??$/i.test(text)) { await report(today); return true; }

  await deps.call('sendChatAction', { chat_id: chat, action: 'typing' });
  const yesterday = shift(today, -1);
  const d2 = await load(yesterday, today);
  const lower = text.toLowerCase();
  const byRef = new Map();
  const list = [];
  for (const [day, mark] of [[today, ''], [yesterday, 'Y']]) {
    numbered(applyFixes(d2.orders.filter((o) => istDateKey(new Date(o.createdAt)) === day), d2.fixes)).forEach((o, i) => {
      const ref = `${mark}${i + 1}`;
      const row = { ...o, ref };
      byRef.set(ref, row);
      byRef.set(code(o), row);
      // The name is matched here, so it never has to be sent to the model.
      const first = String(o.userName || '').trim().toLowerCase().split(/\s+/)[0];
      const named = first.length > 2 && new RegExp(`(^|[^a-z])${first.replace(/[^a-z]/g, '')}([^a-z]|$)`).test(lower);
      const phone = String(o.userPhone || '').replace(/\D/g, '').slice(-10);
      list.push(`${ref} | ${mark ? 'yesterday' : 'today'} ${time(o.createdAt)} | ${HOTEL_NAMES[o.hotelId] || o.hotelName} | ${dishes(o)} | ${orderTotal(o)}${o.excluded ? ' | removed' : isReal(o) ? '' : ' | cancelled'}${named || (phone.length === 10 && text.replace(/\D/g, '').includes(phone)) ? ' | named in the message' : ''}`);
    });
  }

  const facts = [[today, 'Today so far'], [yesterday, 'Yesterday']].map(([day, label]) => {
    const on = (l) => l.filter((x) => x.date === day);
    const m = computeMoney({ orders: d2.orders.filter((o) => istDateKey(new Date(o.createdAt)) === day), fixes: on(d2.fixes), rates: d2.rates, saved: on(d2.saved) });
    return `${label}: ${m.orders} orders, gross sales ${rs(m.sales.total)}, delivery charges ${rs(m.sales.delivery)}, cash ${rs(m.sales.cash)}, online ${rs(m.sales.online)}, to hotels ${rs(m.toHotels)}, profit ${rs(m.left)} before rider pay, ${m.cancelled} cancelled, ${m.removed} removed, ${m.duplicates.length} possibly repeated. ${m.hotels.map((h) => `${h.name}: ${h.orders} orders, pay ${rs(h.pay)}${h.missing.length ? ' (some prices missing)' : ''}`).join('; ')}`;
  }).join('\n');
  const history = await deps.db.history(now);
  const remember = (did) => deps.db.remember([...history, { at: now.toISOString(), owner: text.slice(0, 400), bot: String(did).slice(0, 400) }]);
  let want;
  try {
    want = await deps.ask(
      systemPrompt({ today, clock: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }), hotels: Object.entries(HOTEL_NAMES).map(([id, n]) => `${id}: ${n}`).join('\n') }) + (kn ? '\n\nThe owner spoke or wrote Kannada. Write "reply" and "question" in simple spoken Kannada, in Kannada script, with figures in 0-9. A voice message may be slightly misheard: ask if an order, hotel or amount is unclear. Keep "reason" in English.' : ''),
      `Orders (reference | time | hotel | dishes | customer paid):\n${list.slice(-120).join('\n') || 'none'}\n\nFigures:\n${facts}\n\n${history.length ? `Earlier messages:\n${history.map((h) => `Owner: ${h.owner}\nYou: ${h.bot}`).join('\n')}\n\n` : ''}${open ? `Earlier the owner said: ${open.text}\nYou asked: ${open.question}\nThe owner now answers: ` : 'Message: '}${text.slice(0, 1000)}`
    );
  } catch (err) {
    const why = { NO_KEY: 'The NVIDIA key is not set in Vercel yet', BAD_KEY: 'NVIDIA did not accept the key' }[err.code] || 'The AI did not answer';
    await say(`${why}, so I could not read that. Nothing was changed. These still work: /today /orders /duplicates /changes`);
    return true;
  }

  if (want.lang === 'kn') kn = true;
  const day = isValidDateKey(String(want.day || '')) && want.day <= today ? want.day : today;
  const hhmm = (t) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || '')) ? t : null);
  if (want.intent === 'none' && !open) return true;
  const reply = String(want.reply || '').trim().slice(0, 1500);
  // Any amount it mentions must be one it was given.
  const given = `${facts} ${list.join(' ')} ${text}`.replace(/,/g, '');
  const invented = (plainDigits(reply).replace(/,/g, '').match(/\d{2,}/g) || []).some((n) => !new RegExp(`(^|\\D)${n}(\\D|$)`).test(given));
  await remember(want.intent === 'chat' && !invented ? reply : want.question || `(showed: ${want.intent} ${day})`);
  if (['chat', 'none'].includes(want.intent)) {
    if (reply && !invented) await say(esc(reply));
    else if (invented) await report(day);
    else await say('Sorry, I did not get that. Ask me about sales, or tell me what to correct.');
    return true;
  }
  if (want.intent === 'report') {
    const to = isValidDateKey(String(want.dayTo || '')) && want.dayTo >= day && want.dayTo <= today ? want.dayTo : day;
    if (Date.parse(to) - Date.parse(day) > 31 * DAY_MS) await say('Please ask for a month or less at a time.');
    else await report(day, to, hhmm(want.fromTime), hhmm(want.toTime));
  } else if (want.intent === 'orders') await listOrders(day);
  else if (want.intent === 'duplicates') await duplicates(day);
  else if (want.intent === 'changes') await listChanges(day);
  else if (want.intent === 'change') {
    const said = open ? `${open.text}. ${text}` : text;
    const askBack = async (q) => { await deps.db.keepQuestion({ kn, text: said.slice(0, 1500), question: q, at: now.toISOString() }); await say(esc(q)); };
    const r = want.changes?.length ? resolveChanges(want.changes, { byRef, rates: d2.rates, day }) : { problem: String(want.question || 'Which order is that? Send /orders to see the numbers.').slice(0, 300) };
    if (r.problem) await askBack(r.problem);
    else if (r.needReason) await askBack('What is the reason? I save it with the change.');
    else {
      const days = [...new Set(r.fixes.map((f) => f.date))];
      const d = days.length === 1 ? await load(days[0]) : d2;
      await propose(r.fixes, days[0], d);
    }
  } else await say(HELP);
  return true;
}

/** The nightly message. */
export async function dailyText(db, now = new Date()) {
  const day = istDateKey(now);
  const [orders, fixes, rates, saved] = await Promise.all([db.orders(istDayRange(day).start, istDayRange(day).end), db.fixes(day, day), db.rates(), db.savedDays(day, day)]);
  return `🌙 <b>Today's account</b>\n\n${moneyText(computeMoney({ orders, fixes, rates, saved }), calendarLabel(day, now))}`.slice(0, 4000);
}
