// App lock: when on, customers see "Coming soon". People with an ID/password made by the admin can still use it.
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { query } from './db.js';
import { HttpError } from './util.js';

export const ACCESS_COOKIE = 'ylp_access';
const ACCESS_TTL = 60 * 24 * 3600; // seconds

let locked = false;
export const appLocked = () => locked;

export async function loadLock() {
  const { rows } = await query('SELECT locked FROM app_lock_settings ORDER BY id DESC LIMIT 1');
  locked = !!rows[0]?.locked;
  return locked;
}
export async function saveLock(value, userId) {
  await query('INSERT INTO app_lock_settings (locked, updated_by) VALUES ($1, $2)', [!!value, userId]);
  locked = !!value;
  return locked;
}

export const signAccess = (u) => jwt.sign({ aid: u.id, role: 'access' }, config.jwtSecret, { expiresIn: ACCESS_TTL });
export const setAccessCookie = (res, u) =>
  res.cookie(ACCESS_COOKIE, signAccess(u), { httpOnly: true, sameSite: 'lax', secure: config.isProd, path: '/', maxAge: ACCESS_TTL * 1000 });
export const clearAccessCookie = (res) => res.clearCookie(ACCESS_COOKIE, { path: '/' });

/** True when this request may use the customer app right now. */
export async function hasAccess(req) {
  if (!locked) return true;
  if (req.staffToken?.role === 'admin') return true;
  const t = req.cookies?.[ACCESS_COOKIE];
  if (!t) return false;
  let p;
  try { p = jwt.verify(t, config.jwtSecret); } catch { return false; }
  if (p.role !== 'access') return false;
  const { rows } = await query('SELECT 1 FROM access_users WHERE id = $1 AND active', [p.aid]); // removed IDs stop working at once
  return rows.length > 0;
}

export async function requireAccess(req, _res, next) {
  try {
    if (await hasAccess(req)) return next();
    next(new HttpError(423, 'YLP TAXI is coming soon.', 'app_locked'));
  } catch (e) { next(e); }
}
