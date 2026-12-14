import { query } from './db.js';
export async function audit(req, action, targetType, targetId, details = {}) {
  await query('INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [req.user?.id ?? null, action, targetType ?? null, targetId == null ? null : String(targetId), JSON.stringify(details), req.ip || null]);
}
