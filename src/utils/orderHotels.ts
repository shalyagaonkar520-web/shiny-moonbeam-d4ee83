import { HOTEL_AL_AMIN_MENU } from '../data/hotelAlAminMenu';

// Single source of truth for working out which partner hotel an order item came from.
//
// This used to be copy-pasted three times inside Checkout (WhatsApp message, Telegram
// message, saved order), which is how Hotel Sankalpa ended up missing from all of them.
// Add a new hotel here once and every order template picks it up.

export interface PartnerHotel {
  id: string;
  name: string;
  /** Prefix used when building cart item ids, e.g. `malabar-paneer-kadai`. */
  idPrefix: string;
  /** Extra text that may appear in an item's description. */
  descriptionMatch: string[];
}

export const PARTNER_HOTELS: PartnerHotel[] = [
  // Moms Magic Kitchen dispatches to the panel's existing "Mom's Magic Kitchen"
  // record (moms-magic): orders must name a hotel record that exists and is
  // accepting, or they are refused. Its dishes are still told apart by 'mmk-'.
  { id: 'moms-magic', name: 'Moms Magic Kitchen', idPrefix: 'mmk-', descriptionMatch: ['Moms Magic Kitchen'] },
  { id: 'mumtaz',        name: 'Hotel Mumtaz',   idPrefix: 'mumtaz-',   descriptionMatch: ['Hotel Mumtaz'] },
  { id: 'al_amin',       name: 'Hotel Al Amin',  idPrefix: 'alamin-',   descriptionMatch: ['Hotel Al Amin'] },
  { id: 'coastal_crown', name: 'Coastal Crown',  idPrefix: 'coastal-',  descriptionMatch: ['Coastal Crown'] },
  { id: 'malabar',       name: 'Hotel Malabar',  idPrefix: 'malabar-',  descriptionMatch: ["Hotel Malabar", "Kaka's Hotel Malabar"] },
  { id: 'sankalpa',      name: 'Hotel Sankalpa', idPrefix: 'sankalpa-', descriptionMatch: ['Hotel Sankalpa'] },
  // Chetana Masalapuri Center (src/data/chetanaMenu.ts): its orders need a
  // hotels/ record with this id in the panel, like any kitchen.
  { id: 'chetana-masalapuri-center', name: 'Chetana Masalapuri Center', idPrefix: 'chetana-', descriptionMatch: ['Chetana Masalapuri Center'] },
  { id: 'alameen_veg_cafe', name: 'Alameen Veg Cafe', idPrefix: 'alameen-', descriptionMatch: ['Alameen Veg Cafe'] },
  // Cakes carry hotelId 'dev-bakery' (src/data/partyItems.ts).
  { id: 'dev-bakery', name: 'Dev Bakery', idPrefix: 'dev-bakery-', descriptionMatch: ['Dev Bakery'] },
  { id: 'moidin_vadapav', name: 'Moidin Vadapav', idPrefix: 'moidin-', descriptionMatch: ['Moidin Vadapav'] },
];

type AnyItem = {
  id?: string;
  hotelId?: string | null;
  description?: string;
} | null | undefined;

/** Which partner hotel does this single cart item belong to? Null for Minto items. */
// The home page's own food menu (ids like ff-2, br-5, st-3) is Hotel Al Amin's
// menu: same dishes, same prices. Those dishes are cooked and dispatched by
// Al Amin, not by the Moms Magic Kitchen panel record. Same rule on the server
// (api/_pricing.js).
const GENERIC_FOOD_ID = /^(ff|rn|br|mt|st|vg|rt|sp|dr|ck|cb)-\d+$/;
const AL_AMIN_DISHES = new Set(
  HOTEL_AL_AMIN_MENU.flatMap((c) => c.items.map((i) => `${i.name.toLowerCase()}|${i.price}`))
);
function isAlAminTwin(item: AnyItem): boolean {
  return !!item?.id && GENERIC_FOOD_ID.test(item.id) && AL_AMIN_DISHES.has(`${String((item as any).name || '').toLowerCase()}|${(item as any).price}`);
}

export function getItemHotel(item: AnyItem): PartnerHotel | null {
  if (!item) return null;
  const direct = PARTNER_HOTELS.find(
    (h) =>
      item.hotelId === h.id ||
      item.id?.startsWith(h.idPrefix) ||
      (!!item.description && h.descriptionMatch.some((m) => item.description!.includes(m)))
  );
  if (direct) return direct;
  return isAlAminTwin(item) ? PARTNER_HOTELS.find((h) => h.id === 'al_amin') || null : null;
}

/** `" [Hotel Malabar]"` for a hotel item, or `""` for a Minto item. */
export function getItemHotelTag(item: AnyItem): string {
  const hotel = getItemHotel(item);
  return hotel ? ` [${hotel.name}]` : '';
}

/**
 * Every distinct partner hotel represented in a list of items, in menu order.
 * A cart can legitimately hold items from more than one hotel, so this returns
 * all of them rather than only the first match.
 */
export function getOrderHotels(items: AnyItem[]): PartnerHotel[] {
  const found = new Map<string, PartnerHotel>();
  for (const item of items || []) {
    const hotel = getItemHotel(item);
    if (hotel) found.set(hotel.id, hotel);
  }
  return PARTNER_HOTELS.filter((h) => found.has(h.id));
}

/**
 * Label for the order as a whole: a single hotel name, several joined with " + ",
 * or null when nothing in the order came from a partner hotel.
 */
export function getOrderHotelName(items: AnyItem[]): string | null {
  const hotels = getOrderHotels(items);
  if (hotels.length === 0) return null;
  return hotels.map((h) => h.name).join(' + ');
}

/** Primary hotel id stored on the order. Null when the order has no hotel items. */
export function getOrderHotelId(items: AnyItem[]): string | null {
  const hotels = getOrderHotels(items);
  return hotels.length > 0 ? hotels[0].id : null;
}

/**
 * Minto's own kitchen, treated as a hotel so that every order names a
 * real hotel record. JIS Kitchen dispatches these exactly like partner orders,
 * which keeps one code path instead of a special case for "our own" food.
 */
export const OWN_KITCHEN = {
  // Deliberately NOT renamed with the rest of the rebrand. This value is
  // written onto every order line as `hotelId` and read back by the super
  // admin panel, which is a separate app with its own deploy. Changing it here
  // alone would make new orders arrive with a kitchen the panel does not
  // recognise, while every order placed so far still says 'moms-magic'.
  // Flip it in both repos at once, or not at all; the name below is what
  // anyone actually sees.
  id: 'moms-magic',
  name: 'Minto Kitchen',
} as const;

export interface HotelOrderGroup {
  hotelId: string;
  hotelName: string;
  items: any[];
  /** Sum of this group's own line items, before any cart-wide fees. */
  subtotal: number;
}

/**
 * Splits a cart into one group per kitchen.
 *
 * A cart may legitimately mix hotels, and one order can only be dispatched to
 * one kitchen -- so checkout writes a separate order per group rather than
 * sending Mumtaz a ticket containing Sankalpa's food. Items with no partner
 * hotel fall into Minto's own kitchen.
 */
export function groupItemsByHotel(items: AnyItem[]): HotelOrderGroup[] {
  const groups = new Map<string, HotelOrderGroup>();

  for (const item of items || []) {
    if (!item) continue;
    const hotel = getItemHotel(item);
    const hotelId = hotel?.id ?? OWN_KITCHEN.id;
    const hotelName = hotel?.name ?? OWN_KITCHEN.name;

    if (!groups.has(hotelId)) {
      groups.set(hotelId, { hotelId, hotelName, items: [], subtotal: 0 });
    }
    const group = groups.get(hotelId)!;
    const anyItem = item as any;
    const qty = Number(anyItem.finalQuantity ?? anyItem.quantity ?? 1);
    group.items.push(item);
    group.subtotal += Number(anyItem.price || 0) * qty;
  }

  return Array.from(groups.values());
}
