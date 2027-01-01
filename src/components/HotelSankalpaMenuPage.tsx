import { HOTEL_SANKALPA_MENU } from '../data/hotelSankalpaMenu';
import { SANKALPA_FALLBACK_IMAGE } from '../data/sankalpaMenuImages';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const SECTIONS: HotelSection[] = HOTEL_SANKALPA_MENU.map((c) => ({
  title: c.title,
  items: c.items.map((item) => ({
    id: `sankalpa-${slug(item.name)}`,
    hotelId: 'sankalpa',
    name: item.name,
    price: item.price,
    image: item.image || SANKALPA_FALLBACK_IMAGE,
    category: c.title,
    type: 'food' as const,
    isVeg: true,
    description: item.note || `Hotel Sankalpa ${item.name}`,
    note: item.note,
  })),
}));

export default function HotelSankalpaMenuPage() {
  useSEO(
    'Hotel Sankalpa Menu - Pure Veg Heritage Feasts, Dosa, Thali & North Indian',
    'Order from Hotel Sankalpa: paneer and mushroom main course, veg starters, dosa, South Indian breakfast, tandoori breads, daal, rice, soups and thalis. 100% pure vegetarian.'
  );
  return <HotelMenu hotelId={'sankalpa'} name="Hotel Sankalpa" tagline="Dosa, thali, paneer and North Indian" sections={SECTIONS} />;
}
