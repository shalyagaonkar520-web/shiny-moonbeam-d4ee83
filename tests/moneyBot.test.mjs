// The Telegram money bot: sums, corrections, reasons and who may use it.
// The AI and the database are stand-ins; no network.
import assert from 'node:assert/strict';
import { computeMoney } from '../api/_hotelAccounts.js';
import { handleMoney } from '../api/_moneyBot.js';
import { jsonIn, askModel, cleanKey } from '../api/_ai.js';
import { sendDaily } from '../api/_admin/daily-report.js';

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('ok -', name); };
const at = (t, day = '2027-01-01') => new Date(`${day}T${t}:00+05:30`).toISOString();
const order = (id, t, hotelId, items, o = {}) => {
  const food = items.reduce((s, i) => s + i.price * i.quantity, 0);
  return { id, createdAt: at(t), hotelId, hotelName: hotelId, items, deliveryCharge: 20, packagingFee: 0, couponDiscount: 0, grandTotal: food + 20, paymentMethod: 'COD', orderStatus: 'DELIVERED', userName: 'Ravi Kumar', userPhone: '9876500001', ...o };
};
const idli = [{ id: 's1', name: 'Idli', price: 65, quantity: 2 }]; // hotel: 50 x 2
const kabab = [{ id: 'alamin-st-3', name: 'Zz Dish', price: 200, quantity: 1 }];
const NOW = new Date('2027-01-01T20:00:00+05:30');
const ORDERS = () => [
  order('A', '13:00', 'sankalpa', idli),
  order('B', '13:10', 'sankalpa', idli), // repeat of A
  order('C', '15:00', 'sankalpa', idli, { userPhone: '9876500002', userName: 'Asha', orderStatus: 'CANCELLED' }),
  order('D', '18:00', 'al_amin', kabab, { userPhone: '9876500003', userName: 'Imran', paymentMethod: 'UPI' }),
];

function world({ answers = [], orders = ORDERS(), rates = {}, saved = [] } = {}) {
  const w = { sent: [], calls: [], prompts: [], fixes: [], pending: {}, question: null, turns: [], seen: new Set() };
  const db = {
    orders: async (a, b) => orders.filter((o) => o.createdAt >= a && o.createdAt < b),
    fixes: async (a, b) => w.fixes.filter((f) => f.date >= a && f.date <= b),
    rates: async () => rates,
    savedDays: async () => saved,
    savePending: async (p) => { const id = `p${Object.keys(w.pending).length}`; w.pending[id] = { ...p, open: true }; return id; },
    commitPending: async (id, by, now) => { const p = w.pending[id]; if (!p?.open) return 'gone'; p.open = false; p.fixes.forEach((f, i) => w.fixes.push({ ...f, id: `${id}-${i}`, by, createdAt: now.toISOString(), source: 'telegram', undone: false })); return 'saved'; },
    dropPending: async (id) => { const p = w.pending[id]; if (!p?.open) return 'gone'; p.open = false; return 'dropped'; },
    undo: async (id) => { const f = w.fixes.find((x) => x.id === id); if (!f || f.undone) return 'gone'; f.undone = true; return 'undone'; },
    keepQuestion: async (q) => { w.question = q; },
    takeQuestion: async () => { const q = w.question; w.question = null; return q; },
    history: async () => w.turns, remember: async (t) => { w.turns = t; },
    once: async (c, id) => { const k = `${c}/${id}`; if (w.seen.has(k)) return false; w.seen.add(k); return true; },
    forget: async (c, id) => { w.seen.delete(`${c}/${id}`); },
  };
  const deps = {
    chatId: '55', now: NOW, db, status: async () => 'status',
    call: async (m, b) => { w.calls.push([m, b]); if (m === 'sendMessage') w.sent.push(b); return true; },
    ask: async (s, u) => { w.prompts.push(s + u); const a = answers.shift(); if (a instanceof Error) throw a; return a; },
  };
  w.db = db;
  w.say = (text, chat = 55, more = {}) => handleMoney({ message: { chat: { id: chat }, from: { first_name: 'Owner' }, text } }, { ...deps, ...more });
  w.speak = (text) => w.say(text, 55, { spoken: true });
  w.tap = (data, chat = 55) => handleMoney({ callback_query: { id: 'q', data, from: { first_name: 'Owner' }, message: { message_id: 1, chat: { id: chat }, text: 'x' } } }, deps);
  w.last = () => w.sent.at(-1).text;
  w.button = (i = 0) => w.sent.at(-1).reply_markup.inline_keyboard[0][i].callback_data;
  return w;
}
const change = (...changes) => ({ intent: 'change', day: '2027-01-01', changes });

await test('cancelled orders are left out; hotel pay uses hotel prices; cash and online split', () => {
  const m = computeMoney({ orders: ORDERS(), rates: { al_amin: { mode: 'rupees', value: 50, dishes: {} } } });
  assert.equal(m.orders, 3); assert.equal(m.cancelled, 1);
  assert.equal(m.sales.total, 150 + 150 + 220); assert.equal(m.sales.online, 220);
  assert.equal(m.toHotels, 100 + 100 + 150); assert.equal(m.left, 520 - 350);
  assert.equal(m.duplicates.length, 1); assert.equal(m.duplicates[0].order.id, 'B');
});

await test('a repeat after more than an hour, or with other dishes, is not a duplicate', () => {
  const a = order('A', '13:00', 'sankalpa', idli);
  assert.equal(computeMoney({ orders: [a, order('B', '14:30', 'sankalpa', idli)] }).duplicates.length, 0);
  assert.equal(computeMoney({ orders: [a, order('B', '13:05', 'sankalpa', [{ ...idli[0], quantity: 3 }])] }).duplicates.length, 0);
});

await test('unpaid online orders are not sales', () => {
  assert.equal(computeMoney({ orders: [order('A', '13:00', 'sankalpa', idli, { orderStatus: 'PLACED', paymentStatus: 'AWAITING_PAYMENT' })] }).sales.total, 0);
});

await test('a day saved in the panel stands until a later correction', () => {
  const day = { date: '2027-01-01', hotelId: 'sankalpa', hotelName: 'S', orders: 1, total: 90, extra: -5, savedAt: at('19:00') };
  const orders = [order('A', '13:00', 'sankalpa', idli)];
  assert.equal(computeMoney({ orders, saved: [day] }).toHotels, 90);
  const fix = { kind: 'extra', date: '2027-01-01', hotelId: 'sankalpa', amount: -20, createdAt: at('19:30') };
  assert.equal(computeMoney({ orders, saved: [day], fixes: [fix] }).toHotels, 100 - 5 - 20);
  assert.equal(computeMoney({ orders, saved: [day], fixes: [{ ...fix, createdAt: at('18:00'), undone: true, undoneAt: at('19:30') }] }).toHotels, 95, 'undone after saving');
});

await test('/today and plain "today" work without the AI', async () => {
  const w = world();
  await w.say('/today'); assert.match(w.last(), /Gross sales: ₹520/); assert.match(w.last(), /no hotel price/);
  await w.say('today'); assert.match(w.last(), /Gross sales/); assert.equal(w.prompts.length, 0);
});

await test('a time range counts only those orders', async () => {
  const w = world({ answers: [{ intent: 'report', day: '2027-01-01', fromTime: '13:00', toTime: '16:00' }] });
  await w.say('how much from 1 to 4');
  assert.match(w.last(), /Gross sales: ₹300/); assert.match(w.last(), /2 orders/);
});

await test('no customer name or phone is sent to the AI', async () => {
  const w = world({ answers: [{ intent: 'help' }] });
  await w.say('what about the order of Asha');
  assert.doesNotMatch(w.prompts[0].split('Message:')[0], /Ravi|Asha|Imran|98765/);
  assert.match(w.prompts[0], /named in the message/);
});

await test('order taken from another hotel: preview, save, report, undo', async () => {
  const w = world({ answers: [change({ type: 'move', order: '4', hotel: 'mumtaz', amount: 170, reason: 'Al Amin was closed' })] });
  await w.say('order 4 was taken from mumtaz give 170, al amin closed');
  assert.match(w.last(), /Save this/); assert.match(w.last(), /taken from Hotel Mumtaz instead of Hotel Al Amin, pay ₹170/); assert.match(w.last(), /Al Amin was closed/);
  assert.equal(w.fixes.length, 0, 'nothing saved before Save');
  const save = w.button();
  await w.tap(save); await w.tap(save);
  assert.equal(w.fixes.length, 1, 'double tap saves once');
  await w.say('/today');
  assert.match(w.last(), /Hotel Mumtaz: <b>₹170/); assert.doesNotMatch(w.last(), /Hotel Al Amin: <b>/); assert.match(w.last(), /Reason: Al Amin was closed/);
  await w.say('/changes'); await w.tap(w.button());
  await w.say('/today'); assert.doesNotMatch(w.last(), /Hotel Mumtaz/);
});

await test('without a reason the bot asks, and the answer completes the change', async () => {
  const c = { type: 'pay', order: '1', amount: 80 };
  const w = world({ answers: [change(c), change({ ...c, reason: 'small plates' })] });
  await w.say('pay 80 for order 1');
  assert.match(w.last(), /What is the reason/); assert.equal(Object.keys(w.pending).length, 0);
  await w.say('small plates');
  assert.match(w.prompts[1], /Earlier the owner said: pay 80 for order 1/);
  assert.match(w.last(), /small plates/); await w.tap(w.button());
  assert.equal(w.fixes[0].amount, 80);
});

await test('/duplicates proposes the repeat with a reason; Cancel saves nothing', async () => {
  const w = world();
  await w.say('/duplicates');
  assert.match(w.last(), /Order 2 .*not counted/); assert.match(w.last(), /Same customer and dishes as order 1/);
  await w.tap(w.button(1)); assert.equal(w.fixes.length, 0);
  await w.say('/duplicates'); await w.tap(w.button());
  await w.say('/today'); assert.match(w.last(), /Gross sales: ₹370/); assert.match(w.last(), /1 cancelled, 1 removed/);
});

await test('dish rate change and hotel advance', async () => {
  const w = world({ answers: [change({ type: 'rate', order: '1', dish: 'Idli', rate: 45, reason: 'new rate' }), change({ type: 'extra', hotel: 'sankalpa', amount: -50, reason: 'advance' })] });
  await w.say('idli 45 in order 1'); await w.tap(w.button()); assert.equal(w.fixes[0].amount, 90);
  await w.say('sankalpa took 50 advance'); await w.tap(w.button());
  await w.say('/today'); assert.match(w.last(), /Hotel Sankalpa: <b>₹140/);
});

await test('bad AI answers never become a change', async () => {
  for (const c of [{ type: 'exclude', order: '99', reason: 'x' }, { type: 'move', order: '1', hotel: 'nowhere', reason: 'x' }, { type: 'pay', order: '1', amount: 'abc', reason: 'x' }, { type: 'pay', order: '1', amount: -5, reason: 'x' }, { type: 'exclude', order: '3', reason: 'x' }, { type: 'drop', order: '1', reason: 'x' }, { type: 'move', order: '1', hotel: 'mumtaz', reason: 'x' }]) {
    const w = world({ answers: [change(c)] });
    await w.say('something');
    assert.equal(Object.keys(w.pending).length, 0, JSON.stringify(c)); assert.equal(w.sent.length, 1);
  }
});

await test('other chats get nothing except their own id', async () => {
  const w = world();
  assert.equal(await w.say('/today', 99), false); assert.equal(await w.tap('mx:y:p0', 99), false); assert.equal(w.calls.length, 0);
  await w.say('/id', 99); assert.match(w.last(), /99/);
});

const press = async (w, label) => {
  const b = w.sent.at(-1).reply_markup.inline_keyboard.flat().find((x) => x.text.includes(label));
  assert.ok(b, `button ${label}`); assert.ok(Buffer.byteLength(b.callback_data) <= 64); await w.tap(b.callback_data);
};
await test('buttons: cancel an order from the hotel account', async () => {
  const w = world(); await w.say('/hotels'); await press(w, 'Hotel Sankalpa: ₹200');
  assert.match(w.last(), /Idli: 4 × ₹50 = <b>₹200/); assert.doesNotMatch(w.last(), /₹65|₹20\b/, 'no app price or delivery');
  await press(w, 'Edit or cancel'); await press(w, '2. '); await press(w, 'Cancelled');
  assert.match(w.last(), /Reason: Order was cancelled/); await press(w, 'Save');
  assert.equal(w.fixes[0].orderId, 'B'); await w.say('/today'); assert.match(w.last(), /Gross sales: ₹370/);
});
await test('buttons: change what the hotel gets, reason asked when missing, stop leaves it', async () => {
  const w = world(); await w.say('/today'); await press(w, 'Edit or cancel'); await press(w, '1. '); await press(w, 'Change what'); await w.say('stop');
  assert.equal(w.question, null);
  await w.say('/orders'); await w.say('/today'); await press(w, 'Edit or cancel'); await press(w, '1. '); await press(w, 'Change what');
  await w.say('80'); assert.match(w.last(), /reason/); await w.say('2 plates were small'); await press(w, 'Save');
  assert.equal(w.fixes[0].amount, 80); assert.equal(w.fixes[0].reason, '2 plates were small'); assert.equal(w.prompts.length, 0);
});
await test('buttons: another hotel, other reason, take off money, dish price', async () => {
  const w = world(); const open = async (n) => { await w.say('/today'); await press(w, 'Edit or cancel'); await press(w, n); };
  await open('4. '); await press(w, 'another hotel'); await press(w, 'Mumtaz'); await w.say('al amin was closed'); assert.match(w.last(), /How much should I give Hotel Mumtaz/);
  await w.say('₹220, al amin was closed'); await press(w, 'Save'); assert.deepEqual([w.fixes[0].kind, w.fixes[0].amount, w.fixes[0].reason], ['move', 220, 'al amin was closed']);
  await open('1. '); await press(w, 'other reason'); await w.say('staff food 2'); await press(w, 'Save'); assert.equal(w.fixes[1].reason, 'staff food 2');
  await w.say('/hotels'); await press(w, 'Sankalpa'); await press(w, 'Take off'); await w.say('30 advance'); await press(w, 'Save'); assert.equal(w.fixes[2].amount, -30);
  await w.say('/hotels'); await press(w, 'Sankalpa'); await press(w, 'dish price'); await press(w, 'Idli'); await w.say('40 new rate');
  assert.match(w.last(), /To hotels: ₹290 → <b>₹270/); await press(w, 'Save'); assert.equal(w.fixes[3].dishKey, 'idli');
});
await test('voice: answered in Kannada, from question to Save', async () => {
  const w = world({ answers: [{ intent: 'report', day: '2027-01-01' }, change({ type: 'move', order: '4', hotel: 'mumtaz', amount: 220 }), change({ type: 'move', order: '4', hotel: 'mumtaz', amount: 220, reason: 'Al Amin was closed' })] });
  await w.speak('ಇವತ್ತು ಎಷ್ಟು ಆಯ್ತು'); assert.match(w.sent[0].text, /🎤/); assert.match(w.last(), /ಒಟ್ಟು ಮಾರಾಟ: ₹520/); assert.match(w.last(), /ಲಾಭ: ₹/); assert.match(w.prompts[0], /Kannada script/);
  assert.doesNotMatch(w.last().replace(/Hotel \w+( \w+)?|Zz Dish|Hotel accounts|Fri 1 Jan 2027|<\/?[bi]>|\/duplicates/g, ''), /[a-z]{3}/i, 'no English left in the account');
  await w.speak('4ನೇ ಆರ್ಡರ್ mumtaz ಇಂದ ತಂದೆ 220 ಕೊಡಿ'); assert.match(w.last(), /ಕಾರಣ ಏನು/);
  await w.speak('al amin ಮುಚ್ಚಿತ್ತು'); assert.match(w.last(), /ಉಳಿಸಲೇ/); assert.match(w.last(), /Hotel Mumtaz ನಿಂದ/); assert.equal(w.button(), 'mx:y:p0'); assert.match(w.sent.at(-1).reply_markup.inline_keyboard[0][0].text, /ಉಳಿಸಿ/);
  await w.tap(w.button()); assert.match(w.fixes[0].what, /taken from Hotel Mumtaz/, 'stored in English for the panel');
  await w.say('today'); assert.match(w.last(), /Gross sales/, 'typed English stays English');
});
await test('hears: sends the note to Sarvam, reads Kannada digits, explains a bad key', async () => {
  const { hear } = await import('../api/_voice.js'); let sent;
  const ok = async (u, o) => { sent = o; return { ok: true, status: 200, json: async () => ({ transcript: 'ಆರ್ಡರ್ ೩ ಗೆ ೨೨೦' }) }; };
  assert.equal(await hear(new Uint8Array([1]), { key: 'k', fetchFn: ok, names: ['Hotel Mumtaz'] }), 'ಆರ್ಡರ್ 3 ಗೆ 220');
  assert.equal(sent.body.get('mode'), 'codemix'); assert.equal(sent.body.get('keyterms'), '["Hotel Mumtaz"]');
  await assert.rejects(hear(new Uint8Array([1]), { key: 'k', fetchFn: async () => ({ ok: false, status: 403 }) }), { code: 'BAD_KEY' });
});
await test('/alamin shows corrections', async () => {
  const w = world({ rates: { al_amin: { mode: 'rupees', value: 50, dishes: {} } } }); await w.say('/alamin'); assert.match(w.last(), /TOTAL: ₹150/);
});

await test('AI down: says so and changes nothing', async () => {
  const w = world({ answers: [Object.assign(new Error('x'), { code: 'BAD_KEY' })] });
  await w.say('order 2 is duplicate'); assert.match(w.last(), /did not accept the key/); assert.equal(w.fixes.length, 0);
});

await test('reads JSON out of thinking and code fences; falls to the next model', async () => {
  assert.deepEqual(jsonIn('<think>{"a":1}</think>```json\n{"b":"}"}\n```'), { b: '}' });
  assert.equal(jsonIn('no'), null);
  const k = 'nvapi-' + 'aB3_'.repeat(16);
  assert.equal(cleanKey(`"${k}"`), k); assert.equal(cleanKey(k + 'A'), k); assert.equal(cleanKey(' other '), 'other');
  let i = 0;
  const fetchFn = async () => (i++ ? { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }) } : { ok: false, status: 404 });
  assert.deepEqual(await askModel('s', 'u', { key: 'k', fetchFn }), { ok: true });
  await assert.rejects(askModel('s', 'u', { key: 'k', fetchFn: async () => ({ ok: false, status: 401 }) }), { code: 'BAD_KEY' });
});

await test('nightly report: after 10 PM, once, and again if sending failed', async () => {
  const w = world(); const sent = [];
  const send = async (m, b) => { sent.push(b); return true; };
  assert.equal(await sendDaily({ db: w.db, chatId: '55', call: send, now: new Date('2027-01-01T21:59:00+05:30') }), 'too early');
  const now = new Date('2027-01-01T22:31:00+05:30');
  await assert.rejects(sendDaily({ db: w.db, chatId: '55', call: async () => null, now }));
  assert.equal(await sendDaily({ db: w.db, chatId: '55', call: send, now }), 'sent');
  assert.equal(await sendDaily({ db: w.db, chatId: '55', call: send, now }), 'already sent');
  assert.equal(sent.length, 1); assert.match(sent[0].text, /Gross sales: ₹520/);
});
await test('a slow model is overtaken by the next; all failing is an error', async () => {
  const good = { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"n":2}' } }] }) };
  let i = 0;
  assert.deepEqual(await askModel('s', 'u', { key: 'k', hedgeMs: 20, fetchFn: (u, o) => (i++ ? Promise.resolve(good) : new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('aborted'))))) }), { n: 2 });
  i = 0; await assert.rejects(askModel('s', 'u', { key: 'k', hedgeMs: 20, fetchFn: async () => { i++; return { ok: false, status: 500 }; } })); assert.equal(i, 3);
});
await test('hi is answered at once; chat replies come through; talk between people is left alone', async () => {
  const w = world({ answers: [{ intent: 'chat', reply: 'Going well! Gross sales are ₹520 so far.' }, { intent: 'none' }] });
  await w.say('hi'); assert.match(w.last(), /^Hi Owner!/); assert.equal(w.prompts.length, 0);
  await w.say('@momsbot hello'); assert.match(w.last(), /^Hi Owner!/);
  await w.say('how is it going'); assert.match(w.last(), /₹520 so far/);
  const n0 = w.sent.length; await w.say('ravi call me'); assert.equal(w.sent.length, n0);
  assert.match(w.prompts[1], /Owner: how is it going\nYou: Going well/);
});
await test('a made-up figure in chat is replaced by the real account', async () => {
  const w = world({ answers: [{ intent: 'chat', day: '2027-01-01', reply: 'You made ₹9,999 today!' }] });
  await w.say('did we do ok'); assert.doesNotMatch(w.last(), /9,999/); assert.match(w.last(), /Gross sales: ₹520/);
});
await test('private chat: only a group admin, and only until an owner chat is set', async () => {
  const { allowedChat } = await import('../api/_admin/telegram.js');
  process.env.TELEGRAM_CHAT_ID = '-100'; delete process.env.TELEGRAM_OWNER_CHAT_ID;
  const up = (id) => ({ message: { chat: { id } } }); const as = (status) => async () => ({ status });
  assert.equal(await allowedChat(up(7), as('creator')), '7'); assert.equal(await allowedChat(up(7), as('member')), '');
  assert.equal(await allowedChat(up(7), async () => null), ''); assert.equal(await allowedChat(up(-9), as('creator')), '');
  process.env.TELEGRAM_OWNER_CHAT_ID = '8'; assert.equal(await allowedChat(up(7), as('creator')), ''); assert.equal(await allowedChat(up(8), as('member')), '8');
});
console.log(`${n} money bot tests passed`);
