import { query } from './db.js';
import { expireStale } from './rides.js';
import { emitTo } from './realtime.js';

/** Background housekeeping. Returns a stop function. */
export function startJobs() {
  const tick = async () => {
    try {
      await expireStale();
      // A driver whose phone has been silent for 10 minutes is no longer "online".
      const { rows } = await query(
        `UPDATE drivers SET is_online = FALSE, updated_at = now()
          WHERE is_online AND COALESCE(last_seen_at, to_timestamp(0)) < now() - interval '10 minutes'
            AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.driver_id = drivers.id AND b.status IN ('DRIVER_ACCEPTED','DRIVER_ARRIVING','PICKUP_OTP_VERIFIED','RIDE_IN_PROGRESS'))
        RETURNING id`);
      rows.forEach((r) => emitTo('admins', 'driver:status', { driver_id: r.id, online: false }));
      await query('DELETE FROM geo_cache WHERE expires_at < now() - interval \'1 day\'');
    } catch (e) { console.error('[jobs]', e.message); }
  };
  const t = setInterval(tick, 10_000);
  t.unref?.();
  return () => clearInterval(t);
}
