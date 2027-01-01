// /api/admin/daily-report: sends the day's account to the owner's Telegram
// chat. Vercel calls it every night (vercel.json). It does nothing before
// 10 PM India time and sends once per day, so an extra call is harmless, and
// it never returns any figures.

import { adminDb, adminProblems } from '../_firebaseAdmin.js';
import { istDateKey } from '../_alaminReport.js';
import { dailyText, dayButtons } from '../_moneyBot.js';
import { moneyStore } from '../_moneyStore.js';
import { call, moneyChat } from './telegram.js';

export async function sendDaily({ db, chatId, call: send, now = new Date() }) {
  const hour = new Date(now.getTime() + 330 * 60000).getUTCHours();
  if (hour < 22) return 'too early';
  const day = istDateKey(now);
  if (!(await db.once('botReports', day, now))) return 'already sent';
  try {
    const ok = await send('sendMessage', { chat_id: chatId, text: await dailyText(db, now), parse_mode: 'HTML', reply_markup: { inline_keyboard: dayButtons(day) } });
    if (!ok) throw new Error('telegram refused the report');
    return 'sent';
  } catch (err) {
    await db.forget('botReports', day); // so a later call can try again
    throw err;
  }
}

export default async function dailyReport(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'unauthorized' });
  const missing = [!process.env.TELEGRAM_BOT_TOKEN && 'TELEGRAM_BOT_TOKEN', !moneyChat() && 'TELEGRAM_CHAT_ID', !process.env.NVIDIA_API_KEY && !adminDb && 'NVIDIA_API_KEY', ...adminProblems].filter(Boolean);
  if (missing.length) return res.status(503).json({ error: 'not configured', missing });
  try {
    return res.status(200).json({ result: await sendDaily({ db: moneyStore(adminDb), chatId: moneyChat(), call }) });
  } catch (err) {
    console.error('daily report failed', err);
    return res.status(500).json({ error: 'failed' });
  }
}
