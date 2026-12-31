import { Product } from '../types';

// New Year offer (31 Dec 2026): Rs 21 off every cake. `originalPrice` is the price
// charged before the offer and is shown struck through. To end the offer, put
// originalPrice back into price here and in menuItems.ts / hotelAlAminMenu.ts.
//
// Cakes, party items and puffs are sold by Dev Bakery. The id is what the panel makes from the name
// "Dev Bakery"; its hotels/ record must exist and be accepting orders.
export const DEV_BAKERY_HOTEL_ID = 'dev-bakery';
export const DEV_BAKERY_HOTEL_NAME = 'Dev Bakery';

export const ICE_CAKES: Product[] = [
  // Half Kg (0.5kg)
  { id: 'ice-cake-1-05', name: 'Butterscotch Cake (0.5kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 359, originalPrice: 380, category: 'Ice Cakes', type: 'food', image: '/butterscotch_cake.webp', description: 'Premium butterscotch ice cream cake.', isVeg: true, isTopPick: true },
  { id: 'ice-cake-2-05', name: 'Red Velvet Cake (0.5kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 359, originalPrice: 380, category: 'Ice Cakes', type: 'food', image: '/red_velvet_cake.webp', description: 'Luxurious red velvet ice cream cake.', isVeg: true, isTopPick: true },
  { id: 'ice-cake-3-05', name: 'Strawberry Cake (0.5kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 359, originalPrice: 380, category: 'Ice Cakes', type: 'food', image: '/strawberry_cake.webp', description: 'Fresh strawberry delight.', isVeg: true },
  { id: 'ice-cake-4-05', name: 'Mango Cake (0.5kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 359, originalPrice: 380, category: 'Ice Cakes', type: 'food', image: '/mango_shake_user.webp', description: 'Tropical mango perfection.', isVeg: true },
  { id: 'ice-cake-5-05', name: 'Kiwi Cake (0.5kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 359, originalPrice: 380, category: 'Ice Cakes', type: 'food', image: '/kiwi_cake.webp', description: 'Tangy and sweet kiwi ice cake.', isVeg: true },

  // 1 Kg (1kg)
  { id: 'ice-cake-1-1', name: 'Butterscotch Cake (1kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 659, originalPrice: 680, category: 'Ice Cakes', type: 'food', image: '/butterscotch_cake.webp', description: 'Premium butterscotch ice cream cake.', isVeg: true, isTopPick: true },
  { id: 'ice-cake-2-1', name: 'Red Velvet Cake (1kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 659, originalPrice: 680, category: 'Ice Cakes', type: 'food', image: '/red_velvet_cake.webp', description: 'Luxurious red velvet ice cream cake.', isVeg: true, isTopPick: true },
  { id: 'ice-cake-3-1', name: 'Strawberry Cake (1kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 659, originalPrice: 680, category: 'Ice Cakes', type: 'food', image: '/strawberry_cake.webp', description: 'Fresh strawberry delight.', isVeg: true },
  { id: 'ice-cake-4-1', name: 'Mango Cake (1kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 659, originalPrice: 680, category: 'Ice Cakes', type: 'food', image: '/mango_shake_user.webp', description: 'Tropical mango perfection.', isVeg: true },
  { id: 'ice-cake-5-1', name: 'Kiwi Cake (1kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 659, originalPrice: 680, category: 'Ice Cakes', type: 'food', image: '/kiwi_cake.webp', description: 'Tangy and sweet kiwi ice cake.', isVeg: true },
];

export const NORMAL_CAKES: Product[] = [
  // Half Kg (0.5kg)
  { id: 'cake-2-05', name: 'Chocolate Cake (0.5kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 179, originalPrice: 200, category: 'Normal Cakes', type: 'food', image: '/black_forest_cake.webp', description: 'Rich chocolate truffle cake.', isVeg: true },
  { id: 'cake-3-05', name: 'Mango Cake (0.5kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 179, originalPrice: 200, category: 'Normal Cakes', type: 'food', image: '/mango_shake_user.webp', description: 'Delightful tropical mango cake.', isVeg: true },

  // 1 Kg (1kg)
  { id: 'cake-2-1', name: 'Chocolate Cake (1kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 379, originalPrice: 400, category: 'Normal Cakes', type: 'food', image: '/black_forest_cake.webp', description: 'Rich chocolate truffle cake.', isVeg: true },
  { id: 'cake-3-1', name: 'Mango Cake (1kg)', hotelId: DEV_BAKERY_HOTEL_ID, price: 379, originalPrice: 400, category: 'Normal Cakes', type: 'food', image: '/mango_shake_user.webp', description: 'Delightful tropical mango cake.', isVeg: true },
];

export const PARTY_ITEMS: Product[] = [
  { id: 'party-1', name: 'Party Spray', hotelId: DEV_BAKERY_HOTEL_ID, price: 69, category: 'Party Items', type: 'food', image: '/party_spray.webp', description: 'Perfect for Birthday!', isVeg: true },
  { id: 'party-2', name: 'Party Popper', hotelId: DEV_BAKERY_HOTEL_ID, price: 99, category: 'Party Items', type: 'food', image: '/party_popper.webp', description: 'Perfect for Birthday!', isVeg: true },
  { id: 'party-3', name: 'Spark Candle', hotelId: DEV_BAKERY_HOTEL_ID, price: 25, category: 'Party Items', type: 'food', image: '/spark_candle.webp', description: 'Perfect for Birthday!', isVeg: true },
  { id: 'party-4', name: 'Party Cap', hotelId: DEV_BAKERY_HOTEL_ID, price: 20, category: 'Party Items', type: 'food', image: '/party_cap.webp', description: 'Perfect for Birthday!', isVeg: true },
  { id: 'party-5', name: '5 Balloons Pack', hotelId: DEV_BAKERY_HOTEL_ID, price: 20, category: 'Party Items', type: 'food', image: '/balloons_pack.webp', description: 'Perfect for Birthday!', isVeg: true },
];

export const SNACKS: Product[] = [
  { id: 'snack-1', name: 'Veg Puffs', hotelId: DEV_BAKERY_HOTEL_ID, price: 25, category: 'Snacks', type: 'food', image: '/veg_puff.webp', description: 'Crispy and hot veg puffs.', isVeg: true },
  { id: 'snack-2', name: 'Egg Puffs', hotelId: DEV_BAKERY_HOTEL_ID, price: 30, category: 'Snacks', type: 'food', image: '/egg_puff.webp', description: 'Delicious hot egg puffs.', isVeg: false },
];
