// Moidin Vadapav - Hot Bajjis, Vadas & Samosa
//
// Prices are the shop's own price + MOIDIN_MARKUP (Rs 5) on every dish.
// Every dish must be ordered in at least MOIDIN_MIN_QUANTITY (2): the cart and
// the server both enforce it (src/lib/minQuantity.ts, api/_minQuantity.js).

export const MOIDIN_VADAPAV_HOTEL_ID = 'moidin_vadapav';
export const MOIDIN_VADAPAV_HOTEL_NAME = 'Moidin Vadapav';
export const MOIDIN_MARKUP = 5;
export const MOIDIN_MIN_QUANTITY = 2;

export interface MoidinVadapavMenuItem {
  name: string;
  price: number;
  note?: string;
  image?: string;
  isVeg: boolean;
}

export interface MoidinVadapavMenuCategory {
  title: string;
  items: MoidinVadapavMenuItem[];
}

// Shop prices as sent by the owner, before the markup.
const BASE: MoidinVadapavMenuCategory[] = [
  {
    title: 'Bajji, Vada & Snacks',
    items: [
      {
        name: 'Mirchi Bajji (Plate of 10)',
        price: 50,
        image: '/menu/moidin/mirchi-bajji.jpg',
        note: 'Crispy gram-flour battered chilli bajji, 10 pieces per plate',
        isVeg: true,
      },
      {
        name: 'Potato Bajji',
        price: 10,
        image: '/images/menu/veg-starter/aloo-pakoda.jpg',
        note: 'Golden fried spiced potato slices in crispy besan batter',
        isVeg: true,
      },
      {
        name: 'Dal Vada',
        price: 10,
        image: '/menu/moidin/dal-vada.jpg',
        note: 'Crunchy spiced chana dal fritter served hot',
        isVeg: true,
      },
      {
        name: 'Egg Bajji',
        price: 20,
        image: '/menu/moidin/egg-bajji.jpg',
        note: 'Boiled egg coated in spiced gram flour batter and fried crisp',
        isVeg: false,
      },
      {
        name: 'Samosa',
        price: 20,
        image: '/samosa.webp',
        note: 'Crispy golden triangular pastry filled with spiced potato masala',
        isVeg: true,
      },
      {
        name: 'Aloo Bonda',
        price: 10,
        image: '/menu/moidin/aloo-bonda.jpg',
        note: 'Spiced mashed potato ball dipped in besan batter and fried golden',
        isVeg: true,
      },
      {
        name: 'Uddina Vada',
        price: 10,
        image: '/images/menu/breakfast/vada-2-pcs.jpg',
        note: 'Classic crispy urad dal vada with soft fluffy centre',
        isVeg: true,
      },
      {
        name: 'Goli Bajji',
        price: 10,
        image: '/menu/moidin/goli-bajji.jpg',
        note: 'Soft and airy Mangalorean style goli bajji fritters',
        isVeg: true,
      },
    ],
  },
];

export const MOIDIN_VADAPAV_MENU: MoidinVadapavMenuCategory[] = BASE.map((c) => ({
  ...c,
  items: c.items.map((i) => ({ ...i, price: i.price + MOIDIN_MARKUP })),
}));
