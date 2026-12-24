// Applies what the Super Admin has published (see api/_admin/catalog.js) on
// top of the menus that ship inside the app.
//
// The built-in menus stay the starting point and the fallback: if the
// catalogue cannot be loaded, or `liveMenu` is off, customers see exactly the
// menu in the app. When it is on, a dish the owner priced in the panel takes
// that price, photo and description, and a dish that exists only in the panel
// is added to the list of partner dishes.
//
// Menus are plain arrays read at render time, so they are patched in place;
// every patched field remembers its original so a later catalogue (or the
// owner switching liveMenu off) puts it back.

import { MENU_ITEMS } from '../data/menuItems';
import { HOTEL_AL_AMIN_MENU } from '../data/hotelAlAminMenu';
import { HOTEL_COASTAL_CROWN_MENU } from '../data/hotelCoastalCrownMenu';
import { HOTEL_MALABAR_MENU } from '../data/hotelMalabarMenu';
import { HOTEL_MUMTAZ_MENU } from '../data/hotelMumtazMenu';
import { HOTEL_SANKALPA_MENU } from '../data/hotelSankalpaMenu';
import { ALAMEEN_VEG_CAFE_MENU } from '../data/alameenVegCafeMenu';
import { MOIDIN_VADAPAV_MENU } from '../data/moidinVadapavMenu';
import { CHETANA_MENU } from '../data/chetanaMenu';
import { MOMS_MAGIC_KITCHEN_MENU, MOMS_MAGIC_KITCHEN_MENU_WITH_HALVES } from '../data/momsMagicKitchenMenu';
import { PARTNER_HOTEL_PRODUCTS, type PartnerHotelProduct } from '../data/partnerHotelItems';
import { menuItemId } from './dishAvailability';

export interface LiveItem {
  id: string;
  hotelId?: string;
  name: string;
  price?: number;
  salePrice?: number;
  image?: string;
  description?: string;
  category?: string;
  isVeg?: boolean;
  priced?: boolean;
}

/** The app's hotel ids that the panel spells differently. */
const PANEL_ID: Record<string, string> = { moms_magic_kitchen: 'moms-magic', mintoo: 'moms-magic' };
const APP_ID: Record<string, string> = { 'moms-magic': 'moms_magic_kitchen' };
export const toPanelHotelId = (id?: string) => PANEL_ID[id || ''] || id || 'al_amin';

interface Original {
  price: number;
  originalPrice?: number;
  image?: string;
  description?: string;
}

const touched = new Map<any, Original>();
let added: PartnerHotelProduct[] = [];

/** [data, hotel id used when a dish carries none] */
const ROOTS: Array<[any, string]> = [
  [MENU_ITEMS, 'al_amin'],
  [HOTEL_AL_AMIN_MENU, 'al_amin'],
  [HOTEL_COASTAL_CROWN_MENU, 'coastal_crown'],
  [HOTEL_MALABAR_MENU, 'malabar'],
  [HOTEL_MUMTAZ_MENU, 'mumtaz'],
  [HOTEL_SANKALPA_MENU, 'sankalpa'],
  [ALAMEEN_VEG_CAFE_MENU, 'alameen_veg_cafe'],
  [MOIDIN_VADAPAV_MENU, 'moidin_vadapav'],
  [CHETANA_MENU, 'chetana-masalapuri-center'],
  [MOMS_MAGIC_KITCHEN_MENU, 'moms-magic'],
  [MOMS_MAGIC_KITCHEN_MENU_WITH_HALVES, 'moms-magic'],
  [PARTNER_HOTEL_PRODUCTS, 'al_amin'],
];

/** Calls fn for every dish (an object with a name and a numeric price). */
function walk(node: any, hotel: string, fn: (dish: any, hotel: string) => void, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 4) return;
  if (Array.isArray(node)) {
    for (const n of node) walk(n, hotel, fn, depth + 1);
    return;
  }
  if (typeof node.name === 'string' && typeof node.price === 'number') {
    fn(node, node.hotelId ? toPanelHotelId(node.hotelId) : hotel);
    return;
  }
  if (Array.isArray(node.items)) walk(node.items, hotel, fn, depth + 1);
}

function restore() {
  for (const [obj, o] of touched) {
    obj.price = o.price;
    if (o.originalPrice === undefined) delete obj.originalPrice;
    else obj.originalPrice = o.originalPrice;
    if (o.image !== undefined) obj.image = o.image;
    if (o.description !== undefined) obj.description = o.description;
  }
  touched.clear();
  if (added.length) {
    const gone = new Set(added);
    for (let i = PARTNER_HOTEL_PRODUCTS.length - 1; i >= 0; i--) if (gone.has(PARTNER_HOTEL_PRODUCTS[i])) PARTNER_HOTEL_PRODUCTS.splice(i, 1);
    added = [];
  }
}

const effectivePrice = (m: LiveItem): number | null => {
  if (typeof m.price !== 'number' || m.price < 0) return null;
  return typeof m.salePrice === 'number' && m.salePrice >= 0 && m.salePrice < m.price ? m.salePrice : m.price;
};

const validImage = (u?: string) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : undefined);

/** Patch the in-app menus. Returns true when anything differs from the app's own menu. */
export function applyLiveMenu(items: LiveItem[] | null | undefined, enabled: boolean): boolean {
  const hadChanges = touched.size > 0 || added.length > 0;
  restore();
  if (!enabled || !items || !items.length) return hadChanges;

  const byId = new Map<string, LiveItem>();
  for (const m of items) if (m && m.id) byId.set(m.id, m);

  const seen = new Set<string>();
  for (const [root, defaultHotel] of ROOTS) {
    walk(root, defaultHotel, (dish, hotel) => {
      const id = menuItemId(hotel, dish.name);
      seen.add(id);
      const m = byId.get(id);
      if (!m || touched.has(dish)) return;
      const price = m.priced ? effectivePrice(m) : null;
      const image = validImage(m.image);
      const description = m.description;
      if (price === null && !image && !description) return;
      touched.set(dish, { price: dish.price, originalPrice: dish.originalPrice, image: dish.image, description: dish.description });
      if (price !== null) {
        dish.price = price;
        if (typeof m.price === 'number' && price < m.price) dish.originalPrice = m.price;
      }
      if (image) dish.image = image;
      if (description) dish.description = description;
    });
  }

  // Dishes that exist only in the panel: listed under their restaurant when
  // the app already knows that restaurant (it supplies the name and page).
  for (const m of items) {
    if (!m.id || seen.has(m.id) || !m.id.includes('__') || !m.hotelId || !m.name) continue;
    const price = effectivePrice(m);
    if (price === null || m.price === undefined) continue;
    const appHotel = APP_ID[m.hotelId] || m.hotelId;
    const sibling = PARTNER_HOTEL_PRODUCTS.find((p) => p.hotelId === appHotel && !added.includes(p));
    if (!sibling) continue;
    const dish: PartnerHotelProduct = {
      ...sibling,
      id: m.id,
      name: m.name,
      price,
      originalPrice: price < m.price ? m.price : undefined,
      image: validImage(m.image) || sibling.image,
      description: m.description || '',
      category: m.category || sibling.category,
      isVeg: m.isVeg ?? true,
      rating: undefined,
      isTopPick: false,
      royalHighlight: false,
    };
    PARTNER_HOTEL_PRODUCTS.push(dish);
    added.push(dish);
  }
  return touched.size > 0 || added.length > 0 || hadChanges;
}

/** The price the panel set for a cart line, or null to leave it alone. */
export function livePriceFor(items: LiveItem[] | null | undefined, enabled: boolean, line: { id?: string; hotelId?: string; name: string }): number | null {
  if (!enabled || !items) return null;
  const m = items.find((x) => x.id === menuItemId(toPanelHotelId(line.hotelId), line.name)) || (line.id ? items.find((x) => x.id === line.id) : undefined);
  if (!m || !m.priced) return null;
  return effectivePrice(m);
}
