import { MOIDIN_VADAPAV_HOTEL_ID, MOIDIN_VADAPAV_HOTEL_NAME, MOIDIN_VADAPAV_MENU } from '../data/moidinVadapavMenu';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const SECTIONS: HotelSection[] = MOIDIN_VADAPAV_MENU.map((c) => ({
  title: c.title,
  items: c.items.map((item) => ({
    id: `moidin-${slug(item.name)}`,
    hotelId: MOIDIN_VADAPAV_HOTEL_ID,
    name: item.name,
    price: item.price,
    image: item.image || '/vada_pav.webp',
    category: c.title,
    type: 'food' as const,
    isVeg: !!item.isVeg,
    description: item.note || `${MOIDIN_VADAPAV_HOTEL_NAME} ${item.name}`,
    note: item.note,
  })),
}));

export default function HotelMoidinVadapavMenuPage() {
  useSEO(
    'Moidin Vadapav Menu - Hot Bajjis, Vadas, Samosa & Aloo Bonda',
    'Order from Moidin Vadapav Yellapur: Mirchi Bajji plate, Potato Bajji, Dal Vada, Egg Bajji, Samosa, Aloo Bonda, Uddin Vada and Goli Bajji.'
  );
  return <HotelMenu hotelId={MOIDIN_VADAPAV_HOTEL_ID} name={MOIDIN_VADAPAV_HOTEL_NAME} tagline="Hot bajjis, vadas and samosa" sections={SECTIONS} note="Order at least 2 of each dish. One is enough for the Mirchi Bajji plate." photoCredits />;
}
