// One-off: tells Telegram to send the bot's messages to the site's webhook.
// Run it yourself, after the code is deployed and TELEGRAM_WEBHOOK_SECRET is
// set in Vercel (any random string of letters, digits, _ or -, 16+ long):
//
//   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... node scripts/set-telegram-webhook.mjs
//
// The token and secret are read from the environment and are never written to a file.

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const base = process.env.SITE_URL || 'https://momsmagic.shop';
if (!token || !secret) {
  console.error('Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET first.');
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]{16,256}$/.test(secret)) {
  console.error('TELEGRAM_WEBHOOK_SECRET must be 16+ characters: letters, digits, _ or - only.');
  process.exit(1);
}
const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => r.json());

console.log(await api('setWebhook', {
  url: `${base}/api/admin/telegram`,
  secret_token: secret,
  allowed_updates: ['message', 'callback_query'],
}));
console.log(await api('setMyCommands', { commands: [{ command: 'alamin', description: 'Hotel Al Amin price difference and total' }] }));
