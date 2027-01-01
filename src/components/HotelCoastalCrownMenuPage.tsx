import { HOTEL_COASTAL_CROWN_MENU } from '../data/hotelCoastalCrownMenu';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const SECTIONS: HotelSection[] = HOTEL_COASTAL_CROWN_MENU.map((c) => ({
  title: c.title,
  items: c.items.map((item) => ({
    id: `coastal-${slug(item.name)}`,
    hotelId: 'coastal_crown',
    name: item.name,
    price: item.price,
    image: item.image || '/hotel_coastal_crown_dining.webp',
    category: c.title,
    type: 'food' as const,
    isVeg: !!item.isVeg,
    description: item.note || `Coastal Crown ${item.name}`,
    note: item.note,
  })),
}));

export default function HotelCoastalCrownMenuPage() {
  useSEO(
    'Coastal Crown Hotel Menu - Authentic Coastal & Tandoor Cuisine',
    'Browse Coastal Crown hotel menu: Kundapur Chicken, Neer Dosa, Kori Roti, Chicken & Mutton Main Course, Veg Dishes, Egg Curries and Biryani specials.'
  );
  return <HotelMenu hotelId={'coastal_crown'} name="Coastal Crown" tagline="Neer dosa, Kundapur chicken and tandoor" sections={SECTIONS} />;
}
