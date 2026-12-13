// Telegram /alamin: price difference, delivery, extra charges, taxes and the
// total, each separate; only the configured chat may use it.
import { readFileSync } from 'node:fs';
import { computeAlAmin, formatReport, handleUpdate, istDateKey, istDayRange, AL_AMIN_HOTEL_PRICE, dayKeyboard } from '../api/_alaminReport.js';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

// 13 Dec 2026, 3 PM IST
const NOW = new Date(Date.UTC(2026, 11, 13, 9, 30));
const KEY = istDateKey(NOW);
check('IST date key', KEY === '2026-12-13');
const r = istDayRange(KEY);
check('IST day range', r.start === '2026-12-12T18:30:00.000Z' && r.end === '2026-12-13T18:30:00.000Z');

// Every hotel price refers to a real app dish, and is below the app price.
const menu = readFileSync('src/data/hotelAlAminMenu.ts', 'utf8');
const app = {};
for (const m of menu.matchAll(/"id": "([^"]+)",\s*"name": "[^"]+",\s*"price": (\d+)/g)) app[m[1]] = Number(m[2]);
check('every hotel price maps to an app dish', Object.keys(AL_AMIN_HOTEL_PRICE).every((id) => id in app));
check('hotel price is below app price for every dish', Object.entries(AL_AMIN_HOTEL_PRICE).every(([id, p]) => p < app[id]));

const order = (over) => ({ id: 'o1', orderGroupId: 'G1AAAA', hotelId: 'al_amin', orderStatus: 'NEW', deliveryCharge: 30, packagingFee: 0, items: [
  { id: 'alamin-br-5', name: 'Chicken Biryani Full', price: 179, quantity: 2 }, // diff (179-150)*2 = 58
  { id: 'alamin-ff-2', name: 'Shawarma', price: 99, quantity: 1 },              // diff 29
], ...over });

const day = computeAlAmin([
  order({}),
  order({ id: 'o2', orderGroupId: 'G2BBBB', deliveryCharge: 0, packagingFee: 10, items: [{ id: 'alamin-ck-1', name: 'Butterscotch Cake', price: 380, quantity: 1 }] }), // no hotel price
  order({ id: 'o3', hotelId: 'mumtaz' }),               // other hotel: ignored
  order({ id: 'o4', orderStatus: 'CANCELLED' }),        // cancelled: ignored
  order({ id: 'o5', orderStatus: 'AWAITING_PAYMENT' }), // unpaid: ignored
]);
check('2 Al Amin orders counted', day.orders === 2);
check('price difference excludes delivery, extra and tax', day.priceDifference === 87);
check('delivery separate', day.delivery === 30);
check('extra charges separate', day.extra === 10);
check('taxes separate (none charged)', day.taxes === 0);
check('total = difference + delivery + extra + taxes', day.total === 87 + 30 + 10 + 0);
check('dish without a hotel price is listed', day.unpriced.length === 1 && day.unpriced[0].name === 'Butterscotch Cake');
check('a stored taxAmount is added to taxes and the total', computeAlAmin([order({ taxAmount: 5 })]).total === 87 + 30 + 5);

const text = formatReport(day, KEY, NOW);
check('report is headed Today with a calendar date', text.includes('Today, Sun 13 Dec 2026'));
check('report shows every line', ['price difference', 'Delivery charges', 'Extra charges', 'Taxes', 'TOTAL: ₹127'].every((s) => text.includes(s)));
check('yesterday label', formatReport(day, '2026-12-12', NOW).includes('Yesterday, Sat 12 Dec 2026'));
check('empty day says so', formatReport(computeAlAmin([]), KEY, NOW).includes('No Al Amin orders'));
check('keyboard has today + 6 earlier days', dayKeyboard(NOW).inline_keyboard.flat().length === 7 && dayKeyboard(NOW).inline_keyboard[0][0].callback_data === 'al:2026-12-13');

// The bot flow.
const calls = [];
const deps = { chatId: '555', now: NOW, call: async (m, p) => { calls.push([m, p]); }, loadOrders: async (s, e) => { deps.range = [s, e]; return [order({})]; } };
const msg = (text, chat = 555) => ({ message: { text, chat: { id: chat } } });

check('/alamin answers', (await handleUpdate(msg('/alamin'), deps)) === 'answered' && calls[0][0] === 'sendMessage');
check('queries today in IST', deps.range[0] === r.start && deps.range[1] === r.end);
check('/alamin@MyBot also works', (await handleUpdate(msg('/alamin@MintoBot'), deps)) === 'answered');
calls.length = 0;
check('other commands ignored', (await handleUpdate(msg('/start'), deps)) === 'ignored' && calls.length === 0);
check('other chats ignored', (await handleUpdate(msg('/alamin', 999), deps)) === 'ignored' && calls.length === 0);
check('no chat configured: ignored', (await handleUpdate(msg('/alamin'), { ...deps, chatId: '' })) === 'ignored');
const cb = (data) => ({ callback_query: { id: 'c1', data, message: { message_id: 7, chat: { id: 555 } } } });
check('a day button edits the message', (await handleUpdate(cb('al:2026-12-12'), deps)) === 'answered' && calls.some((c) => c[0] === 'editMessageText' && c[1].message_id === 7));
calls.length = 0;
check('a bad button is ignored', (await handleUpdate(cb('al:../../x'), deps)) === 'ignored' && calls.every((c) => c[0] === 'answerCallbackQuery'));

// The endpoint refuses without the secret.
const { default: telegram } = await import('../api/_admin/telegram.js');
const run = async (env, headers) => {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  let out = {};
  const res = { status(c) { out.code = c; return this; }, json() { return this; } };
  await telegram({ method: 'POST', headers, body: {} }, res);
  process.env = saved;
  return out.code;
};
const env = { TELEGRAM_WEBHOOK_SECRET: 'abcdefghijklmnop', TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '555' };
check('endpoint: no secret configured -> 503', (await run({ TELEGRAM_WEBHOOK_SECRET: '', TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '555' }, {})) === 503);
check('endpoint: wrong secret -> 401', (await run(env, { 'x-telegram-bot-api-secret-token': 'nope' })) === 401);
check('endpoint: missing secret header -> 401', (await run(env, {})) === 401);
check('endpoint: right secret -> 200', (await run(env, { 'x-telegram-bot-api-secret-token': 'abcdefghijklmnop' })) === 200);

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('all passed');
