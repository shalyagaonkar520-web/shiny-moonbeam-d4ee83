// Server copy of src/lib/minQuantity.ts (keep the two in step; tests/minQuantity.test.mjs checks they agree).
export const MOIDIN_ID_PREFIX = 'moidin-';
export const MOIDIN_HOTEL_ID = 'moidin_vadapav';
export const MOIDIN_MIN_QTY = 2;
export const MOIDIN_PLATE_PREFIX = 'moidin-mirchi-bajji-plate';

export function minQuantityFor(item) {
  // The Mirchi Bajji plate (10 pieces) is already a portion: 1 is enough.
  if (String(item?.id || '').startsWith(MOIDIN_PLATE_PREFIX)) return 1;
  if (item?.hotelId === MOIDIN_HOTEL_ID || String(item?.id || '').startsWith(MOIDIN_ID_PREFIX)) return MOIDIN_MIN_QTY;
  return 1;
}

export function belowMinimum(lines) {
  return lines.filter((l) => (Number(l.quantity) || 1) < minQuantityFor(l));
}
