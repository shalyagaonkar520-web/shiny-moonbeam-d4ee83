import { HOTEL_AL_AMIN_MENU } from '../data/hotelAlAminMenu';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

const SECTIONS: HotelSection[] = HOTEL_AL_AMIN_MENU.map((c) => ({
  title: c.title,
  items: c.items.map((item) => ({
    id: item.id,
    hotelId: 'al_amin',
    name: item.name,
    price: item.price,
    ...(item.originalPrice ? { originalPrice: item.originalPrice } : {}),
    image: item.image,
    category: c.title,
    type: 'food' as const,
    isVeg: item.isVeg,
    description: item.description || `Hotel Al Amin signature ${item.name}`,
  })),
}));

export default function HotelAlAminMenuPage() {
  useSEO(
    'Hotel Al Amin Menu - Kebabs, Rolls & Shawarma',
    'Browse the complete Hotel Al Amin menu — Shawarma, Rolls, Biryani, Kebabs, Starters, Drinks & Desserts with full photos and quick delivery.'
  );
  return <HotelMenu hotelId="al_amin" name="Hotel Al Amin" tagline="Kebabs, rolls, shawarma and biryani" sections={SECTIONS} />;
}
