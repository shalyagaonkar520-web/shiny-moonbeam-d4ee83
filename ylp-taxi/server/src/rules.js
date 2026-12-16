import { query } from './db.js';

// Location checks for the pickup OTP and for completing a ride. Admin-controlled.
const COLS = 'otp_near_required, otp_near_m, complete_near_required, complete_near_m, otp_required';
let current = { otp_near_required: true, otp_near_m: 500, complete_near_required: true, complete_near_m: 500, otp_required: false };
const norm = (r) => ({
  otp_near_required: !!r.otp_near_required, otp_near_m: Number(r.otp_near_m),
  complete_near_required: !!r.complete_near_required, complete_near_m: Number(r.complete_near_m),
  otp_required: !!r.otp_required,
});

export const rideRules = () => current;

export async function loadRules() {
  const { rows } = await query(`SELECT ${COLS} FROM ride_rules_settings ORDER BY id DESC LIMIT 1`);
  if (rows[0]) current = norm(rows[0]);
  return current;
}

export async function saveRules(r, userId) {
  const { rows } = await query(
    `INSERT INTO ride_rules_settings (${COLS}, updated_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, ${COLS}, created_at`,
    [r.otp_near_required, r.otp_near_m, r.complete_near_required, r.complete_near_m, r.otp_required ?? current.otp_required, userId]);
  current = norm(rows[0]);
  return { ...current, id: rows[0].id, created_at: rows[0].created_at };
}
