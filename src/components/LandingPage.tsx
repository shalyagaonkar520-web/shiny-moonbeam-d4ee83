import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import LiveBanners from './LiveBanners';
import { useNavigate, useParams, Navigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, ChevronDown, X, ShoppingBag, Phone, HelpCircle, MessageCircle, ChevronLeft, ChevronRight, Navigation, SquareCheckBig, BadgePercent
} from 'lucide-react';
import { useMenuStore } from '../store/menuStore';
import { useCartStore } from '../store/cartStore';
import { useLiveHotelStore } from '../store/liveHotelStore';
import { useSystemStore } from '../store/systemStore';
import { useLocationStore } from '../store/locationStore';
import { useAuthStore } from '../store/authStore';
import AuthModal from './AuthModal';
import toast from 'react-hot-toast';
import { playSound, SOUNDS } from '../utils/audio';
import { useSEO } from '../utils/seo';
import DishImage from './DishImage';
import { PARTNER_HOTEL_PRODUCTS } from '../data/partnerHotelItems';
import AdUnit from './AdUnit';
import { MOIDIN_VADAPAV_MENU } from '../data/moidinVadapavMenu';
import { ALAMEEN_VEG_CAFE_MENU } from '../data/alameenVegCafeMenu';
import { useDishOrderable } from '../store/dishAvailabilityStore';
import { useMmkOpen, isMmkOpenNow, isMmkItem, MMK_CLOSED_MESSAGE, MMK_OPENS_AT_LABEL } from '../lib/mmkHours';
import { useChatsOpen, isChatsOpenNow, isChatsItem, CHATS_OPENS_AT_LABEL } from '../lib/chatsHours';
import YellapurChooser from './YellapurChooser';
import HomeHero from './home/HomeHero';
import Rail from './home/Rail';
import DishCard from './home/DishCard';
import FilterRow from './home/FilterRow';
import TopBar from './home/TopBar';
import HotelIcons from './home/HotelIcons';
import CategoryNames from './home/CategoryNames';
import CategoryCards, { type CategoryCard } from './home/CategoryCards';
import { HOTEL_COVERS } from '../data/hotelCovers';
import { pickHero } from '../data/heroes';
import { useLiveContentStore } from '../store/liveContentStore';
import { freeDeliveryReasonAt } from '../lib/freeDeliveryDays';
import { toPanelHotelId } from '../lib/liveMenuApply';
import { FOOD_CATEGORIES, inFoodCategory, byCategoryPrice, categoryFrom } from '../data/foodCategories';
import { FEATURED_COMBO_KEYS } from '../data/combos';

const ROTATING_SEARCH_PLACEHOLDERS = [
  'Search "Chicken Dum Biryani"',
  'Search "Shawarma"',
  'Search "Hotel Mumtaz"',
  'Search "Hotel Sankalpa"',
  'Search "Paneer Tikka"',
  'Search "Butter Naan"'
];

// Partner Hotels (Requested: Mumtaz, Mulbar, Sankalpa, Coastal Crown, Al Amin)
// Photo is empty placeholder until user provides reference photo!
/** The featured kitchen that carries the gold mark across the home screen. */
const GOLD_HOTEL_ID = 'moms_magic_kitchen';
const GOLD_BADGE = 'bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-amber-950';

const PARTNER_HOTELS_LIST = [
  {
    // Featured kitchen: always first, drawn with the gold mark.
    id: 'moms_magic_kitchen',
    name: "Moms Magic Kitchen",
    tagline: "Fried Rice, Noodles & Chinese",
    isOpen: true,
    badge: "Gold",
    image: HOTEL_COVERS['moms_magic_kitchen'],
    hasCustomPhoto: true
  },
  {
    id: 'sankalpa',
    name: "Hotel Sankalpa",
    tagline: "Pure Veg Heritage Feasts",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['sankalpa'],
    hasCustomPhoto: true
  },
  {
    id: 'mintoo',
    name: "Minto",
    tagline: "All Orders",
    isOpen: true,
    badge: "Open Now",
    image: "/logo-sm.webp",
    hasCustomPhoto: true
  },
  {
    id: 'mumtaz',
    name: "Hotel Mumtaz",
    tagline: "Multi-Cuisine & Biryani",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['mumtaz'],
    hasCustomPhoto: true
  },
  {
    id: 'malabar',
    name: "Hotel Malabar",
    tagline: "Coastal Fish & Multi-Cuisine",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['malabar'],
    hasCustomPhoto: true
  },
  {
    id: 'chetana-masalapuri-center',
    name: "Chetana Masalapuri Center",
    tagline: "Chaats & Snacks, from 4 PM",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['chetana-masalapuri-center'],
    hasCustomPhoto: true
  },
  {
    id: 'coastal_crown',
    name: "Coastal Crown",
    tagline: "Seafood & Tandoor Magic",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['coastal_crown'],
    hasCustomPhoto: true
  },
  {
    id: 'al_amin',
    name: "Hotel Al Amin",
    tagline: "Kebabs, Rolls & Shawarma",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['al_amin'],
    hasCustomPhoto: true
  },
  {
    id: 'alameen_veg_cafe',
    name: "Alameen Veg Cafe",
    tagline: "Burgers, Sandwiches & Ice Creams",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['alameen_veg_cafe'],
    hasCustomPhoto: true
  },
  {
    id: 'dev-bakery',
    name: "Dev Bakery",
    tagline: "Cakes & party items",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['dev-bakery'],
    hasCustomPhoto: true
  },
  {
    id: 'moidin_vadapav',
    name: "Moidin Vadapav",
    tagline: "Hot Bajjis, Vadas & Samosa",
    isOpen: true,
    badge: "View Menu",
    image: HOTEL_COVERS['moidin_vadapav'],
    hasCustomPhoto: true
  }
];

// Home row order (owner's choice, 2026-12-14; Dev Bakery put first for the New
// Year cake offer, 2026-12-31): these first, in this order,
// then the rest in the order they are listed above.
const HOTEL_ROW_FIRST = ['dev-bakery', 'moms_magic_kitchen', 'chetana-masalapuri-center', 'al_amin', 'alameen_veg_cafe', 'moidin_vadapav'];
const PARTNER_HOTELS = [...PARTNER_HOTELS_LIST].sort((a, b) => {
  const ia = HOTEL_ROW_FIRST.indexOf(a.id), ib = HOTEL_ROW_FIRST.indexOf(b.id);
  return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
});

// Lowest dish price of each new shop, read from its menu so the banner never goes stale.
const minPrice = (menu: { items: { price: number }[] }[]) => Math.min(...menu.flatMap((c) => c.items.map((i) => i.price)));
const NEW_SHOP_MIN = { moidin: minPrice(MOIDIN_VADAPAV_MENU), alameen: minPrice(ALAMEEN_VEG_CAFE_MENU) };

/** Wide cards between the shelves. */
const PROMOS = [
  { to: '/hotel-dev-bakery', title: 'New Year special price', line: 'On every cake at Dev Bakery', cta: 'See cakes', image: '/cut/cake.webp', cut: true, tone: 'bg-[#4a1526] text-white' },
  { to: '/hotel-moidin-vadapav', title: 'Moidin Vadapav', line: `Hot bajjis and vadas, from ₹${NEW_SHOP_MIN.moidin}`, cta: 'View menu', image: '/menu/moidin/goli-bajji.jpg', cut: false, tone: 'bg-[#ffe500] text-gray-950' },
  { to: '/hotel-alameen-veg-cafe', title: 'Alameen Veg Cafe', line: `Pure veg, from ₹${NEW_SHOP_MIN.alameen}`, cta: 'View menu', image: '/menu/vegcafe/gadbad-ice-cream.jpg', cut: false, tone: 'bg-[#ffd3e2] text-[#881337]' },
  { to: '/clean', title: 'MM Clean', line: 'Home cleaning, pay after the service', cta: 'Know more', image: '', cut: false, tone: 'bg-emerald-100 text-emerald-950' },
];

/** Shelves on the home page, in order. Names match the category cards. */
const HOME_SHELVES: { id: string; title: string; rows: 1 | 2 }[] = [
  { id: 'under149', title: 'Tasty picks under ₹149', rows: 2 },
  { id: 'combos', title: 'Combos', rows: 2 },
  { id: 'biryani', title: 'Biryani', rows: 2 },
  { id: 'cakes', title: 'Cakes and party items', rows: 2 },
  { id: 'rolls', title: 'Rolls, burgers and snacks', rows: 2 },
  { id: 'chinese', title: 'Chinese and starters', rows: 2 },
  { id: 'chats', title: 'Chaats', rows: 2 },
  { id: 'north_indian', title: 'North Indian', rows: 2 },
  { id: 'drinks', title: 'Drinks and shakes', rows: 2 },
];
const SHELF_SIZE = 14;
/** White card on the grey page. Rails bleed 20px, hence px-5. */
const CARD = 'bg-white rounded-[28px] px-5 py-5 shadow-[0_1px_3px_rgba(17,24,39,0.08)]';

/** Takes one dish from each kitchen (or category) in turn. The owner's featured combos stay first. */
function mixKitchens(items: any[], keyOf = (i: any) => i.hotelId || 'al_amin'): any[] {
  const featured = FEATURED_COMBO_KEYS.flatMap((key) => items.find((i) => i.id === key) ?? []);
  const groups = new Map<string, any[]>();
  for (const i of items) {
    if (featured.includes(i)) continue;
    const key = keyOf(i);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  }
  const lists = [...groups.values()];
  const out = [...featured];
  for (let n = 0; lists.some((l) => l.length > n); n++) for (const l of lists) if (l[n]) out.push(l[n]);
  return out;
}

// Where the home page was scrolled to when a category was opened, so Back
// returns to the same place.
let homeScroll = 0;

/** The home page, and at /category/<id> the page with every dish of one category. */
export default function LandingPage() {
  const { categoryId } = useParams();
  const category = FOOD_CATEGORIES.find((c) => c.id === categoryId);
  const onCategoryPage = categoryId !== undefined;
  useEffect(() => {
    if (onCategoryPage) { window.scrollTo({ top: 0, behavior: 'instant' }); return; }
    if (!homeScroll) return;
    window.scrollTo({ top: homeScroll, behavior: 'instant' });
    const t = window.setTimeout(() => { homeScroll = 0; }, 1000);
    return () => clearTimeout(t);
  }, [categoryId, onCategoryPage]);

  useSEO(
    category ? `${category.name} in Yellapur - order from Minto` :
    "Minto (formerly Moms Magic) - Food Delivery in Yellapur | Biryani, Chaats & More",
    "Minto, formerly Moms Magic: order Chicken Biryani, Shawarma, Chaats, Noodles, Veg Meals, Fast Food and Special Combo Offers from Minto. Fast food delivery in Yellapur, Dandeli and nearby areas. Free delivery on Saturday and Sunday."
  );

  const navigate = useNavigate();
  const addItem = useCartStore((s) => s.addItem);
  const settings = useSystemStore(state => state.settings);
  const { menuItems } = useMenuStore();
  const { deliveryLocation, openLocationPicker } = useLocationStore();
  const { user, profile } = useAuthStore();

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [priceSort, setPriceSort] = useState<'relevance' | 'low' | 'high'>('relevance');
  const [priceCap, setPriceCap] = useState<number | null>(null);
  const [combosOnly, setCombosOnly] = useState(false);
  const selectedMindCategory = category?.id ?? null;
  const cartCount = useCartStore((s) => s.items.reduce((n, i) => n + i.quantity, 0));
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('All');
  const [showHelpToOrder, setShowHelpToOrder] = useState(false);
  const bestsellersRef = useRef<HTMLDivElement>(null);
  const hotelsRef = useRef<HTMLDivElement>(null);
  const allDishesRef = useRef<HTMLElement>(null);
  // The home grid lists every hotel's menu (230+ dishes). Rendering them all at
  // once costs about 6,500 DOM nodes and made scrolling noticeably heavier on a
  // phone, so cards are appended a page at a time as the user reaches the end.
  const PAGE_SIZE = 40;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // Time lock restriction removed - store is always open
  const isClosed = false;

  // Rotating Search Placeholders
  useEffect(() => {
    const timer = setInterval(() => {
      setSearchIndex((prev) => (prev + 1) % ROTATING_SEARCH_PLACEHOLDERS.length);
    }, 3200);
    return () => clearInterval(timer);
  }, []);

  // Live availability from JIS Kitchen. A hotel deactivated there, or one
  // whose kitchen switched itself off, must close here too.
  const isHotelOpen = useLiveHotelStore((s) => s.isOpen);
  useEffect(() => useLiveHotelStore.getState().subscribe(), []);
  // Moms Magic Kitchen opens at 2:30 PM IST; its card shows closed until then.
  const mmkOpen = useMmkOpen();
  // "Live" = after 2:30 PM IST and switched on in the panel. Until then its
  // dishes are not suggested anywhere on this screen; other hotels' are.
  const mmkPanelOpen = useLiveHotelStore((s) => s.isOpen(GOLD_HOTEL_ID));
  const mmkLive = mmkOpen && mmkPanelOpen;
  // Chats (Chetana) take orders from 4 PM IST; before that, say so on their list.
  const chatsOpen = useChatsOpen();
  const chatsClosedBanner =
    !chatsOpen && (selectedMindCategory === 'chats' || selectedCategoryTab === 'Chats') ? (
      <div className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold px-4 py-2.5 mb-3">
        Chats open daily at {CHATS_OPENS_AT_LABEL}. You can browse now and order from {CHATS_OPENS_AT_LABEL}.
      </div>
    ) : null;

  const handleHotelClick = (hotel: typeof PARTNER_HOTELS[0]) => {
    if (hotel.id === 'dev-bakery') {
      // Browsable while closed: the page says so and ordering is off there.
      navigate('/hotel-dev-bakery');
      return;
    }
    if (!isHotelOpen(hotel.id)) {
      toast(hotel.name + ' is not taking orders right now.');
      return;
    }

    if (hotel.id === 'moms_magic_kitchen') {
      // Before 2:30 PM the menu can still be browsed; ordering is off there.
      if (!mmkOpen) toast(`${hotel.name}: ${MMK_CLOSED_MESSAGE}`, { id: 'mmk-closed' });
      navigate('/hotel-moms-magic-kitchen');
      return;
    }
    if (hotel.id === 'mumtaz') {
      navigate('/hotel-mumtaz');
      return;
    }
    if (hotel.id === 'al_amin') {
      navigate('/hotel-al-amin');
      return;
    }
    if (hotel.id === 'coastal_crown') {
      navigate('/hotel-coastal-crown');
      return;
    }
    if (hotel.id === 'malabar') {
      navigate('/hotel-malabar');
      return;
    }
    if (hotel.id === 'sankalpa') {
      navigate('/hotel-sankalpa');
      return;
    }
    if (hotel.id === 'chetana-masalapuri-center') {
      if (!chatsOpen) toast(`${hotel.name}: Closed – Opens at ${CHATS_OPENS_AT_LABEL}`, { id: 'chats-closed' });
      navigate('/hotel-chetana');
      return;
    }
    if (hotel.id === 'alameen_veg_cafe') {
      navigate('/hotel-alameen-veg-cafe');
      return;
    }
    if (hotel.id === 'moidin_vadapav') {
      navigate('/hotel-moidin-vadapav');
      return;
    }
    if (!hotel.isOpen) {
      playSound(SOUNDS.CLICK || SOUNDS.ADD_TO_CART);
      toast(`${hotel.name} is coming soon to Minto! 🔒 We are setting up their delicious menu.`, {
        icon: '⏳',
        style: {
          background: '#1e3a8a',
          color: '#ffffff',
          borderRadius: '16px',
          fontWeight: '700',
          padding: '14px 20px',
          boxShadow: '0 8px 30px rgba(30,58,138,0.3)'
        }
      });
      return;
    }
    // Minto is active, scroll to menu
    bestsellersRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // A stable function, so cards do not redraw each time the page does.
  const addRef = useCallback((product: any) => handleAddToCart(product), []); // eslint-disable-line react-hooks/exhaustive-deps
  const handleAddToCart = (product: any) => {
    if (isClosed) {
      toast.error('Ordering is currently closed! Please check operating hours.', {
        style: { background: '#1e293b', color: '#fff', border: '1px solid #ef4444' }
      });
      return;
    }
    // Presentation-only fields on partner hotel items must not reach the cart.
    const { hotelName, hotelPath, showHotelBadge, ...cartProduct } = product;
    // Moms Magic Kitchen before 2:30 PM IST: the cart refuses it and says why.
    if (isMmkItem(cartProduct) && !isMmkOpenNow()) { addItem(cartProduct); return; }
    // Chats before 4 PM IST: the cart refuses it and says why.
    if (isChatsItem(cartProduct) && !isChatsOpenNow()) { addItem(cartProduct); return; }
    playSound(SOUNDS.ADD_TO_CART);
    addItem(cartProduct);
    toast.success(`${product.name} added! 🍽️`, {
      style: {
        background: '#FFFFFF',
        color: '#111827',
        border: '1px solid rgba(225, 29, 72, 0.2)',
        borderRadius: '16px',
        padding: '12px 20px',
        fontWeight: '700',
        boxShadow: '0 8px 30px rgba(0,0,0,0.1)'
      },
      icon: '✨'
    });
  };

  // Products.
  // `menuItems` is Hotel Al Amin's menu, so it stays first and its cards carry
  // no hotel badge; PARTNER_HOTEL_PRODUCTS then adds Sankalpa followed by the
  // remaining hotels, each badged with the hotel that cooks it.
  // Dishes switched off in the panel are left out everywhere on this screen.
  const isOrderable = useDishOrderable();
  // A hotel switched off (or closed) in the panel disappears from every dish
  // list too, not just its card. `liveStatuses` is only here so this recomputes
  // the moment the panel flips a switch.
  const liveStatuses = useLiveHotelStore((s) => s.statuses);
  const allProducts = useMemo(
    () => {
      const partner = PARTNER_HOTEL_PRODUCTS.filter(
        (item) => isHotelOpen(item.hotelId) && isOrderable(item.hotelId, item.name) && (mmkLive || item.hotelId !== GOLD_HOTEL_ID)
      );
      return [
        ...partner.filter((item) => item.hotelId === GOLD_HOTEL_ID),
        ...menuItems.filter((item) => isHotelOpen('al_amin') && isOrderable('al_amin', item.name)),
        ...partner.filter((item) => item.hotelId !== GOLD_HOTEL_ID),
      ];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [menuItems, isOrderable, mmkLive, isHotelOpen, liveStatuses]
  );

  const CATEGORY_TABS = [
    'All',
    'Combos',
    'Chats',
    'Biryani',
    'Fast Food',
    'Starters',
    'Veg / Gravy',
    'Roti',
    'Burgers & Rolls',
    'Drinks',
    'Party Special'
  ];

  const searchTerms = useMemo(
    () => searchQuery.toLowerCase().split(/\s+/).filter((t) => t && t !== 'hotel'),
    [searchQuery]
  );
  const searchHaystack = (item: any) =>
    `${item.name} ${item.category || ''} ${item.description || ''} ${item.hotelName || ''}`.toLowerCase();

  const matchedProducts = useMemo(() => allProducts.filter(item => {
    // Diet filter (Veg / Non-Veg / All)
    if (dietFilter === 'veg' && !item.isVeg) return false;
    if (dietFilter === 'nonveg' && item.isVeg) return false;

    if (priceCap !== null && item.price > priceCap) return false;
    if (combosOnly && item.category !== 'Combos') return false;

    // Search query filter. Every word must appear somewhere in the dish name,
    // category, description or restaurant name, so "mumtaz biryani" and
    // "Hotel Sankalpa" (both suggested in the search box) find something.
    if (searchTerms.length) {
      const haystack = searchHaystack(item);
      if (!searchTerms.every((t) => haystack.includes(t))) return false;
    }

    // What's on your mind filter
    if (selectedMindCategory) {
      return inFoodCategory(selectedMindCategory, item);
    }

    // Category tab filter
    if (selectedCategoryTab !== 'All') {
      return item.category === selectedCategoryTab;
    }

    return true;
  }), [allProducts, dietFilter, priceCap, combosOnly, searchTerms, selectedMindCategory, selectedCategoryTab]);

  // Search puts dishes whose name matches first; price sort overrides that.
  // Inside a category the cheapest dish leads and combo offers come last.
  const filteredProducts = useMemo(() => {
    const nameRank = (item: any) => {
      if (!searchTerms.length) return 0;
      const name = item.name.toLowerCase();
      if (name.startsWith(searchTerms[0])) return 0;
      return searchTerms.every((t) => name.includes(t)) ? 1 : 2;
    };
    return priceSort === 'low' ? [...matchedProducts].sort((a, b) => a.price - b.price)
      : priceSort === 'high' ? [...matchedProducts].sort((a, b) => b.price - a.price)
      : searchTerms.length ? [...matchedProducts].sort((a, b) => nameRank(a) - nameRank(b))
      : selectedMindCategory ? [...matchedProducts].sort(byCategoryPrice(selectedMindCategory))
      : matchedProducts;
  }, [matchedProducts, priceSort, searchTerms, selectedMindCategory]);

  const visibleProducts = filteredProducts.slice(0, visibleCount);
  const hasMoreProducts = filteredProducts.length > visibleCount;

  // Any change of filter, tab or search starts the list again from the top.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchQuery, dietFilter, selectedMindCategory, selectedCategoryTab, priceSort, priceCap, combosOnly]);

  // Append the next page when the sentinel below the grid scrolls into view.
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasMoreProducts) return;
    // Very old browsers have no IntersectionObserver. Constructing one there
    // threw inside this effect, which unmounted the tree and left a blank page;
    // without it the "Show more dishes" button still reveals the rest.
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleCount((count) => count + PAGE_SIZE);
        }
      },
      { rootMargin: '600px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreProducts, visibleProducts.length]);

  // The header shows the address the way food apps do: the first part bold
  // ("Main Road") and the rest underneath in grey ("Yellapur, Karnataka").
  const addressParts = (deliveryLocation?.address || '')
    .split(',')
    .map((part: string) => part.trim())
    .filter(Boolean);
  const locationHeading = addressParts[0] || 'Set location';
  const locationDetail = addressParts.length > 1
    ? addressParts.slice(1).join(', ')
    : deliveryLocation ? 'Delivery location' : 'Choose where to deliver';

  const liveHeroes = useLiveContentStore((s) => s.catalog.heroes);
  const hero = useMemo(() => {
    const preview = new URLSearchParams(window.location.search).get('hero') || '';
    return pickHero(liveHeroes, Date.now(), preview);
  }, [liveHeroes]);
  const freeDelivery = !!freeDeliveryReasonAt(new Date(), settings);

  const lowest = (items: any[]) => (items.length ? Math.min(...items.map((i) => i.price)) : null);
  const dietProducts = useMemo(
    () => allProducts.filter((i) => (dietFilter === 'veg' ? i.isVeg : dietFilter === 'nonveg' ? !i.isVeg : true)),
    [allProducts, dietFilter]
  );
  const categoryCards: CategoryCard[] = useMemo(() => [
    { id: null, name: 'All', image: '/cut/samosa.webp', from: null },
    ...FOOD_CATEGORIES.map((c) => ({ ...c, from: categoryFrom(c.id, dietProducts) })),
  ], [dietProducts]);
  // Under ₹99 / ₹149 / ₹299 and the sort apply to every shelf and hotel on the page.
  const pickProducts = useMemo(() => {
    const list = priceCap === null ? dietProducts : dietProducts.filter((i) => i.price <= priceCap);
    return priceSort === 'low' ? [...list].sort((a, b) => a.price - b.price) : priceSort === 'high' ? [...list].sort((a, b) => b.price - a.price) : list;
  }, [dietProducts, priceCap, priceSort]);
  // One shelf per craving. Dishes from different kitchens are mixed, so the
  // first cards are not all from the same hotel.
  const arrange = (items: any[], keyOf?: (i: any) => string) => (priceSort === 'relevance' ? mixKitchens(items, keyOf) : items).slice(0, SHELF_SIZE);
  const shelves = useMemo(() => HOME_SHELVES.map((s) => ({
    ...s,
    title: s.id === 'under149' && priceCap === 99 ? 'Tasty picks under ₹99' : s.title,
    items: arrange(pickProducts.filter((i) => (s.id === 'under149' ? i.price <= 149 && i.price >= 40 && i.category !== 'Combos' : (s.id === 'combos' || i.category !== 'Combos') && inFoodCategory(s.id, i)))),
  })).filter((s) => s.items.length > 0), [pickProducts]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each open kitchen with its own dishes, cheapest first, combo offers last.
  const hotelDishes = useMemo(() => {
    const by = new Map<string, any[]>();
    for (const i of pickProducts) { const k = i.hotelId || 'al_amin'; by.set(k, [...(by.get(k) || []), i]); }
    return new Map([...by].map(([k, items]) => [k, { from: Math.min(...items.map((i) => i.price)), count: items.length, items: (priceSort === 'high' ? items : [...items].sort((a, b) => Number(a.category === 'Combos') - Number(b.category === 'Combos') || a.price - b.price)).slice(0, SHELF_SIZE) }]));
  }, [pickProducts]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollTo = (ref: { current: HTMLElement | null }) => window.setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  // Every category has its own page. From one category to the next the page is
  // replaced, so Back always leads home.
  const openCategory = (id: string | null) => {
    if (!onCategoryPage) homeScroll = window.scrollY;
    navigate(`/category/${id ?? 'all'}`, { replace: onCategoryPage });
  };
  const seeAll = (id: string) => {
    if (id === 'under149') {
      setPriceCap(priceCap === 99 ? 99 : 149);
      scrollTo(allDishesRef);
      return;
    }
    openCategory(id);
  };
  const heroWant = hero.link.startsWith('category:') ? hero.link.slice(9).trim().toLowerCase() : '';
  const heroCategory = heroWant ? FOOD_CATEGORIES.find((c) => c.id === heroWant || c.name.toLowerCase() === heroWant) : undefined;
  // "Biryani from ₹99" must be a biryani's price, not the cheapest dish in town.
  const heroFrom = heroCategory ? categoryFrom(heroCategory.id, dietProducts) : lowest(dietProducts.filter((i) => i.price >= 10));
  const pressHero = () => {
    const link = hero.link || '';
    if (heroCategory) { seeAll(heroCategory.id); return; }
    if (link.startsWith('restaurant:')) {
      const id = link.slice(11);
      const hotel = PARTNER_HOTELS.find((h) => h.id === id || toPanelHotelId(h.id) === id);
      if (hotel) { handleHotelClick(hotel); return; }
    }
    if (link.startsWith('url:https://')) { window.open(link.slice(4), '_blank', 'noopener,noreferrer'); return; }
    scrollTo(bestsellersRef);
  };

  // Kitchens taking orders come first; otherwise the owner's order stands.
  const hotelRow = PARTNER_HOTELS.filter((h) => h.id !== 'mintoo').sort((a, b) => Number(isHotelOpen(b.id)) - Number(isHotelOpen(a.id)));

  const searching = !!searchQuery.trim();
  const clearFilters = () => {
    setSelectedCategoryTab('All');
    setSearchQuery('');
    setDietFilter('all');
    setPriceCap(null);
    setCombosOnly(false);
    setPriceSort('relevance');
  };
  const dishList = (
    <>
      <div className="dish-grid">
        {visibleProducts.map((product) => <DishCard key={product.id} product={product} onAdd={addRef} />)}
      </div>
      {hasMoreProducts && (
        <div ref={loadMoreRef} className="flex justify-center py-4">
          <button onClick={() => setVisibleCount((count) => count + PAGE_SIZE)} className="text-sm font-bold text-[#be123c] bg-rose-50 hover:bg-rose-100 px-5 min-h-11 rounded-full transition-colors cursor-pointer">
            Show more dishes ({filteredProducts.length - visibleCount} left)
          </button>
        </div>
      )}
    </>
  );
  // On the home page "Combos" opens the combos page; inside a category it keeps
  // only that category's combo offers.
  const onCombos = !onCategoryPage ? () => openCategory('combos')
    : category?.id !== 'combos' && allProducts.some((i) => i.category === 'Combos' && (!category || inFoodCategory(category.id, i))) ? () => setCombosOnly(!combosOnly)
    : undefined;
  const filterBar = (
    <FilterRow diet={dietFilter} onDiet={setDietFilter} priceCap={priceCap} onPriceCap={setPriceCap} priceSort={priceSort} onPriceSort={setPriceSort}
      cheapestFirst={!!category} combos={combosOnly} onCombos={onCombos} />
  );
  const hotelStatus = (id: string) => {
    if (!isHotelOpen(id)) return 'Closed now';
    if (id === GOLD_HOTEL_ID && !mmkOpen) return `Opens ${MMK_OPENS_AT_LABEL}`;
    if (id === 'chetana-masalapuri-center' && !chatsOpen) return `Opens ${CHATS_OPENS_AT_LABEL}`;
    return 'Open';
  };

  if (onCategoryPage) {
    if (!category && categoryId !== 'all') return <Navigate to="/" replace />;
    const title = category?.name ?? 'All dishes';
    const from = category ? categoryFrom(category.id, filteredProducts) : null;
    return (
      <div className="category-page min-h-screen overflow-x-clip bg-[#eff0f3] text-gray-900 font-sans pb-40">
        <header className="safe-top sticky top-0 z-40 bg-[#e11d48] text-white">
          <div className="max-w-6xl mx-auto px-2 sm:px-4 h-14 flex items-center gap-1">
            <button type="button" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))} aria-label="Back" className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center hover:bg-[#be123c] active:scale-95 cursor-pointer"><ChevronLeft className="w-6 h-6" strokeWidth={2.5} /></button>
            <h1 className="flex-1 min-w-0 text-base sm:text-lg font-black truncate">{title}</h1>
            <button type="button" onClick={() => navigate('/checkout')} aria-label={`View cart, ${cartCount} items`} className="relative w-11 h-11 shrink-0 rounded-full flex items-center justify-center hover:bg-[#be123c] active:scale-95 cursor-pointer">
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && <span className="absolute top-0.5 right-0 min-w-5 h-5 px-1 rounded-full bg-[#ffe500] text-gray-950 text-[11px] font-black flex items-center justify-center">{cartCount}</span>}
            </button>
          </div>
          <div className="bg-white border-b border-gray-200"><CategoryNames cards={categoryCards} selected={selectedMindCategory} onSelect={openCategory} /></div>
        </header>
        <main className="max-w-6xl mx-auto px-3 sm:px-4 pt-4 space-y-4">
          <div className={CARD}>
            <div className="flex items-center gap-4">
              <img src={category?.image ?? '/cut/samosa.webp'} alt="" className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 object-contain drop-shadow-[0_5px_6px_rgba(120,20,50,0.22)]" />
              <p className="min-w-0">
                <span className="block text-xl sm:text-2xl font-black tracking-tight leading-tight">{title}</span>
                <span className="block text-sm font-semibold text-gray-700 mt-1">{filteredProducts.length} {filteredProducts.length === 1 ? 'dish' : 'dishes'}{from !== null && `, from ₹${from}`}</span>
              </p>
            </div>
            <div className="relative mt-4">
              <Search className="w-5 h-5 text-gray-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="text" inputMode="search" enterKeyHint="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={category ? `Search in ${title}` : 'Search all dishes'} aria-label={`Search in ${title}`} className="w-full h-[52px] bg-white border border-gray-300 text-base font-medium rounded-full pl-12 pr-12 placeholder-gray-500 focus:outline-none focus:border-[#e11d48] focus:ring-4 focus:ring-rose-200" />
              {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-1 top-1 w-11 h-11 flex items-center justify-center text-gray-600 cursor-pointer"><X className="w-5 h-5" /></button>}
            </div>
            <div className="mt-3">{filterBar}</div>
          </div>
          <section aria-label={`${title}, every dish`} className={CARD}>
            {chatsClosedBanner}
            {filteredProducts.length === 0 ? (
              <div className="text-center py-12">
                <ShoppingBag className="w-12 h-12 text-rose-200 mx-auto mb-3" />
                <p className="text-gray-800 font-bold text-base">Nothing here right now</p>
                <p className="text-sm text-gray-600 mt-1">The kitchen may be closed, or a filter is hiding dishes.</p>
                <button type="button" onClick={clearFilters} className="mt-4 text-sm font-bold text-[#be123c] bg-rose-50 px-5 min-h-11 rounded-full cursor-pointer">Clear filters</button>
              </div>
            ) : dishList}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#eff0f3] text-gray-900 font-sans pb-36">
      {/* In Yellapur: ask Food or Taxi first. */}
      <YellapurChooser />

      <HomeHero hero={hero} fromPrice={heroFrom} freeDelivery={freeDelivery} onPress={pressHero} compact={searching}>
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={openLocationPicker} className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer min-h-11" aria-label="Change delivery location">
            <span className="w-10 h-10 rounded-full bg-[#ffe500] text-gray-950 flex items-center justify-center shrink-0"><Navigation className="w-5 h-5 fill-current" /></span>
            <span className="min-w-0">
              <span className="flex items-center gap-1">
                <span className="text-lg font-black truncate leading-tight">{locationHeading}</span>
                <ChevronDown className="w-4 h-4 shrink-0" strokeWidth={3} />
              </span>
              <span className="block text-xs text-white font-medium truncate leading-tight">{locationDetail}</span>
            </span>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => setShowHelpToOrder(true)} className="w-11 h-11 rounded-full bg-[#be123c] border border-white/50 flex items-center justify-center active:scale-95 transition-transform cursor-pointer" title="Help with your order" aria-label="Help with your order">
              <HelpCircle className="w-5 h-5" />
            </button>
            {!user && !profile ? (
              <button type="button" onClick={() => setIsAuthModalOpen(true)} className="h-11 px-3.5 rounded-full bg-[#be123c] border border-white/50 font-bold text-sm active:scale-95 transition-transform cursor-pointer">Sign in</button>
            ) : (
              <button type="button" onClick={() => navigate('/profile')} className="w-11 h-11 rounded-full bg-white text-[#e11d48] font-black text-base flex items-center justify-center uppercase active:scale-95 transition-transform cursor-pointer" title="My account" aria-label="My account">
                {profile?.name?.charAt(0) || user?.displayName?.charAt(0) || 'U'}
              </button>
            )}
          </div>
        </div>

        <div className={`mt-3.5 flex items-center gap-2.5 ${searching ? 'pb-4' : ''}`}>
          <div className="relative flex items-center flex-1 min-w-0">
            <Search className="w-5 h-5 text-gray-500 absolute left-4 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={ROTATING_SEARCH_PLACEHOLDERS[searchIndex]}
              aria-label="Search for dishes or restaurants"
              className="w-full h-[52px] bg-white text-gray-900 text-base font-medium rounded-full pl-12 pr-11 placeholder-gray-500 focus:outline-none focus:ring-4 focus:ring-[#ffe500]/70 transition-shadow"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-1 w-11 h-11 flex items-center justify-center text-gray-500 hover:text-gray-800 rounded-full cursor-pointer"><X className="w-5 h-5" /></button>
            )}
          </div>
        </div>
      </HomeHero>

      {/* The picture cards scroll away; their names and the filters stay on top. */}
      {!searching && (
        <>
          <div className="bg-white pt-2">
            <div className="max-w-6xl mx-auto px-4">
              <CategoryCards cards={categoryCards} selected={selectedMindCategory} onSelect={openCategory} />
            </div>
          </div>
          <TopBar cards={categoryCards} selected={selectedMindCategory} onSelect={openCategory}>{filterBar}</TopBar>
          <div className="max-w-6xl mx-auto mt-3 sm:px-4">
            <div className="home-wave bg-[#1d4ed8] text-white px-5 pt-5 pb-6">
              <HotelIcons
                hotels={hotelRow.map((h) => ({ id: h.id, name: h.name.replace(/ Center$/, ''), image: (HOTEL_COVERS[h.id] || h.image).replace('/covers/', '/covers/s/'), status: hotelStatus(h.id) }))}
                onOpen={(id) => { const h = PARTNER_HOTELS.find((x) => x.id === id); if (h) handleHotelClick(h); }}
              />
            </div>
          </div>
        </>
      )}

      <main className="max-w-6xl mx-auto px-3 sm:px-4 mt-4 space-y-4">
        {searching ? (
          <section className={CARD}>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h2 className="text-gray-900 font-black text-xl tracking-tight leading-tight">{filteredProducts.length} {filteredProducts.length === 1 ? 'dish' : 'dishes'} found</h2>
                <p className="text-sm text-gray-600 font-medium truncate">For "{searchQuery}"</p>
              </div>
              <button onClick={() => setSearchQuery('')} className="shrink-0 text-sm font-bold text-[#be123c] bg-rose-50 hover:bg-rose-100 px-4 min-h-11 rounded-full cursor-pointer">Clear</button>
            </div>
            {chatsClosedBanner}
            {filterBar}
            {filteredProducts.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-3xl border border-rose-100 p-6 mt-3">
                <h3 className="text-gray-900 font-black text-base">No dishes found for "{searchQuery}"</h3>
                <p className="text-sm text-gray-600 max-w-xs mx-auto mt-1">Try biryani, chicken kabab, shawarma, puffs or fried rice.</p>
                <button onClick={clearFilters} className="mt-4 text-sm font-bold text-white bg-[#e11d48] px-5 min-h-11 rounded-full cursor-pointer">View all dishes</button>
              </div>
            ) : dishList}
          </section>
        ) : (
          <>
                <LiveBanners />

                <div ref={bestsellersRef} className="scroll-mt-[124px] space-y-4">
                {shelves.filter((s) => s.id === 'under149' || s.id === 'combos').map((s) => (
                  <div key={s.id} className={CARD}>
                    <Rail title={s.title} rows={s.rows} onSeeAll={() => seeAll(s.id)} className="home-row">
                      {s.items.map((p) => <DishCard key={p.id} product={p} onAdd={addRef} />)}
                    </Rail>
                  </div>
                ))}
                </div>

                <div ref={hotelsRef} className={CARD}>
                  <Rail title="Hotels near you" note={`${hotelRow.length} kitchens, one cart`} className="pb-1">
                    {hotelRow.map((hotel) => {
                      const status = hotelStatus(hotel.id);
                      const liveOpen = status !== 'Closed now' && !(hotel.id === GOLD_HOTEL_ID && !mmkOpen);
                      return (
                        <button
                          key={hotel.id}
                          type="button"
                          onClick={() => handleHotelClick(hotel)}
                          aria-label={`${hotel.name}, ${status}`}
                          className={`w-[clamp(220px,66vw,290px)] shrink-0 text-left rounded-3xl bg-white border overflow-hidden active:scale-[0.98] transition-transform cursor-pointer ${hotel.id === GOLD_HOTEL_ID ? 'border-amber-400' : 'border-gray-200'}`}
                        >
                          <span className="relative block aspect-[16/9] bg-rose-50">
                            <img src={hotel.image} alt="" loading="lazy" decoding="async" className={`w-full h-full object-cover ${liveOpen ? '' : 'opacity-60'}`} />
                            {hotel.id === GOLD_HOTEL_ID && <span className={`absolute top-2 left-2 text-[11px] font-black px-2.5 py-1 rounded-full leading-none ${GOLD_BADGE}`}>★ Gold</span>}
                          </span>
                          <span className="block px-3.5 pt-2.5 pb-3">
                            <span className="block text-[15px] font-black text-gray-900 truncate">{hotel.name}</span>
                            <span className="block text-xs text-gray-600 font-medium truncate mt-0.5">{hotel.tagline}</span>
                            <span className={`mt-2 inline-flex items-center gap-1.5 text-xs font-bold ${status === 'Open' ? 'text-emerald-700' : 'text-gray-600'}`}>
                              <span className={`w-2 h-2 rounded-full ${status === 'Open' ? 'bg-emerald-600' : 'bg-gray-400'}`} />{status}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </Rail>
                </div>

                {/* Only what is true at checkout: no platform fee, ever. */}
                <div className="home-wave -mx-3 sm:mx-0 bg-[#e11d48] text-white px-4 py-6 flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-8 gap-y-2 text-[15px] sm:text-lg font-black">
                  {['₹0 platform fee', 'No hidden charges', ...(freeDelivery ? ['Free delivery today'] : [])].map((t) => (
                    <span key={t} className="inline-flex items-center gap-2"><SquareCheckBig className="w-5 h-5 text-[#ffe500]" strokeWidth={2.5} />{t}</span>
                  ))}
                </div>

                {hotelRow.map((hotel) => {
                  const menu = hotelDishes.get(hotel.id);
                  if (!menu) return null;
                  const status = hotelStatus(hotel.id);
                  return (
                    <div key={hotel.id} data-hotel-card={hotel.id} className={CARD}>
                      <button type="button" onClick={() => handleHotelClick(hotel)} aria-label={`${hotel.name}, full menu`} className="w-full mb-4 flex items-start justify-between gap-3 text-left cursor-pointer">
                        <span className="min-w-0">
                          <span className="block text-lg sm:text-xl font-black tracking-tight leading-tight">{hotel.name}</span>
                          <span className="block text-sm font-medium text-gray-700 mt-1"><span className={`font-bold ${status === 'Open' ? 'text-emerald-700' : 'text-[#be123c]'}`}>{status}</span> • {hotel.tagline}</span>
                          <span className="mt-1 flex items-center gap-1.5 text-sm font-medium text-gray-700"><BadgePercent className="w-4 h-4 text-[#e11d48]" />Items from ₹{menu.from}</span>
                        </span>
                        <span className="shrink-0 w-11 h-11 rounded-full bg-gray-100 flex items-center justify-center"><ChevronRight className="w-5 h-5" strokeWidth={2.5} /></span>
                      </button>
                      <Rail label={`${hotel.name} dishes`} rows={2} className="home-row">
                        {menu.items.map((p) => <DishCard key={p.id} product={p} onAdd={addRef} sub="" />)}
                      </Rail>
                    </div>
                  );
                })}

                <Rail label="More from Minto" className="pb-1">
                  {PROMOS.map((promo) => (
                    <button key={promo.to} type="button" onClick={() => navigate(promo.to)} className={`relative w-[min(82vw,370px)] h-36 shrink-0 overflow-hidden rounded-3xl text-left cursor-pointer active:scale-[0.98] transition-transform ${promo.tone}`}>
                      <span className="relative z-10 flex h-full w-[56%] flex-col justify-center pl-5">
                        <span className="text-lg font-black leading-tight">{promo.title}</span>
                        <span className="text-[13px] font-semibold leading-snug mt-1">{promo.line}</span>
                        <span className="mt-2.5 inline-flex items-center gap-0.5 text-[13px] font-black">{promo.cta}<ChevronRight className="w-4 h-4" strokeWidth={3} /></span>
                      </span>
                      {promo.cut
                        ? <img src={promo.image} alt="" loading="lazy" className="absolute -right-5 top-1/2 -translate-y-1/2 w-40 object-contain drop-shadow-lg" />
                        : promo.image && <img src={promo.image} alt="" loading="lazy" className="absolute right-0 inset-y-0 w-[36%] h-full object-cover" />}
                      {!promo.image && <span aria-hidden="true" className="absolute right-6 top-1/2 -translate-y-1/2 text-6xl">🧹</span>}
                    </button>
                  ))}
                </Rail>

                {shelves.filter((s) => s.id !== 'under149' && s.id !== 'combos').map((s) => (
                  <div key={s.id} className={CARD}>
                    <Rail title={s.title} rows={s.rows} onSeeAll={() => seeAll(s.id)} className="home-row">
                      {s.items.map((p) => <DishCard key={p.id} product={p} onAdd={addRef} />)}
                    </Rail>
                  </div>
                ))}

            <section ref={allDishesRef} className={`${CARD} scroll-mt-[124px]`}>
              <div className="flex items-baseline justify-between gap-3 mb-3">
                <h2 className="text-gray-900 font-black text-lg sm:text-xl tracking-tight">
                  All dishes
                </h2>
                <span className="text-sm font-bold text-gray-600">{filteredProducts.length} dishes</span>
              </div>
                <div className="-mx-5 px-5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-3">
                  {CATEGORY_TABS.filter((cat) => cat === 'All' || allProducts.some((i) => i.category === cat)).map((cat) => (
                    <button key={cat} type="button" aria-pressed={selectedCategoryTab === cat} onClick={() => setSelectedCategoryTab(cat)} className={`shrink-0 text-sm font-bold px-4 min-h-11 rounded-full cursor-pointer transition-colors ${selectedCategoryTab === cat ? 'bg-[#e11d48] text-white' : 'bg-white text-gray-800 border border-gray-300 hover:bg-gray-50'}`}>{cat}</button>
                  ))}
                </div>
              {chatsClosedBanner}
              {filteredProducts.length === 0 ? (
                <div className="text-center py-14 bg-white rounded-3xl border border-rose-100 p-8 mt-3">
                  <ShoppingBag className="w-12 h-12 text-rose-200 mx-auto mb-3" />
                  <p className="text-gray-800 font-bold text-base">Nothing here right now</p>
                  <p className="text-sm text-gray-600 mt-1">The kitchen may be closed, or a filter is hiding dishes.</p>
                  <button onClick={clearFilters} className="mt-4 text-sm font-bold text-[#be123c] bg-rose-50 px-5 min-h-11 rounded-full cursor-pointer">Show all dishes</button>
                </div>
              ) : dishList}
            </section>
          </>
        )}

        {/* Google ad: the one place ads appear (bottom of the home page). */}
        <AdUnit />

        {/* Pexels Attribution */}
        <div className="pt-6 pb-8 text-center border-t border-gray-100">
          <p className="text-[11px] text-gray-500 font-medium">
            Food photography provided by{' '}
            <a
              href="https://www.pexels.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#e11d48] hover:underline font-semibold"
            >
              Pexels
            </a>
          </p>
        </div>
      </main>

      {/* Help to Order Modal */}
      <AnimatePresence>
        {showHelpToOrder && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white w-full max-w-sm rounded-[28px] p-6 shadow-2xl border border-rose-100 relative overflow-hidden text-left"
            >
              {/* Close Button */}
              <button
                onClick={() => setShowHelpToOrder(false)}
                className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-700 rounded-full hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="w-13 h-13 rounded-2xl bg-rose-50 text-[#e11d48] flex items-center justify-center mb-3.5 shadow-inner">
                <HelpCircle className="w-7 h-7" />
              </div>

              <h3 className="text-xl font-black text-gray-900 tracking-tight">Help to Order? 🍲</h3>
              <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                Contact us! We will tell you how to order and take care of your delicious meal step-by-step.
              </p>

              <div className="mt-5 space-y-3">
                {/* Number 1: 9606001790 */}
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-rose-50/70 to-pink-50/40 border border-rose-100 flex items-center justify-between shadow-xs">
                  <div>
                    <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider block">Kitchen Support 1</span>
                    <span className="text-sm sm:text-base font-black text-gray-900">+91 9606001790</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href="tel:+919606001790"
                      className="p-3 rounded-xl bg-emerald-500 text-white hover:bg-emerald-600 transition-colors shadow-sm flex items-center justify-center"
                      title="Call Now"
                      aria-label="Call Now"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                    <a
                      href="https://wa.me/919606001790?text=Hi%2C%20I%20need%20help%20to%20order%20food%20from%20Mom%27s%20Magic!"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3 rounded-xl bg-[#25D366] text-white hover:bg-[#20bd5a] transition-colors shadow-sm flex items-center justify-center"
                      title="WhatsApp"
                      aria-label="WhatsApp"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                  </div>
                </div>

                {/* Number 2: 9483235488 */}
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-rose-50/70 to-pink-50/40 border border-rose-100 flex items-center justify-between shadow-xs">
                  <div>
                    <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider block">Kitchen Support 2</span>
                    <span className="text-sm sm:text-base font-black text-gray-900">+91 9483235488</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href="tel:+919483235488"
                      className="p-3 rounded-xl bg-emerald-500 text-white hover:bg-emerald-600 transition-colors shadow-sm flex items-center justify-center"
                      title="Call Now"
                      aria-label="Call Now"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                    <a
                      href="https://wa.me/919483235488?text=Hi%2C%20I%20need%20help%20to%20order%20food%20from%20Mom%27s%20Magic!"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3 rounded-xl bg-[#25D366] text-white hover:bg-[#20bd5a] transition-colors shadow-sm flex items-center justify-center"
                      title="WhatsApp"
                      aria-label="WhatsApp"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-gray-100 flex items-center justify-center text-center">
                <span className="text-[11px] font-semibold text-rose-600">
                  ✨ Instant assistance • Homestyle cooking with love
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Auth Modal */}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
    </div>
  );
}
