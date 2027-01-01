import { ALAMEEN_VEG_CAFE_HOTEL_ID, ALAMEEN_VEG_CAFE_HOTEL_NAME, ALAMEEN_VEG_CAFE_MENU } from '../data/alameenVegCafeMenu';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const SECTIONS: HotelSection[] = ALAMEEN_VEG_CAFE_MENU.map((c) => ({
  title: c.title,
  items: c.items.map((item) => ({
    id: `alameen-${slug(item.name)}`,
    hotelId: ALAMEEN_VEG_CAFE_HOTEL_ID,
    name: item.name,
    price: item.price,
    image: item.image || '/menu/vegcafe/cheese-burger.jpg',
    category: c.title,
    type: 'food' as const,
    isVeg: true,
    description: item.note || `${ALAMEEN_VEG_CAFE_HOTEL_NAME} ${item.name}`,
    note: item.note,
  })),
}));

export default function HotelAlameenVegCafeMenuPage() {
  useSEO(
    'Alameen Veg Cafe Menu - Pure Veg Burgers, Sandwiches & Ice Creams',
    'Order from Alameen Veg Cafe Yellapur: Aloo Tikka Burger, Paneer Tikka Burger, Cheese Grill Sandwich, Corn Cheese Sandwich, Gadbad Ice Cream, Fruit Salad with Ice Cream & DBC.'
  );
  return <HotelMenu hotelId={ALAMEEN_VEG_CAFE_HOTEL_ID} name={ALAMEEN_VEG_CAFE_HOTEL_NAME} tagline="Burgers, sandwiches and ice creams" sections={SECTIONS} photoCredits />;
}
