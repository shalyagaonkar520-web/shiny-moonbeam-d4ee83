// Dishes that can only be ordered in a minimum number. Today: every dish at
// Moidin Vadapav must be ordered 2 or more at a time. The cart enforces it as
// items are added and removed; Checkout and the server (api/_minQuantity.js,
// the same table) refuse an order that breaks it.

export const MOIDIN_ID_PREFIX = 'moidin-';
export const MOIDIN_HOTEL_ID = 'moidin_vadapav';
export const MOIDIN_MIN_QTY = 2;

type Line = { id?: string; hotelId?: string };

/** The least a customer may order of this dish (1 = no minimum). */
export function minQuantityFor(item: Line): number {
  if (item?.hotelId === MOIDIN_HOTEL_ID || String(item?.id || '').startsWith(MOIDIN_ID_PREFIX)) return MOIDIN_MIN_QTY;
  return 1;
}

/** Lines of an order that are below their minimum. */
export function belowMinimum<T extends Line & { quantity?: number; name?: string }>(lines: T[]): T[] {
  return lines.filter((l) => (Number(l.quantity) || 1) < minQuantityFor(l));
}

export const minQuantityMessage = (names: string[]) =>
  `${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}: Moidin Vadapav dishes must be ordered 2 or more at a time. Add one more, or remove them.`;
