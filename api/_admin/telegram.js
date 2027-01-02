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
import { telegramApi, currentChat } from '../_telegram.js';
import { handleUpdate, istDayRange, istDateKey } from '../_alaminReport.js';
import { handleMoney, hotelText } from '../_moneyBot.js';
import { moneyStore } from '../_moneyStore.js';
import { askModel } from '../_ai.js';
import { hear, MAX_SECONDS } from '../_voice.js';
import { HOTEL_NAMES } from '../_hotelAccounts.js';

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
  // The same group under the id it got when Telegram upgraded it.
  if (chat.startsWith('-100') && chat === (await currentChat(moneyChat()))) return chat;
  const group = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  if (chat.startsWith('-') || process.env.TELEGRAM_OWNER_CHAT_ID || !group.startsWith('-')) return '';
  const member = await ask('getChatMember', { chat_id: group, user_id: Number(chat) });
  return ['creator', 'administrator'].includes(member?.status) ? chat : '';
}

export async function call(method, payload) {
  const out = await telegramApi(method, payload);
  return out.ok ? out.result ?? true : null;
}

/** What was said in a voice note, or a sentence saying why it could not be heard. */
async function listen(voice, names) {
  if (voice.duration > MAX_SECONDS) return { problem: `ದಯವಿಟ್ಟು ${MAX_SECONDS} ಸೆಕೆಂಡ್‌ಗಿಂತ ಚಿಕ್ಕ ವಾಯ್ಸ್ ಕಳಿಸಿ. (Please keep it under ${MAX_SECONDS} seconds.)` };
  try {
    if (!process.env.SARVAM_API_KEY) throw Object.assign(new Error('no key'), { code: 'NO_KEY' });
    const file = await call('getFile', { file_id: voice.file_id });
    if (!file?.file_path) throw new Error('telegram gave no file');
    const r = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${file.file_path}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`telegram file ${r.status}`);
    const text = await hear(await r.arrayBuffer(), { names });
    return text ? { text } : { problem: 'ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ. (I could not hear anything.)' };
  } catch (err) {
    console.error('voice failed', err.message);
    return { problem: {
      NO_KEY: 'ನಾನು ಇನ್ನೂ ವಾಯ್ಸ್ ಕೇಳಲಾರೆ. (Voice needs SARVAM_API_KEY in Vercel.)',
      BAD_KEY: 'ವಾಯ್ಸ್ ಕೀ ಸರಿಯಿಲ್ಲ. (Sarvam did not accept SARVAM_API_KEY.)',
      NO_CREDIT: 'Sarvam ಹಣ ಮುಗಿದಿದೆ. (Sarvam has no credit left.)',
    }[err.code] || 'ವಾಯ್ಸ್ ಕೇಳಲು ಆಗಲಿಲ್ಲ, ಮತ್ತೆ ಕಳಿಸಿ. (I could not read that voice message.)' };
  }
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
    `Voice messages: ${process.env.SARVAM_API_KEY ? '✅ key added' : '❌ SARVAM_API_KEY is not set in Vercel'}`,
    `Reading your messages: ${!group || me?.can_read_all_group_messages ? '✅ yes' : '⚠️ only if the bot is an admin of this group'}`,
    `Sales are shown to: ${group ? 'everyone in this group' : 'this private chat only'}`,
    `Nightly report: ✅ after 10 PM`,
  ].join('\n');
}

/**
 * GET with the webhook secret: why messages are not arriving, in Telegram's own
 * words. Posts nothing in the chat and returns no token, id or figure.
 */
async function diagnose() {
  const group = process.env.TELEGRAM_CHAT_ID;
  const [me, hook, orders, money] = await Promise.all([
    telegramApi('getMe'),
    telegramApi('getWebhookInfo'),
    telegramApi('sendChatAction', { chat_id: group, action: 'typing' }),
    telegramApi('sendChatAction', { chat_id: moneyChat(), action: 'typing' }),
  ]);
  const member = me.ok ? await telegramApi('getChatMember', { chat_id: group, user_id: me.result?.id }) : null;
  const said = (r) => (r.ok ? 'ok' : `${r.status} ${r.description}`);
  return {
    bot: me.ok ? me.result?.username : said(me),
    readsAllGroupMessages: me.result?.can_read_all_group_messages,
    botInGroup: member && (member.ok ? member.result?.status : said(member)),
    ordersChat: said(orders),
    moneyChat: said(money),
    ownerChatSet: !!process.env.TELEGRAM_OWNER_CHAT_ID,
    groupMoved: (await currentChat(group)) !== String(group || '').trim(),
    webhook: hook.ok ? { url: hook.result?.url, waiting: hook.result?.pending_update_count, lastError: hook.result?.last_error_message, lastErrorAt: hook.result?.last_error_date, updates: hook.result?.allowed_updates } : said(hook),
  };
}

export default async function telegram(req, res) {
  if (req.method === 'GET' && sameSecret(req.headers?.['x-telegram-bot-api-secret-token'], process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return res.status(200).json(await diagnose());
  }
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
    const voice = req.body?.message?.voice || req.body?.message?.audio;
    if (voice && allowed) {
      await call('sendChatAction', { chat_id: allowed, action: 'typing' });
      const today = istDayRange(istDateKey(now));
      const sold = (await db.orders(today.start, today.end)).flatMap((o) => (o.items || []).map((i) => i.name));
      const heard = await listen(voice, [...Object.values(HOTEL_NAMES), ...sold]);
      if (heard.problem) { await call('sendMessage', { chat_id: allowed, text: heard.problem }); return res.status(200).json({ ok: true }); }
      // A spoken word must never run as a command.
      req.body.message.text = heard.text.replace(/^\/+/, '');
    }
    if (!(await handleMoney(req.body, { spoken: !!voice, chatId: allowed || moneyChat(), call, db, ask: askModel, status, now }))) {
      await handleUpdate(req.body, { chatId: allowed || process.env.TELEGRAM_CHAT_ID, call, report: async (day) => {
        const { start, end } = istDayRange(day);
        const [orders, fixes, rates, saved] = await Promise.all([db.orders(start, end), db.fixes(day, day), db.rates(), db.savedDays(day, day)]);
        return hotelText({ orders, fixes, rates, saved }, 'al_amin', day, now);
      } });
    }
  } catch (err) {
    // Always 200 once authenticated: a non-200 makes Telegram retry the same update.
    console.error('telegram webhook failed', err);
  }
  return res.status(200).json({ ok: true });
}
