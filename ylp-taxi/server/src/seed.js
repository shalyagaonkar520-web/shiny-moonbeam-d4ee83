import { config } from './config.js';
import { query, tx } from './db.js';
import { hashPassword } from './auth.js';

async function ensureUser(db, { email, password, role, name }) {
  const e = email.trim().toLowerCase();
  const found = (await db.query('SELECT id FROM users WHERE email = $1', [e])).rows[0];
  if (found) return { id: found.id, created: false };
  const hash = await hashPassword(password);
  const u = (await db.query(
    `INSERT INTO users (email, password_hash, role, name, must_change_password) VALUES ($1,$2,$3,$4,TRUE) RETURNING id`,
    [e, hash, role, name])).rows[0];
  if (role === 'admin') await db.query('INSERT INTO admin_users (user_id) VALUES ($1)', [u.id]);
  if (role === 'driver') {
    const d = (await db.query('INSERT INTO drivers (user_id) VALUES ($1) RETURNING id', [u.id])).rows[0];
    await db.query(`INSERT INTO vehicles (driver_id, type, make_model, plate, color) VALUES ($1,'Car','','','')`, [d.id]);
  }
  return { id: u.id, created: true };
}

/**
 * Creates the first admin and driver from environment variables, once.
 * An account that already exists is never touched, so changed passwords stay changed.
 */
export async function seedBootstrap() {
  const b = config.bootstrap;
  const made = [];
  await tx(async (db) => {
    if (b.adminEmail && b.adminPassword) {
      const r = await ensureUser(db, { email: b.adminEmail, password: b.adminPassword, role: 'admin', name: 'Admin' });
      if (r.created) made.push('admin');
    }
    if (b.driverEmail && b.driverPassword) {
      const r = await ensureUser(db, { email: b.driverEmail, password: b.driverPassword, role: 'driver', name: 'Driver' });
      if (r.created) made.push('driver');
    }
  });
  return made;
}
