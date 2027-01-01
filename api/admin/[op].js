// /api/admin/refund, /api/admin/health, /api/admin/set-password and
// /api/admin/catalog (public, cached), served
// by one function.
//
// Vercel's Hobby plan allows 12 functions and the site already had 11, so
// the Super Admin's two endpoints share this one. The handlers themselves
// live in api/_admin/ (underscore folders are not deployed as functions).

import refund from '../_admin/refund.js';
import health from '../_admin/health.js';
import setPassword from '../_admin/set-password.js';
import telegram from '../_admin/telegram.js';
import dailyReport from '../_admin/daily-report.js';
import catalog from '../_admin/catalog.js';
import { panelCors } from '../_staffAuth.js';

const HANDLERS = { refund, health, 'set-password': setPassword, telegram, 'daily-report': dailyReport, catalog };

export default async function handler(req, res) {
  const op = HANDLERS[String(req.query?.op || '')];
  if (!op) {
    if (panelCors(req, res)) return;
    return res.status(404).json({ error: 'Unknown admin endpoint.' });
  }
  return op(req, res);
}
