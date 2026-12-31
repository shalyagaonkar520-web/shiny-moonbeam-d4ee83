import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Minus, Plus, ShoppingBag } from 'lucide-react';
import toast from 'react-hot-toast';
import { useCartStore } from '../store/cartStore';
import { useDishOrderable } from '../store/dishAvailabilityStore';
import { useLiveHotelStore } from '../store/liveHotelStore';
import { DEV_BAKERY_HOTEL_ID, DEV_BAKERY_HOTEL_NAME, ICE_CAKES, NORMAL_CAKES, PARTY_ITEMS, SNACKS } from '../data/partyItems';
import { Product } from '../types';
import { playSound, SOUNDS } from '../utils/audio';
import { useSEO } from '../utils/seo';
import DishImage from './DishImage';

const byPrice = (items: Product[]) => [...items].sort((a, b) => a.price - b.price);

// Regular cakes first, then ice cakes; each section from the lowest price up.
const SECTIONS = [
  { title: 'Regular cakes', items: byPrice(NORMAL_CAKES) },
  { title: 'Ice cakes', items: byPrice(ICE_CAKES) },
  { title: 'Party items', items: byPrice(PARTY_ITEMS) },
  { title: 'Party snacks', items: byPrice(SNACKS) },
];

export default function HotelDevBakeryMenuPage() {
  useSEO('Dev Bakery Cakes in Yellapur - New Year Offer', 'Order cakes, party items and party snacks from Dev Bakery, Yellapur. New Year special price on every cake.');
  const navigate = useNavigate();
  const { items: cartItems, addItem, updateQuantity } = useCartStore();
  const isOrderable = useDishOrderable();
  const isHotelOpen = useLiveHotelStore((s) => s.isOpen);
  useLiveHotelStore((s) => s.statuses); // re-render when the panel changes
  const open = isHotelOpen(DEV_BAKERY_HOTEL_ID);
  const cartCount = cartItems.reduce((n, i) => n + i.quantity, 0);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  const add = (item: Product) => {
    playSound(SOUNDS.ADD_TO_CART);
    addItem(item);
    toast.success(`${item.name} added!`);
  };

  return (
    <div className="min-h-screen bg-[#fff8f8] pb-40">
      <header className="sticky top-0 z-40 bg-white border-b border-rose-100">
        <div className="max-w-4xl mx-auto px-4 py-2.5 flex items-center gap-3">
          <button onClick={() => navigate('/')} aria-label="Back to home" className="w-11 h-11 -ml-2 rounded-full hover:bg-rose-50 flex items-center justify-center text-gray-800 cursor-pointer">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-black text-gray-900 truncate">{DEV_BAKERY_HOTEL_NAME}</h1>
            <p className="text-xs font-medium text-gray-600">Cakes, party items and snacks, Yellapur</p>
          </div>
          <button onClick={() => navigate('/checkout')} aria-label={`View cart, ${cartCount} items`} className="w-11 h-11 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center cursor-pointer">
            <ShoppingBag className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-4 space-y-6">
        <div className="rounded-2xl bg-[#4a1526] text-white px-4 py-4">
          <p className="inline-block bg-amber-300 text-[#4a1526] text-[11px] font-black px-2.5 py-0.5 rounded-full">Happy New Year</p>
          <h2 className="text-lg font-black leading-tight mt-2">New Year special price</h2>
          <p className="text-xs text-white/85 font-medium mt-0.5">On every cake, already applied.</p>
        </div>

        {!open && (
          <p role="status" className="rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold px-4 py-3">
            Dev Bakery is not taking orders right now. You can look around and order once it opens.
          </p>
        )}

        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h3 className="text-base font-black text-gray-900 mb-3">{section.title}</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {section.items.filter((i) => isOrderable(DEV_BAKERY_HOTEL_ID, i.name)).map((item) => {
                const qty = cartItems.find((c) => c.id === item.id)?.quantity || 0;
                return (
                  <div key={item.id} className="bg-white rounded-2xl border border-rose-100 p-2.5 flex flex-col">
                    <div className="aspect-square rounded-xl overflow-hidden bg-rose-50">
                      <DishImage src={item.image} alt={item.name} className="w-full h-full object-cover" />
                    </div>
                    <h4 className="text-sm font-bold text-gray-900 leading-snug mt-2 flex-1">{item.name}</h4>
                    <p className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-base font-black text-rose-700">₹{item.price}</span>
                      {(item.originalPrice ?? 0) > item.price && <s className="text-xs text-gray-500">₹{item.originalPrice}</s>}
                    </p>
                    {qty > 0 ? (
                      <div className="mt-2 h-11 rounded-xl bg-rose-600 text-white flex items-center justify-between">
                        <button onClick={() => updateQuantity(item.id!, qty - 1)} aria-label={`Decrease ${item.name}`} className="w-11 h-11 flex items-center justify-center cursor-pointer"><Minus className="w-4 h-4" /></button>
                        <span className="text-sm font-black">{qty}</span>
                        <button onClick={() => updateQuantity(item.id!, qty + 1)} disabled={!open} aria-label={`Increase ${item.name}`} className="w-11 h-11 flex items-center justify-center cursor-pointer disabled:opacity-50"><Plus className="w-4 h-4" /></button>
                      </div>
                    ) : (
                      <button onClick={() => add(item)} disabled={!open} aria-label={`Add ${item.name}`} className="mt-2 h-11 rounded-xl bg-rose-600 text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-transform disabled:bg-gray-200 disabled:text-gray-600 disabled:cursor-not-allowed">
                        {open ? 'Add' : 'Closed'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
