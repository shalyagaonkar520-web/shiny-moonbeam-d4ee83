import { useMemo } from 'react';
import { MOMS_MAGIC_KITCHEN_MENU, MOMS_MAGIC_KITCHEN_MENU_WITH_HALVES, MOMS_MAGIC_KITCHEN_IMAGE } from '../data/momsMagicKitchenMenu';
import { useSystemStore } from '../store/systemStore';
import { useMmkOpen, MMK_OPENS_AT_LABEL } from '../lib/mmkHours';
import { useSEO } from '../utils/seo';
import HotelMenu, { type HotelSection } from './home/HotelMenu';

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const toSections = (menu: typeof MOMS_MAGIC_KITCHEN_MENU): HotelSection[] => menu.map((c) => ({
  title: c.title,
  items: c.items.map((item) => ({
    id: `mmk-${slug(item.name)}`,
    hotelId: 'moms_magic_kitchen',
    name: item.name,
    price: item.price,
    image: item.image || MOMS_MAGIC_KITCHEN_IMAGE,
    category: c.title,
    type: 'food' as const,
    isVeg: !!item.isVeg,
    description: `Moms Magic Kitchen ${item.name}`,
  })),
}));

export default function MomsMagicKitchenMenuPage() {
  useSEO(
    "Moms Magic Kitchen Menu - Fried Rice, Noodles & Chinese Specials",
    "Order from Moms Magic Kitchen, Yellapur: veg and non-veg fried rice, schezwan rice, noodles, manchurian, chilli chicken and Tripura rice."
  );
  // Opens at 2:30 PM IST; flips by itself at that moment.
  const mmkOpen = useMmkOpen();
  // Half portions appear only while the admin switch is on (off by default).
  const halvesOn = useSystemStore((s) => s.settings.mmkHalfPortions === true);
  const sections = useMemo(() => toSections(halvesOn ? MOMS_MAGIC_KITCHEN_MENU_WITH_HALVES : MOMS_MAGIC_KITCHEN_MENU), [halvesOn]);
  return (
    <HotelMenu
      hotelId="moms_magic_kitchen"
      name="Moms Magic Kitchen"
      tagline="Fried rice, noodles and Chinese"
      sections={sections}
      notYet={mmkOpen ? undefined : `Opens at ${MMK_OPENS_AT_LABEL}. Look around now, order then.`}
    />
  );
}
