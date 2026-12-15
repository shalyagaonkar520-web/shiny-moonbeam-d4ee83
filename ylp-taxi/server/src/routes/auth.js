import express from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError, wrap } from '../util.js';
import { checkPassword, hashPassword, passwordProblem, setStaffCookie, clearStaffCookie, requireStaff } from '../auth.js';
import { audit } from '../audit.js';

export const authRouter = express.Router();

const loginLimit = rateLimit({ windowMs: 15 * 60_000, limit: config.loginRatePer15Min, standardHeaders: true, legacyHeaders: false });
const MAX_FAILS = 5, LOCK_MIN = 15;
// Compared against when the email is unknown, so timing does not reveal which emails exist.
const DUMMY = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7uDq1Ol3m8H4Y3KzF6y5uH5B0m1qk6i';

const publicUser = (u) => ({ id: u.id, email: u.email, role: u.role, name: u.name, phone: u.phone, must_change_password: u.must_change_password });

authRouter.post('/login', loginLimit, wrap(async (req, res) => {
  const b = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128), role: z.enum(['admin', 'driver']).optional() }).safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Enter your email and password.');
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [b.data.email]);
  const u = rows[0];
  if (u?.locked_until && new Date(u.locked_until) > new Date()) throw new HttpError(429, 'Too many wrong attempts. Try again in a few minutes.', 'locked');
  const ok = await checkPassword(b.data.password, u ? u.password_hash : DUMMY);
  const wrongPortal = u && b.data.role && u.role !== b.data.role;
  if (!u || !ok || !u.active || wrongPortal) {
    if (u && !ok) {
      const fails = u.failed_logins + 1;
      if (fails >= MAX_FAILS) await query("UPDATE users SET failed_logins = 0, locked_until = now() + ($2 || ' minutes')::interval WHERE id = $1", [u.id, String(LOCK_MIN)]);
      else await query('UPDATE users SET failed_logins = $2 WHERE id = $1', [u.id, fails]);
    }
    throw new HttpError(401, 'Wrong email or password.', 'bad_login');
  }
  await query('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
  setStaffCookie(res, u);
  res.json({ user: publicUser(u) });
}));

authRouter.post('/logout', (_req, res) => { clearStaffCookie(res); res.json({ ok: true }); });

authRouter.get('/me', requireStaff(), (req, res) => res.json({ user: publicUser(req.user) }));

authRouter.post('/change-password', requireStaff(), rateLimit({ windowMs: 15 * 60_000, limit: 10 }), wrap(async (req, res) => {
  const b = z.object({ current_password: z.string().min(1).max(128), new_password: z.string().max(128) }).safeParse(req.body);
  if (!b.success) throw new HttpError(400, 'Fill in both passwords.');
  if (!(await checkPassword(b.data.current_password, req.user.password_hash))) throw new HttpError(401, 'Current password is wrong.', 'bad_login');
  const problem = passwordProblem(b.data.new_password, req.user.email);
  if (problem) throw new HttpError(400, problem);
  if (b.data.new_password === b.data.current_password) throw new HttpError(400, 'Choose a different password from the old one.');
  const hash = await hashPassword(b.data.new_password);
  const { rows } = await query('UPDATE users SET password_hash = $2, must_change_password = FALSE, updated_at = now() WHERE id = $1 RETURNING *', [req.user.id, hash]);
  await audit(req, 'password.change', 'user', req.user.id);
  setStaffCookie(res, rows[0]);
  res.json({ user: publicUser(rows[0]) });
}));
