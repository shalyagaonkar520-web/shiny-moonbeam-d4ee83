// Telegram bot webhook: /api/admin/telegram. Telegram posts every message sent
// to the bot here. Only /alamin is understood (see _alaminReport.js); anything
// else, and any chat other than TELEGRAM_CHAT_ID, is ignored.
//
// Fails closed: without TELEGRAM_WEBHOOK_SECRET set, nothing is answered, and
// a request that does not carry that secret (Telegram sends it as the
// X-Telegram-Bot-Api-Secret-Token header once the webhook is registered with
// it, see scripts/set-telegram-webhook.mjs) is refused.

import { timingSafeEqual } from 'node:crypto';
import { adminDb } from '../_firebaseAdmin.js';
import { handleUpdate } from '../_alaminReport.js';

function sameSecret(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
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

async function call(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) console.error('telegram api failed', method, res.status);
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
    await handleUpdate(req.body, { chatId: process.env.TELEGRAM_CHAT_ID, loadOrders, loadRates, call });
  } catch (err) {
    // Always 200 once authenticated: a non-200 makes Telegram retry the same update.
    console.error('telegram webhook failed', err);
  }
  return res.status(200).json({ ok: true });
}
