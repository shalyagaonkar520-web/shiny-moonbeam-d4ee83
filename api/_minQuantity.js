// Server copy of src/lib/minQuantity.ts (keep the two in step; tests/minQuantity.test.mjs checks they agree).
export const MOIDIN_ID_PREFIX = 'moidin-';
export const MOIDIN_HOTEL_ID = 'moidin_vadapav';
export const MOIDIN_MIN_QTY = 2;

export function minQuantityFor(item) {
  if (item?.hotelId === MOIDIN_HOTEL_ID || String(item?.id || '').startsWith(MOIDIN_ID_PREFIX)) return MOIDIN_MIN_QTY;
  return 1;
}

export function belowMinimum(lines) {
  return lines.filter((l) => (Number(l.quantity) || 1) < minQuantityFor(l));
}
