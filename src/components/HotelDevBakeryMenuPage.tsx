import { DEV_BAKERY_HOTEL_ID, DEV_BAKERY_HOTEL_NAME, ICE_CAKES, NORMAL_CAKES, PARTY_ITEMS, SNACKS } from '../data/partyItems';
import { Product } from '../types';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelDish, type HotelSection } from './home/HotelMenu';

const byPrice = (items: Product[]) => [...items].sort((a, b) => a.price - b.price) as HotelDish[];

// Regular cakes first, then ice cakes; each section from the lowest price up.
const SECTIONS: HotelSection[] = [
  { title: 'Regular cakes', items: byPrice(NORMAL_CAKES) },
  { title: 'Ice cakes', items: byPrice(ICE_CAKES) },
  { title: 'Party items', items: byPrice(PARTY_ITEMS) },
  { title: 'Party snacks', items: byPrice(SNACKS) },
];

export default function HotelDevBakeryMenuPage() {
  useSEO('Dev Bakery Cakes in Yellapur - New Year Offer', 'Order cakes, party items and party snacks from Dev Bakery, Yellapur. New Year special price on every cake.');
  return (
    <HotelMenu hotelId={DEV_BAKERY_HOTEL_ID} name={DEV_BAKERY_HOTEL_NAME} tagline="Cakes, party items and snacks" sections={SECTIONS}>
      <p className="mt-5 rounded-3xl bg-[#ffe500] text-gray-950 px-5 py-4 text-base font-black leading-snug">New Year special price on every cake, already applied.</p>
    </HotelMenu>
  );
}
