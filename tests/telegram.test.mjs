// A group that Telegram upgraded gets a new id. Messages must follow it there.
import assert from 'node:assert/strict';
Object.assign(process.env, { TELEGRAM_BOT_TOKEN: 'tok', TELEGRAM_CHAT_ID: '-77', TELEGRAM_WEBHOOK_SECRET: 'abcdefghijklmnop' });
delete process.env.TELEGRAM_OWNER_CHAT_ID;

const sent = [];
globalThis.fetch = async (url, init) => {
  const method = url.split('/').pop(), body = JSON.parse(init.body);
  sent.push([method, body.chat_id]);
  const answer = (status, data) => ({ ok: status === 200, status, json: async () => data });
  if (body.chat_id === '-77') return answer(400, { description: 'group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -10077 } });
  if (body.chat_id === '-5') return answer(403, { description: 'bot was kicked from the group chat' });
  if (method === 'getWebhookInfo') return answer(200, { result: { url: 'https://x', pending_update_count: 2 } });
  return answer(200, { result: { id: 1, username: 'bot', status: 'administrator' } });
};
const { default: telegram, allowedChat } = await import('../api/_admin/telegram.js');
const { sendTelegram } = await import('../api/_orderMessage.js');
const { telegramApi } = await import('../api/_telegram.js');

assert.equal(await allowedChat({ message: { chat: { id: -10077 } } }, async () => null), '-10077');
assert.equal(await allowedChat({ message: { chat: { id: -10088 } } }, async () => null), '', 'another group stays shut out');
sent.length = 0;
assert.equal(await sendTelegram('hi'), true);
assert.deepEqual(sent, [['sendMessage', '-10077']], 'goes straight to the new id, once');
assert.equal((await telegramApi('sendMessage', { chat_id: '-5', text: 'x' })).description, 'bot was kicked from the group chat');

const get = async (secret) => {
  const out = {};
  const res = { status: (c) => { out.code = c; return res; }, json: (b) => { out.body = b; return res; } };
  await telegram({ method: 'GET', headers: { 'x-telegram-bot-api-secret-token': secret } }, res);
  return out;
};
assert.equal((await get('wrong')).code, 405, 'the check needs the secret');
const ok = await get('abcdefghijklmnop');
assert.equal(ok.body.groupMoved, true);
assert.equal(ok.body.ordersChat, 'ok');
assert.ok(!/tok|-77|10077/.test(JSON.stringify(ok.body)), 'no token or chat id in the answer');
console.log('ok - telegram: a moved group is followed, and the check is locked');
