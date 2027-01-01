// Telegram bot webhook: /api/admin/telegram. Telegram posts every message sent
// to the bot here. /alamin is answered by _alaminReport.js, everything about
// money by _moneyBot.js. Money is only discussed in TELEGRAM_OWNER_CHAT_ID when
// that is set, else in TELEGRAM_CHAT_ID; every other chat is ignored.
//
// Fails closed: without TELEGRAM_WEBHOOK_SECRET set, nothing is answered, and
// a request that does not carry that secret (Telegram sends it as the
// X-Telegram-Bot-Api-Secret-Token header once the webhook is registered with
// it, see scripts/set-telegram-webhook.mjs) is refused.

import { timingSafeEqual } from 'node:crypto';
import { adminDb } from '../_firebaseAdmin.js';
import { handleUpdate } from '../_alaminReport.js';
import { handleMoney } from '../_moneyBot.js';
import { moneyStore } from '../_moneyStore.js';
import { askModel } from '../_ai.js';

/** The chat that sees sales and profit. */
export const moneyChat = () => String(process.env.TELEGRAM_OWNER_CHAT_ID || process.env.TELEGRAM_CHAT_ID || '').trim();

function sameSecret(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/**
 * The chat this message may talk about money in, or ''. Besides the money chat
 * itself, an admin of the orders group may use a private chat with the bot, as
 * long as no owner chat has been set: the group can already see the figures.
 */
export async function allowedChat(update, ask = call) {
  const chat = String(update?.message?.chat?.id ?? update?.callback_query?.message?.chat?.id ?? '');
  if (!chat || chat === moneyChat()) return chat;
  const group = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  if (chat.startsWith('-') || process.env.TELEGRAM_OWNER_CHAT_ID || !group.startsWith('-')) return '';
  const member = await ask('getChatMember', { chat_id: group, user_id: Number(chat) });
  return ['creator', 'administrator'].includes(member?.status) ? chat : '';
}

async function loadOrders(startIso, endIso) {
  if (!adminDb) throw new Error('database not configured');
  // One range filter on createdAt only (no composite index needed); the
  // hotel filter is applied in memory.
  const snap = await adminDb.collection('orders').where('createdAt', '>=', startIso).where('createdAt', '<', endIso).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Al Amin's prices as saved in the panel; null until the owner saves them. */
async function loadRates() {
  const snap = await adminDb.collection('hotelRates').doc('al_amin').get();
  return snap.exists ? snap.data() : null;
}

export async function call(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) { console.error('telegram api failed', method, res.status); return null; }
  return (await res.json()).result ?? true;
}

/** The reply to /status: what works and what still needs setting up. */
async function status() {
  const me = await call('getMe', {});
  let ai = '✅ working';
  try { await askModel('Reply with this JSON object and nothing else: {"ok": true}', 'Check'); }
  catch (e) { ai = e.code === 'NO_KEY' ? '❌ NVIDIA_API_KEY is not set in Vercel' : e.code === 'BAD_KEY' ? '❌ NVIDIA did not accept the key' : '❌ no answer from NVIDIA, try again'; }
  const group = moneyChat().startsWith('-');
  return [
    '<b>Bot check</b>',
    'Orders and accounts: ✅ connected',
    `AI: ${ai}`,
    `Reading your messages: ${!group || me?.can_read_all_group_messages ? '✅ yes' : '⚠️ only if the bot is an admin of this group'}`,
    `Sales are shown to: ${group ? 'everyone in this group' : 'this private chat only'}`,
    `Nightly report: ✅ after 10 PM`,
  ].join('\n');
}

export default async function telegram(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  // Names only, never values: says which setting is missing in this deployment.
  const missing = ['TELEGRAM_WEBHOOK_SECRET', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'].filter((k) => !process.env[k]);
  if (missing.length) return res.status(503).json({ error: 'not configured', missing });
  if (!sameSecret(req.headers['x-telegram-bot-api-secret-token'], secret)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  try {
    if (!adminDb) {
      // Without this the bot would just stay silent.
      const chat = String(req.body?.message?.chat?.id ?? '');
      if (chat && (chat === moneyChat() || chat === process.env.TELEGRAM_CHAT_ID) && req.body.message.text) {
        await call('sendMessage', { chat_id: chat, text: 'I cannot read the orders yet. FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY are missing or wrong in Vercel.' });
      }
      return res.status(200).json({ ok: true });
    }
    const db = moneyStore(adminDb);
    const now = new Date();
    // Reading a message can take a while, and Telegram resends what it thinks was lost.
    if (req.body?.update_id !== undefined && !(await db.once('botSeen', req.body.update_id, now))) return res.status(200).json({ ok: true });
    const allowed = await allowedChat(req.body);
    const from = req.body?.message;
    if (!allowed && from?.chat?.type === 'private' && from.text && !/^\/id\b/.test(from.text)) {
      await call('sendMessage', { chat_id: from.chat.id, text: `Hi! This chat is not connected to Minto yet, so I cannot show anything here.\n\nIf you are the owner, add TELEGRAM_OWNER_CHAT_ID = ${from.chat.id} in Vercel.` });
      return res.status(200).json({ ok: true });
    }
    if (!(await handleMoney(req.body, { chatId: allowed || moneyChat(), call, db, ask: askModel, status, now }))) {
      await handleUpdate(req.body, { chatId: allowed || process.env.TELEGRAM_CHAT_ID, loadOrders, loadRates, call });
    }
  } catch (err) {
    // Always 200 once authenticated: a non-200 makes Telegram retry the same update.
    console.error('telegram webhook failed', err);
  }
  return res.status(200).json({ ok: true });
}
