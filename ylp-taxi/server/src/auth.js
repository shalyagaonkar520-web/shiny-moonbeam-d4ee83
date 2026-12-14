import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { parse as parseCookie } from 'cookie';
import { config } from './config.js';
import { query } from './db.js';
import { HttpError } from './util.js';

export const STAFF_COOKIE = 'ylp_staff';
export const CUSTOMER_COOKIE = 'ylp_cust';
const STAFF_TTL = 12 * 3600;            // seconds
const CUSTOMER_TTL = 60 * 24 * 3600;

export const hashPassword = (p) => bcrypt.hash(p, 12);
export const checkPassword = (p, h) => bcrypt.compare(p, h);

export function passwordProblem(p, email = '') {
  if (typeof p !== 'string' || p.length < 8) return 'Password must be at least 8 characters.';
  if (p.length > 128) return 'Password is too long.';
  if (email && p.toLowerCase() === email.toLowerCase()) return 'Password cannot be your email.';
  if (!/[a-zA-Z]/.test(p) || !/[0-9]/.test(p)) return 'Use letters and numbers in your password.';
  return null;
}

export function signStaff(user) {
  return jwt.sign({ uid: user.id, role: user.role, pv: user.must_change_password ? 0 : 1 }, config.jwtSecret, { expiresIn: STAFF_TTL });
}
export function signCustomer(c) {
  return jwt.sign({ cid: c.id, role: 'customer' }, config.jwtSecret, { expiresIn: CUSTOMER_TTL });
}
export function verifyToken(t) {
  try { return jwt.verify(t, config.jwtSecret); } catch { return null; }
}

function cookieOpts(maxAgeSec) {
  return { httpOnly: true, sameSite: 'lax', secure: config.isProd, path: '/', maxAge: maxAgeSec * 1000 };
}
export const setStaffCookie = (res, user) => res.cookie(STAFF_COOKIE, signStaff(user), cookieOpts(STAFF_TTL));
export const clearStaffCookie = (res) => res.clearCookie(STAFF_COOKIE, { path: '/' });
export const setCustomerCookie = (res, c) => res.cookie(CUSTOMER_COOKIE, signCustomer(c), cookieOpts(CUSTOMER_TTL));

export function readCookies(headerValue) {
  return headerValue ? parseCookie(headerValue) : {};
}

/** Attach req.staff / req.customer when a valid cookie is present. */
export function identify(req, _res, next) {
  const cookies = readCookies(req.headers.cookie);
  req.cookies = cookies;
  const s = cookies[STAFF_COOKIE] && verifyToken(cookies[STAFF_COOKIE]);
  if (s && (s.role === 'admin' || s.role === 'driver')) req.staffToken = s;
  const c = cookies[CUSTOMER_COOKIE] && verifyToken(cookies[CUSTOMER_COOKIE]);
  if (c && c.role === 'customer') req.customerToken = c;
  next();
}

/** Staff must be a live, active account of one of the given roles. Re-read from the DB each time. */
export function requireStaff(...roles) {
  return async (req, _res, next) => {
    try {
      if (!req.staffToken) throw new HttpError(401, 'Please log in.', 'auth');
      const { rows } = await query(
        `SELECT u.*, d.id AS driver_id FROM users u LEFT JOIN drivers d ON d.user_id = u.id WHERE u.id = $1`,
        [req.staffToken.uid]
      );
      const u = rows[0];
      if (!u || !u.active) throw new HttpError(401, 'Account is not active.', 'auth');
      if (roles.length && !roles.includes(u.role)) throw new HttpError(403, 'Not allowed.', 'forbidden');
      req.user = u;
      next();
    } catch (e) { next(e); }
  };
}

/** Same, but a first-login account must have changed its password before doing anything else. */
export function requireReady(...roles) {
  const base = requireStaff(...roles);
  return (req, res, next) => base(req, res, (err) => {
    if (err) return next(err);
    if (req.user.must_change_password) return next(new HttpError(403, 'Please change your password first.', 'must_change_password'));
    next();
  });
}

export async function requireCustomer(req, _res, next) {
  try {
    if (!req.customerToken) throw new HttpError(401, 'Please enter your name and phone first.', 'no_customer');
    const { rows } = await query('SELECT * FROM customers WHERE id = $1', [req.customerToken.cid]);
    if (!rows[0]) throw new HttpError(401, 'Please enter your name and phone first.', 'no_customer');
    req.customer = rows[0];
    next();
  } catch (e) { next(e); }
}

/** CSRF guard: a state-changing request must come from this site (or a configured origin). */
export function originGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // non-browser clients (curl, tests); cookies are SameSite=Lax anyway
  try {
    const o = new URL(origin);
    if (o.host === req.headers.host || config.allowedOrigins.includes(origin)) return next();
  } catch {}
  next(new HttpError(403, 'Origin not allowed.', 'origin'));
}
