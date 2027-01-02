// The one way the site talks to Telegram.
//
// When a group is upgraded (making a bot an admin can do it), Telegram gives
// the group a new id and refuses the old one, naming the new id in the error.
// TELEGRAM_CHAT_ID then points at a dead chat and every order message is lost,
// so the new id is picked up from that answer and the message is sent there.

const moved = new Map(); // old chat id -> new chat id, for this instance

/** Calls a Bot API method. Never throws: { ok, status, result, description }. */
export async function telegramApi(method, payload = {}) {
  const from = String(payload.chat_id ?? '');
  const post = async (body) => {
    try {
      const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await Promise.resolve(res.json?.()).catch(() => null);
      return { ok: res.ok, status: res.status, result: data?.result, description: data?.description || '', movedTo: data?.parameters?.migrate_to_chat_id };
    } catch (err) {
      // The address holds the token, so only the kind of failure is kept.
      return { ok: false, status: 0, description: `could not reach Telegram (${err?.name || 'error'})` };
    }
  };
  let out = await post(moved.has(from) ? { ...payload, chat_id: moved.get(from) } : payload);
  if (!out.ok && out.movedTo && from) {
    moved.set(from, String(out.movedTo));
    out = await post({ ...payload, chat_id: String(out.movedTo) });
  }
  if (!out.ok) console.error('telegram api failed', method, out.status, out.description);
  return out;
}

/** The id a group answers to today. Only an old-style group id can have moved. */
export async function currentChat(id) {
  const chat = String(id || '').trim();
  if (!chat.startsWith('-') || chat.startsWith('-100')) return chat;
  if (!moved.has(chat)) await telegramApi('sendChatAction', { chat_id: chat, action: 'typing' });
  return moved.get(chat) || chat;
}
