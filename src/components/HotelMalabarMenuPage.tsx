import { HOTEL_MALABAR_MENU } from '../data/hotelMalabarMenu';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const SECTIONS: HotelSection[] = HOTEL_MALABAR_MENU.map((c) => ({
  title: c.title,
  items: c.items.map((item) => ({
    id: `malabar-${slug(item.name)}`,
    hotelId: 'malabar',
    name: item.name,
    price: item.price,
    image: item.image || '/hotel_malabar.webp',
    category: c.title,
    type: 'food' as const,
    isVeg: !!item.isVeg,
    description: item.note || `Hotel Malabar ${item.name}`,
    note: item.note,
  })),
}));

export default function HotelMalabarMenuPage() {
  useSEO(
    "Kaka's Hotel Malabar Menu - Authentic Coastal, Fish, Mutton & Chicken Cuisine",
    "Order from Kaka's Hotel Malabar Yellapur: Surumai Tawa Masala, Bangada Tawa Masala, Prawns Masala, Malabar Special Chicken & Mutton Masala, Egg curries & Paneer delicacies."
  );
  return <HotelMenu hotelId={'malabar'} name="Hotel Malabar" tagline="Coastal fish, prawns, chicken and mutton" sections={SECTIONS} />;
}
