// Server copy of src/lib/freeDeliveryDays.ts: delivery is free every Saturday
// and Sunday, and every day of the Christmas offer (24-31 Dec 2026), India
// time. tests/freeDelivery.test.mjs checks both agree.

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const WEEKEND_FREE_DELIVERY_REASON = 'Weekend Free Delivery';
export const CHRISTMAS_FREE_DELIVERY_REASON = 'Christmas Free Delivery';

export const CHRISTMAS_START_MS = Date.UTC(2026, 11, 24) - IST_OFFSET_MS;
export const CHRISTMAS_END_MS = Date.UTC(2027, 0, 1) - IST_OFFSET_MS;

export function isWeekendFreeDelivery(now = new Date()) {
  const d = (Math.floor((now.getTime() + IST_OFFSET_MS) / DAY_MS) + 4) % 7; // 0 = Sunday
  return d === 6 || d === 0;
}

export function isChristmasSeason(now = new Date()) {
  const t = now.getTime();
  return t >= CHRISTMAS_START_MS && t < CHRISTMAS_END_MS;
}

export function freeDeliveryReasonAt(now = new Date()) {
  if (isChristmasSeason(now)) return CHRISTMAS_FREE_DELIVERY_REASON;
  if (isWeekendFreeDelivery(now)) return WEEKEND_FREE_DELIVERY_REASON;
  return '';
}
