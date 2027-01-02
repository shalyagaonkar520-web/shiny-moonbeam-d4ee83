import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Clock, Search, ShoppingBag, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useCartStore } from '../../store/cartStore';
import { useDishOrderable } from '../../store/dishAvailabilityStore';
import { useLiveHotelStore } from '../../store/liveHotelStore';
import { minQuantityFor } from '../../lib/minQuantity';
import { playSound, SOUNDS } from '../../utils/audio';
import { HOTEL_COVERS } from '../../data/hotelCovers';
import type { Product } from '../../types';
import Rail from './Rail';
import DishCard from './DishCard';
import FilterRow, { type Diet, type PriceSort } from './FilterRow';

/** A cart-ready dish. `note` is only shown on the card, never sent to the cart. */
export type HotelDish = Product & { id: string; note?: string };
export interface HotelSection { title: string; items: HotelDish[] }

interface Props {
  /** Storefront id, the one the cart and the panel use. */
  hotelId: string;
  name: string;
  tagline: string;
  sections: HotelSection[];
  /** Said instead of "Open now", e.g. "Open daily from 4 PM". */
  hours?: string;
  /** Set while the kitchen's own opening time has not come; the cart refuses the dish and says why. */
  notYet?: string;
  /** Anything worth knowing before ordering. */
  note?: string;
  /** Some dish photos need their credit page linked. */
  photoCredits?: boolean;
  children?: ReactNode;
}

const CARD = 'bg-white rounded-[28px] px-5 py-5 shadow-[0_1px_3px_rgba(17,24,39,0.08)]';
const isCombo = (d: HotelDish) => d.category === 'Combos';
const domId = (title: string) => `menu-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/**
 * Every hotel's menu, in the home page's style. The pages only supply their
 * dishes; ids, prices and hotelId go to the cart exactly as given.
 */
export default function HotelMenu({ hotelId, name, tagline, sections, hours, notYet, note, photoCredits, children }: Props) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [diet, setDiet] = useState<Diet>('all');
  const [cap, setCap] = useState<number | null>(null);
  const [sort, setSort] = useState<PriceSort>('relevance');
  const [combosOnly, setCombosOnly] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [active, setActive] = useState('');
  const tabs = useRef<HTMLDivElement>(null);
  // While the page glides to a tapped category the tabs stay put: moving them
  // at the same time makes Chrome stop the glide half way.
  const gliding = useRef(0);
  const cartCount = useCartStore((s) => s.items.reduce((n, i) => n + i.quantity, 0));
  const isOrderable = useDishOrderable();
  useEffect(() => useLiveHotelStore.getState().subscribe(), []);
  const open = useLiveHotelStore((s) => s.isOpen(hotelId));
  useEffect(() => { window.scrollTo(0, 0); }, []);

  // Dishes the kitchen has switched off in the panel are not shown.
  const menu = useMemo(
    () => sections.map((s) => ({ ...s, items: s.items.filter((i) => isOrderable(hotelId, i.name)) })).filter((s) => s.items.length > 0),
    [sections, hotelId, isOrderable]
  );
  const all = useMemo(() => menu.flatMap((s) => s.items), [menu]);
  const mixed = all.some((i) => i.isVeg) && all.some((i) => !i.isVeg);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return menu.map((s) => ({
      ...s,
      items: s.items.filter((i) => {
        if (diet === 'veg' && !i.isVeg) return false;
        if (diet === 'nonveg' && i.isVeg) return false;
        if (cap !== null && i.price > cap) return false;
        if (combosOnly && !isCombo(i)) return false;
        const text = `${i.name} ${s.title} ${i.note || ''}`.toLowerCase();
        return words.every((w) => text.includes(w));
      }).sort((a, b) => (sort === 'high' ? b.price - a.price : a.price - b.price)),
    })).filter((s) => s.items.length > 0)
      // Cheapest first, category by category; combo offers always last.
      .sort((a, b) => Number(isCombo(a.items[0])) - Number(isCombo(b.items[0]))
        || (sort === 'high' ? b.items[0].price - a.items[0].price : a.items[0].price - b.items[0].price));
  }, [menu, query, diet, cap, sort, combosOnly]);
  const searching = !!query.trim();
  const found = shown.reduce((n, s) => n + s.items.length, 0);
  const titles = shown.map((s) => s.title).join('|');

  // The tab of the category on screen is the lit one.
  useEffect(() => {
    if (searching) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = '';
      for (const el of document.querySelectorAll<HTMLElement>('[data-menu-section]')) {
        if (!current || el.getBoundingClientRect().top < 190) current = el.dataset.menuSection || '';
      }
      setActive(current);
    };
    const onScroll = () => {
      if (gliding.current) { clearTimeout(gliding.current); gliding.current = window.setTimeout(() => { gliding.current = 0; update(); }, 200); return; }
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, [titles, searching]);
  useEffect(() => {
    const strip = tabs.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    if (strip && tab) strip.scrollTo({ left: tab.offsetLeft - strip.clientWidth / 2 + tab.clientWidth / 2, behavior: 'instant' });
  }, [active]);
  const jump = (title: string) => {
    setActive(title);
    clearTimeout(gliding.current);
    gliding.current = window.setTimeout(() => { gliding.current = 0; }, 400);
    requestAnimationFrame(() => document.getElementById(domId(title))?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const state = useRef({ open, notYet, name });
  state.current = { open, notYet, name };
  const add = useCallback((dish: HotelDish) => {
    const { open, notYet, name } = state.current;
    if (!open) { toast.error(`${name} is not taking orders right now.`, { id: 'hotel-closed' }); return; }
    // Presentation-only fields must not reach the cart (same as the home page).
    const { note, hotelName, hotelPath, showHotelBadge, ...product } = dish as any;
    useCartStore.getState().addItem(product);
    if (notYet) return; // the cart has said when the kitchen opens
    playSound(SOUNDS.ADD_TO_CART);
    const min = minQuantityFor(product);
    toast.success(min > 1 ? `${dish.name} ×${min} added (minimum ${min})` : `${dish.name} added`, { id: 'hotel-add' });
  }, []);

  const card = (dish: HotelDish) => (
    <DishCard key={dish.id} product={dish} onAdd={add} sub={dish.note || (minQuantityFor(dish) > 1 ? `Minimum ${minQuantityFor(dish)}` : '')} />
  );
  const list = (items: HotelDish[]) => <div className="dish-grid">{items.map(card)}</div>;
  const status = !open ? 'Not taking orders right now' : notYet || hours || 'Open now';
  const ready = open && !notYet;

  return (
    <div className="hotel-menu min-h-screen overflow-x-clip bg-[#eff0f3] text-gray-900 font-sans pb-40">
      {/* One solid bar: nothing shows through it and nothing else sticks under it. */}
      <header className="safe-top sticky top-0 z-40 bg-[#e11d48] text-white">
        <div className="max-w-6xl mx-auto px-2 sm:px-4 h-14 flex items-center gap-1">
          <button type="button" onClick={() => navigate('/')} aria-label="Back to home" className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center hover:bg-[#be123c] active:scale-95 cursor-pointer"><ChevronLeft className="w-6 h-6" strokeWidth={2.5} /></button>
          <h1 className="flex-1 min-w-0 text-base sm:text-lg font-black truncate">{name}</h1>
          <button type="button" onClick={() => navigate('/checkout')} aria-label={`View cart, ${cartCount} items`} className="relative w-11 h-11 shrink-0 rounded-full flex items-center justify-center hover:bg-[#be123c] active:scale-95 cursor-pointer">
            <ShoppingBag className="w-5 h-5" />
            {cartCount > 0 && <span className="absolute top-0.5 right-0 min-w-5 h-5 px-1 rounded-full bg-[#ffe500] text-gray-950 text-[11px] font-black flex items-center justify-center">{cartCount}</span>}
          </button>
        </div>
        {!searching && shown.length > 1 && (
          <nav aria-label="Menu categories" className="bg-white border-b border-gray-200">
            <div ref={tabs} className="relative max-w-6xl mx-auto px-2 sm:px-4 flex overflow-x-auto no-scrollbar">
              {shown.map((s) => (
                <button
                  key={s.title}
                  type="button"
                  aria-current={active === s.title}
                  onClick={() => jump(s.title)}
                  className={`shrink-0 h-11 px-3 text-sm font-bold whitespace-nowrap border-b-[3px] cursor-pointer ${active === s.title ? 'text-[#be123c] border-[#e11d48]' : 'text-gray-700 border-transparent hover:text-[#be123c]'}`}
                >
                  {s.title}
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-4 pt-4">
        <div className={`${CARD} md:grid md:grid-cols-2 md:gap-8 md:items-center`}>
          <img src={HOTEL_COVERS[hotelId]} alt="" className="w-full aspect-[16/9] object-cover rounded-3xl bg-rose-100" />
          <div className="mt-4 md:mt-0">
            <p className="text-lg sm:text-2xl font-black leading-snug text-balance">{tagline}</p>
            <p role="status" className={`mt-1.5 flex items-start gap-1.5 text-sm font-bold ${ready ? 'text-emerald-700' : 'text-[#be123c]'}`}><Clock className="w-4 h-4 shrink-0 mt-0.5" />{status}</p>
            {note && <p className="mt-1 text-sm font-medium text-gray-700">{note}</p>}
            <div className="relative mt-4">
              <Search className="w-5 h-5 text-gray-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="text" inputMode="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this menu" aria-label={`Search ${name}`} className="w-full h-[52px] bg-white border border-gray-300 text-base font-medium rounded-full pl-12 pr-12 placeholder-gray-500 focus:outline-none focus:border-[#e11d48] focus:ring-4 focus:ring-rose-200" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-1 top-1 w-11 h-11 flex items-center justify-center text-gray-600 cursor-pointer"><X className="w-5 h-5" /></button>}
            </div>
            {!mixed && all.length > 0 && all.every((i) => i.isVeg) && <p className="mt-3 text-sm font-bold text-emerald-700">Everything here is vegetarian</p>}
            <FilterRow diet={mixed ? diet : undefined} onDiet={setDiet} priceCap={cap} onPriceCap={setCap} priceSort={sort} onPriceSort={setSort} cheapestFirst combos={combosOnly} onCombos={all.some(isCombo) && !all.every(isCombo) ? () => setCombosOnly(!combosOnly) : undefined} className="mt-3" />
          </div>
        </div>
        {children}

        <div className="mt-4 space-y-4">
          {found === 0 ? (
            <div className={`${CARD} text-center`}>
              <p className="text-base font-black">No dishes found</p>
              <button type="button" onClick={() => { setQuery(''); setDiet('all'); setCap(null); setCombosOnly(false); }} className="mt-4 min-h-11 px-5 rounded-full bg-[#e11d48] text-white text-sm font-bold cursor-pointer">Show the full menu</button>
            </div>
          ) : searching ? (
            <div className={CARD}>
              <p className="text-lg font-black mb-3">{found} {found === 1 ? 'dish' : 'dishes'} found</p>
              {list(shown.flatMap((s) => s.items))}
            </div>
          ) : shown.map((s) => {
            const expanded = openSection === s.title || shown.length === 1;
            return (
              <div key={s.title} id={domId(s.title)} data-menu-section={s.title} className={`${CARD} scroll-mt-[calc(112px+env(safe-area-inset-top,0px))]`}>
                {expanded ? (
                  <>
                    <div className="flex items-center justify-between gap-3 mb-3">
                      <h2 className="text-lg sm:text-xl font-black tracking-tight">{s.title}</h2>
                      {shown.length > 1 && <button type="button" onClick={() => setOpenSection(null)} className="min-h-11 -my-2 pl-3 text-sm font-bold text-gray-700 hover:text-[#be123c] cursor-pointer">Show less</button>}
                    </div>
                    {list(s.items)}
                  </>
                ) : (
                  <Rail title={s.title} rows={2} onSeeAll={s.items.length > 6 ? () => setOpenSection(s.title) : undefined} seeAllLabel={`See all ${s.items.length}`}>
                    {s.items.map((d) => card(d))}
                  </Rail>
                )}
              </div>
            );
          })}
        </div>
        {photoCredits && <p className="mt-8 text-center text-xs text-gray-600"><a href="/photo-credits.html" className="inline-flex items-center min-h-11 underline">Photo credits</a></p>}
      </main>
    </div>
  );
}
