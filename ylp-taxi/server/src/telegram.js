import { config } from './config.js';
import { query } from './db.js';

/**
 * Extra notification channel. Never required for a ride to work, and never
 * allowed to slow one down: sends happen after the response, errors are logged.
 */
export function notify(audience, message, bookingId = null) {
  const chat = audience === 'driver' ? config.telegram.driverChatId : config.telegram.adminChatId;
  const record = (status, error = null) =>
    query('INSERT INTO notifications (channel, audience, booking_id, message, status, error) VALUES ($1,$2,$3,$4,$5,$6)',
      ['telegram', audience, bookingId, message, status, error]).catch((e) => console.error('[telegram] could not record notification:', e.message));

  if (!config.telegram.token || !chat) {
    if (config.testMode) console.log(`[telegram TEST MODE -> ${audience}]\n${message}\n`);
    return record('test_mode');
  }
  return fetch(`https://api.telegram.org/bot${config.telegram.token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: message, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8000),
  })
    .then(async (r) => (r.ok ? record('sent') : record('failed', `HTTP ${r.status}`)))
    .catch((e) => record('failed', String(e.message).replace(config.telegram.token, '***')));
}

export function notifyBoth(message, bookingId) {
  notify('driver', message, bookingId);
  notify('admin', message, bookingId);
}
