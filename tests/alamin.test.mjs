// Telegram /alamin: the day's dishes at the hotel's own price and their total,
// with no app charges; only the configured chat may use it.
import { readFileSync } from 'node:fs';
import { computeAlAmin, hotelPriceOf, formatReport, handleUpdate, istDateKey, istDayRange, AL_AMIN_HOTEL_PRICE, dayKeyboard } from '../api/_alaminReport.js';

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

// 13 Dec 2026, 3 PM IST
const NOW = new Date(Date.UTC(2026, 11, 13, 9, 30));
const KEY = istDateKey(NOW);
check('IST date key', KEY === '2026-12-13');
const r = istDayRange(KEY);
check('IST day range', r.start === '2026-12-12T18:30:00.000Z' && r.end === '2026-12-13T18:30:00.000Z');

// Every hotel price refers to a real app dish, and is below the app price.
const app = Object.fromEntries(Object.entries(JSON.parse(readFileSync('api/_catalog.json', 'utf8'))).map(([id, d]) => [id, d.price]));
check('every hotel price maps to an app dish', Object.keys(AL_AMIN_HOTEL_PRICE).every((id) => id in app));
// cb-10 is sold below cost at the owner's price.
check('hotel price is below app price for every dish', Object.entries(AL_AMIN_HOTEL_PRICE).every(([id, p]) => id === 'alamin-cb-10' || p < app[id]));

const order = (over) => ({ id: 'o1', orderGroupId: 'G1AAAA', hotelId: 'al_amin', orderStatus: 'NEW', deliveryCharge: 30, packagingFee: 0, items: [
  { id: 'alamin-br-5', name: 'Chicken Biryani Full', price: 179, quantity: 2 }, // hotel 150 x 2 = 300
  { id: 'alamin-ff-2', name: 'Shawarma', price: 99, quantity: 1 },              // hotel 70
], ...over });

const day = computeAlAmin([
  order({}),
  order({ id: 'o2', orderGroupId: 'G2BBBB', deliveryCharge: 0, packagingFee: 10, items: [{ id: 'alamin-ck-1', name: 'Butterscotch Cake', price: 380, quantity: 1 }] }), // no hotel price
  order({ id: 'o6', orderGroupId: 'G6CCCC', items: [{ id: 'br-5', name: 'Chicken Biryani Full', price: 179, quantity: 1 }] }), // home page id
  order({ id: 'o3', hotelId: 'mumtaz' }),               // other hotel: ignored
  order({ id: 'o4', orderStatus: 'CANCELLED' }),        // cancelled: ignored
  order({ id: 'o5', orderStatus: 'AWAITING_PAYMENT' }), // unpaid: ignored
]);
check('3 Al Amin orders counted', day.orders === 3);
check('total is hotel prices only (150x3 + 70)', day.total === 520);
check('home page and hotel page ids are one dish', day.dishes.length === 2 && day.dishes[0].qty === 3 && day.dishes[0].amount === 450);
check('dish without a hotel price is listed, not totalled', day.unpriced.length === 1 && day.unpriced[0].name === 'Butterscotch Cake');
const catalog = JSON.parse(readFileSync('api/_catalog.json', 'utf8'));
check('every priced dish has the same price under its home page id', Object.entries(AL_AMIN_HOTEL_PRICE).every(([id, p]) => {
  const twin = id.replace('alamin-', '');
  return catalog[twin]?.name === catalog[id].name && hotelPriceOf(twin) === p && hotelPriceOf(id) === p;
}));
check('an unknown id has no price', hotelPriceOf('mumtaz-x') === undefined && hotelPriceOf(undefined) === undefined);

const text = formatReport(day, KEY, NOW);
check('report is headed Today with a calendar date', text.includes('Today, Sun 13 Dec 2026'));
check('report shows dishes and the total', text.includes('Chicken Biryani Full: 3 × ₹150 = <b>₹450</b>') && text.includes('TOTAL: ₹520'));
check('report shows no app price or charge', !/deliver|extra|tax|difference|app price|179|₹30\b/i.test(text));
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

// Prices saved in the panel (hotelRates/al_amin) win over the built-in list.
{
  const o = [{ hotelId: 'al_amin', orderStatus: 'DELIVERED', items: [{ id: 'alamin-ff-2', name: 'Shawarma', price: 99, quantity: 2 }, { id: 'x', name: 'Veg Noodles', price: 110, quantity: 1 }] }];
  const list = computeAlAmin(o);
  check('no saved prices: built-in list', list.total === 140 && list.unpriced.length === 1);
  const typed = computeAlAmin(o, { mode: 'unset', value: 0, dishes: { shawarma: 65, 'veg-noodles': 80 } });
  check('saved dish prices are used', typed.total === 210 && typed.unpriced.length === 0);
  check('saved rupees off', computeAlAmin(o, { mode: 'rupees', value: 9, dishes: {} }).total === 281);
}

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('all passed');
