// Server copy of src/lib/freeDeliveryDays.ts: delivery is free every Saturday
// and Sunday, every day 24-30 Dec 2026, and every day from 1 Jan 2027 while
// its panel switch is on, India time. tests/freeDelivery.test.mjs checks both agree.

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const WEEKEND_FREE_DELIVERY_REASON = 'Weekend Free Delivery';
export const CHRISTMAS_FREE_DELIVERY_REASON = 'Christmas Free Delivery';

// Free delivery every day from 24 Dec to 30 Dec 2026 (IST), ending at
// 31 Dec 00:00 IST.
export const FREE_OFFER_START_MS = Date.UTC(2026, 11, 24) - IST_OFFSET_MS;
export const FREE_OFFER_END_MS = Date.UTC(2026, 11, 31) - IST_OFFSET_MS;

// From 1 Jan 2027 (IST) the owner switches free delivery on and off in the
// Minto panel (system/settings: freeDeliveryEveryDay, freeDeliveryWeekends).
// A switch that was never touched counts as on. Keep in step with
// src/lib/freeDeliveryDays.ts.
export const EVERY_DAY_START_MS = Date.UTC(2027, 0, 1) - IST_OFFSET_MS;
export const EVERY_DAY_FREE_DELIVERY_REASON = 'Free Delivery Offer';

export function isWeekendFreeDelivery(now = new Date()) {
  const d = (Math.floor((now.getTime() + IST_OFFSET_MS) / DAY_MS) + 4) % 7; // 0 = Sunday
  return d === 6 || d === 0;
}

export function isFreeDeliveryOffer(now = new Date()) {
  const t = now.getTime();
  return t >= FREE_OFFER_START_MS && t < FREE_OFFER_END_MS;
}

export function freeDeliveryReasonAt(now = new Date(), switches = null) {
  if (isFreeDeliveryOffer(now)) return CHRISTMAS_FREE_DELIVERY_REASON;
  if (now.getTime() >= EVERY_DAY_START_MS && switches?.freeDeliveryEveryDay !== false) return EVERY_DAY_FREE_DELIVERY_REASON;
  if (isWeekendFreeDelivery(now) && switches?.freeDeliveryWeekends !== false) return WEEKEND_FREE_DELIVERY_REASON;
  return '';
}
