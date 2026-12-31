// Combo meals, cooked by Hotel Al Amin. Each name lists what is in the box, so
// every ticket (panel, Telegram, WhatsApp) tells the kitchen what to pack.
//
// `originalPrice` is the real total of the same dishes bought one by one, so
// the struck-through price is always true (tests/combos.test.mjs checks it).
// A combo with an extra that is not sold separately has none.
// What the hotel is paid per combo is in api/_alaminReport.js.

export interface Combo {
  /** Id suffix: home page `cb-1`, Al Amin menu `alamin-cb-1`. */
  key: string;
  name: string;
  price: number;
  originalPrice?: number;
  image: string;
  description: string;
  isVeg: boolean;
}

export const COMBO_CATEGORY = 'Combos';

/** Shown in the highlighted strip on the home page. */
export const FEATURED_COMBO_KEYS = ['cb-9', 'cb-10'];

export const COMBOS: Combo[] = [
  // Prices of these two are the owner's (31 Dec 2026), not cost + Rs 50.
  { key: 'cb-9', name: 'Combo: 2 Chicken Biryani Half + Chicken Kabab (6 Pcs)', price: 329, originalPrice: 377, image: '/chicken_kabab_half.webp', description: 'Two half chicken biryanis with six pieces of kabab.', isVeg: false },
  { key: 'cb-10', name: 'Combo: 2 Veg Biryani + Gobi Manchurian', price: 329, originalPrice: 387, image: '/gobi_manchurian.webp', description: 'Two veg biryanis with gobi manchurian.', isVeg: true },
  { key: 'cb-1', name: 'Combo: Chicken Biryani Full + Chicken Kabab (6 Pcs)', price: 280, originalPrice: 298, image: '/chicken_biryani_new.webp', description: 'A full chicken biryani with six pieces of kabab.', isVeg: false },
  { key: 'cb-2', name: 'Combo: 2 Chicken Biryani Full + Chicken Lollipop', price: 530, originalPrice: 567, image: '/chicken_lollipop.webp', description: 'Two full biryanis and a lollipop starter to share.', isVeg: false },
  { key: 'cb-3', name: 'Combo: Chicken Fried Rice + Chicken Manchurian', price: 390, originalPrice: 408, image: '/images/chicken-manchurian.webp', description: 'Fried rice with chicken manchurian.', isVeg: false },
  { key: 'cb-4', name: 'Combo: Veg Fried Rice + Gobi Manchurian', price: 230, originalPrice: 238, image: '/gobi_manchurian.webp', description: 'Veg fried rice with gobi manchurian.', isVeg: true },
  { key: 'cb-5', name: 'Combo: 3 Shawarma', price: 260, originalPrice: 297, image: '/shawarma_new.webp', description: 'Three shawarmas for the group.', isVeg: false },
  { key: 'cb-6', name: 'Combo: Palak Paneer + 4 Chapati + Masala Papad', price: 300, originalPrice: 318, image: '/palak_paneer.webp', description: 'Palak paneer with four chapatis and a masala papad.', isVeg: true },
  { key: 'cb-7', name: 'Combo: Egg Biryani + Masala Papad', price: 210, originalPrice: 218, image: '/egg_biryani.webp', description: 'Egg biryani with a masala papad.', isVeg: false },
  { key: 'cb-8', name: 'Combo: Kaju Masala + 2 Butter Roti + Small Sprite', price: 320, image: '/kaju_masala.webp', description: 'Kaju masala, two butter rotis and a small Sprite.', isVeg: true },
];
