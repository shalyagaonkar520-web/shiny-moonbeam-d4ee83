import express from 'express';
import { config } from '../config.js';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { query } from '../db.js';
import { HttpError, wrap } from '../util.js';
import { requireCustomer, setCustomerCookie } from '../auth.js';
import { createBooking, cancelBooking, regenerateOtp, loadBooking, customerView, LIVE } from '../rides.js';

export const customerRouter = express.Router();

const sessionLimit = rateLimit({ windowMs: 15 * 60_000, limit: config.sessionRatePer15Min, standardHeaders: true, legacyHeaders: false });
const bookLimit = rateLimit({ windowMs: 10 * 60_000, limit: config.bookRatePer10Min, standardHeaders: true, legacyHeaders: false });

const phone = z.string().trim().transform((s) => s.replace(/[\s-]/g, '').replace(/^\+?91/, '')).refine((s) => /^[6-9]\d{9}$/.test(s), 'Enter a 10-digit mobile number.');
const sessionBody = z.object({ name: z.string().trim().min(2, 'Enter your name.').max(60), phone });

// No password: a customer is a name and a phone number, remembered by a cookie.
customerRouter.post('/session', sessionLimit, wrap(async (req, res) => {
  const b = sessionBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, b.error.issues[0].message);
  const { rows } = await query(
    `INSERT INTO customers (name, phone) VALUES ($1,$2)
     ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name, updated_at = now() RETURNING id, name, phone`,
    [b.data.name, b.data.phone]);
  setCustomerCookie(res, rows[0]);
  res.json({ customer: rows[0] });
}));

customerRouter.get('/me', requireCustomer, (req, res) => {
  res.json({ customer: { id: req.customer.id, name: req.customer.name, phone: req.customer.phone } });
});

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), address: z.string().trim().min(2).max(240) });
const bookBody = z.object({ pickup: point, drop: point.optional(), quick: z.boolean().optional(), expected_fare: z.number().nonnegative().optional() })
  .refine((b) => b.quick || b.drop, { message: 'drop required' });

customerRouter.post('/bookings', requireCustomer, bookLimit, wrap(async (req, res) => {
  const b = bookBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Choose a pickup and a destination, or book a quick ride.');
  const booking = await createBooking(req.customer, b.data);
  res.status(201).json({ booking: customerView(booking) });
}));

customerRouter.get('/bookings/active', requireCustomer, wrap(async (req, res) => {
  // The live ride, or the most recent one that ended in the last 15 minutes (so the result screen survives a reload).
  const { rows } = await query(
    `SELECT id FROM bookings WHERE customer_id = $1 AND (status = ANY($2) OR updated_at > now() - interval '15 minutes')
      ORDER BY (status = ANY($2)) DESC, created_at DESC LIMIT 1`, [req.customer.id, LIVE]);
  if (!rows[0]) return res.json({ booking: null });
  res.json({ booking: customerView(await loadBooking(rows[0].id)) });
}));

customerRouter.get('/bookings', requireCustomer, wrap(async (req, res) => {
  const { rows } = await query(
    `SELECT code, status, pickup_address, drop_address, fare, final_fare, created_at FROM bookings WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 30`, [req.customer.id]);
  res.json({ bookings: rows });
}));

async function mine(req) {
  const b = await loadBooking(req.params.id);
  if (!b || b.customer_id !== req.customer.id) throw new HttpError(404, 'Ride not found.');
  return b;
}
const uuid = z.string().uuid();
customerRouter.param('id', (req, _res, next, id) => (uuid.safeParse(id).success ? next() : next(new HttpError(404, 'Ride not found.'))));

customerRouter.get('/bookings/:id', requireCustomer, wrap(async (req, res) => {
  res.json({ booking: customerView(await mine(req)) });
}));

customerRouter.post('/bookings/:id/cancel', requireCustomer, wrap(async (req, res) => {
  await mine(req);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
  const b = await cancelBooking({ type: 'customer', id: req.customer.id }, req.params.id, reason);
  res.json({ booking: customerView(b) });
}));

customerRouter.post('/bookings/:id/otp/regenerate', requireCustomer, wrap(async (req, res) => {
  await mine(req);
  const b = await regenerateOtp(req.customer, req.params.id);
  res.json({ booking: customerView(b) });
}));
