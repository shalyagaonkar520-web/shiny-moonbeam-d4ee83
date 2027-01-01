import { HOTEL_MUMTAZ_MENU } from '../data/hotelMumtazMenu';
import { PARTNER_HOTEL_PRODUCTS } from '../data/partnerHotelItems';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

// The same cart items as the home page. "Ask at counter" dishes have no price
// and cannot be ordered, so they are not in that list.
const DISHES = PARTNER_HOTEL_PRODUCTS.filter((p) => p.hotelId === 'mumtaz');
const SECTIONS: HotelSection[] = HOTEL_MUMTAZ_MENU.map((c) => ({ title: c.title, items: DISHES.filter((d) => d.category === c.title) }));

export default function HotelMumtazMenuPage() {
  useSEO(
    'Hotel Mumtaz Menu - Full Food Menu',
    'Browse the complete Hotel Mumtaz family restaurant menu — authentic biryani, starters, kababs, curries, desserts and drinks with full photos and prices.'
  );
  return <HotelMenu hotelId="mumtaz" name="Hotel Mumtaz" tagline="Biryani, kababs, curries and family meals" sections={SECTIONS} />;
}
