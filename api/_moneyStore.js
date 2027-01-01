// Firestore reads and writes for the Telegram money bot (_moneyBot.js).
//
//   accountFixes/{id}       corrections, each with its reason (also shown and made in the panel)
//   botPending/{id}         corrections shown in Telegram and waiting for Save
//   botPending/chat         the last few messages of the conversation
//   botPending/question     what the bot last asked, so the next message can answer it
//   botReports/{day}        marks the nightly report as sent
//   botSeen/{update_id}     Telegram resends an update that was slow to answer

const QUESTION_MS = 10 * 60 * 1000;
const PENDING_MS = 24 * 60 * 60 * 1000;

import { withPrice } from './_hotelAccounts.js';

export function moneyStore(db) {
  if (!db) throw new Error('database not configured');
  const rows = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  const between = (name, field, a, b) => db.collection(name).where(field, '>=', a).where(field, '<=', b).get().then(rows);
  const pending = db.collection('botPending');
  return {
    orders: (start, end) => db.collection('orders').where('createdAt', '>=', start).where('createdAt', '<', end).get().then(rows),
    fixes: (from, to) => between('accountFixes', 'date', from, to).then((l) => l.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))),
    savedDays: (from, to) => between('hotelDays', 'date', from, to),
    rates: () => db.collection('hotelRates').get().then((s) => Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))),

    async savePending(data) {
      const ref = pending.doc();
      await ref.set({ ...data, status: 'open' });
      return ref.id;
    },
    commitPending: (id, by, now) => db.runTransaction(async (t) => {
      const snap = await t.get(pending.doc(id));
      const p = snap.data();
      if (!p || p.status !== 'open' || !Array.isArray(p.fixes)) return 'gone';
      if (now.getTime() - Date.parse(p.at) > PENDING_MS) return 'expired';
      const prices = p.fixes.filter((f) => f.kind === 'price');
      const ids = [...new Set(prices.map((f) => f.hotelId))];
      const now0 = Object.fromEntries((await Promise.all(ids.map((h) => t.get(db.collection('hotelRates').doc(h))))).filter((s) => s.exists).map((s) => [s.id, s.data()]));
      for (const f of prices) now0[f.hotelId] = withPrice(now0, f.hotelId, f.dish, f.amount);
      for (const h of ids) t.set(db.collection('hotelRates').doc(h), { ...now0[h], updatedAt: now, updatedBy: 'telegram' });
      p.fixes.forEach((f, i) => t.set(db.collection('accountFixes').doc(`${id}-${i}`), {
        ...f, source: 'telegram', by, createdAt: new Date(now.getTime() + i).toISOString(), undone: false,
      }));
      t.update(snap.ref, { status: 'saved' });
      return 'saved';
    }),
    dropPending: (id) => db.runTransaction(async (t) => {
      const snap = await t.get(pending.doc(id));
      if (snap.data()?.status !== 'open') return 'gone';
      t.update(snap.ref, { status: 'dropped' });
      return 'dropped';
    }),
    undo: (id, by, now) => db.runTransaction(async (t) => {
      const snap = await t.get(db.collection('accountFixes').doc(id));
      if (!snap.exists || snap.data().undone) return 'gone';
      const f = snap.data();
      if (f.kind === 'price') {
        const ref = db.collection('hotelRates').doc(f.hotelId);
        const r = (await t.get(ref)).data();
        if (!r || withPrice({ x: r }, 'x', f.dish, f.amount).dishes[f.dishKey] !== r.dishes?.[f.dishKey]) return 'changed';
        t.set(ref, { ...withPrice({ x: r }, 'x', f.dish, f.oldAmount ?? null), updatedAt: now, updatedBy: 'telegram' });
      }
      t.update(snap.ref, { undone: true, undoneBy: by, undoneAt: now.toISOString() });
      return 'undone';
    }),

    keepQuestion: (q) => pending.doc('question').set(q),
    async takeQuestion(now) {
      const snap = await pending.doc('question').get();
      if (!snap.exists) return null;
      await snap.ref.delete();
      const q = snap.data();
      return now.getTime() - Date.parse(q.at) <= QUESTION_MS ? q : null;
    },

    /** The last few messages, so "and yesterday?" makes sense. Kept for half an hour. */
    async history(now) {
      const l = (await pending.doc('chat').get()).data()?.turns || [];
      return l.filter((t) => now.getTime() - Date.parse(t.at) <= 30 * 60 * 1000).slice(-6);
    },
    remember: (turns) => pending.doc('chat').set({ turns: turns.slice(-6) }),

    /** False when this was already done once. */
    once: (collection, id, now) => db.collection(collection).doc(String(id)).create({ at: now.toISOString() }).then(() => true, (e) => {
      if (e.code === 6 || /already exists/i.test(e.message)) return false;
      throw e;
    }),
    forget: (collection, id) => db.collection(collection).doc(String(id)).delete(),
  };
}
