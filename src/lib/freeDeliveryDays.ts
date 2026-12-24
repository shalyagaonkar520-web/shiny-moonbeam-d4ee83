// Delivery is free every Saturday and Sunday (India time), on top of any
// coupon, and on every day of the Christmas offer (24-31 Dec 2026). Days are
// worked out in IST explicitly, not from the phone's time zone. The server
// applies the same rules (api/_freeDeliveryDays.js), so a wrong phone clock
// cannot change what an order costs.

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const WEEKEND_FREE_DELIVERY_REASON = 'Weekend Free Delivery';
export const CHRISTMAS_FREE_DELIVERY_REASON = 'Christmas Free Delivery';

// From 24 Dec 2026 00:00 IST up to (not including) 1 Jan 2027 00:00 IST.
// The Christmas look (src/lib/christmas.ts) uses the same window, so the theme
// and the free delivery start and stop together, with no release needed.
export const CHRISTMAS_START_MS = Date.UTC(2026, 11, 24) - IST_OFFSET_MS;
export const CHRISTMAS_END_MS = Date.UTC(2027, 0, 1) - IST_OFFSET_MS;

/** 0 = Sunday ... 6 = Saturday, in IST. */
function istWeekday(now: Date): number {
  // 1 Jan 1970 (day 0 of the epoch) was a Thursday (4).
  return (Math.floor((now.getTime() + IST_OFFSET_MS) / DAY_MS) + 4) % 7;
}

export function isWeekendFreeDelivery(now: Date = new Date()): boolean {
  const d = istWeekday(now);
  return d === 6 || d === 0;
}

export function isChristmasSeason(now: Date = new Date()): boolean {
  const t = now.getTime();
  return t >= CHRISTMAS_START_MS && t < CHRISTMAS_END_MS;
}

/** Why delivery is free right now for everyone, or '' when it is charged. */
export function freeDeliveryReasonAt(now: Date = new Date()): string {
  if (isChristmasSeason(now)) return CHRISTMAS_FREE_DELIVERY_REASON;
  if (isWeekendFreeDelivery(now)) return WEEKEND_FREE_DELIVERY_REASON;
  return '';
}
