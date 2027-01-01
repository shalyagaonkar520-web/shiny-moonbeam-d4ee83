import { PARTNER_HOTEL_PRODUCTS } from '../data/partnerHotelItems';
import { CHETANA_HOTEL_ID, CHETANA_HOTEL_NAME } from '../data/chetanaMenu';
import { useChatsOpen, CHATS_OPENS_AT_LABEL } from '../lib/chatsHours';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

/**
 * Chetana Masalapuri Center: chaats and snacks, Yellapur. The dishes are the
 * same cart items as the home page's "Chats" category (same ids and prices),
 * so an order from here and from there are identical. Open from 4 PM daily.
 */
const SECTIONS: HotelSection[] = [
  { title: 'Chaats and snacks', items: PARTNER_HOTEL_PRODUCTS.filter((p) => p.hotelId === CHETANA_HOTEL_ID) },
];

export default function HotelChetanaMenuPage() {
  useSEO(
    'Chetana Masalapuri Center - Chaats, Pani Puri, Bhel Puri & Samosa in Yellapur',
    'Order from Chetana Masalapuri Center: bhel puri, pani puri, sev puri, dahi puri, masala puri, veg manchurian and masala samosa. 100% vegetarian. Open daily from 4 PM.'
  );
  const chatsOpen = useChatsOpen();
  return (
    <HotelMenu
      hotelId={CHETANA_HOTEL_ID}
      name={CHETANA_HOTEL_NAME}
      tagline="Pani puri, masala puri and hot snacks"
      sections={SECTIONS}
      hours={`Open now, daily from ${CHATS_OPENS_AT_LABEL} till midnight`}
      notYet={chatsOpen ? undefined : `Opens at ${CHATS_OPENS_AT_LABEL}. Look around now, order then.`}
    />
  );
}
