import { useNavigate } from 'react-router-dom';
import { useLiveHotelStore } from '../store/liveHotelStore';
import { DEV_BAKERY_HOTEL_ID } from '../data/partyItems';

/** Home page highlight for the New Year cake offer (Dev Bakery). */
export default function NewYearCakeBanner() {
  const navigate = useNavigate();
  const isHotelOpen = useLiveHotelStore((s) => s.isOpen);
  useLiveHotelStore((s) => s.statuses); // re-render when the panel changes
  const open = isHotelOpen(DEV_BAKERY_HOTEL_ID);
  return (
    <div className="max-w-xl lg:max-w-5xl mx-auto px-4 mt-3">
      <button
        type="button"
        onClick={() => navigate('/hotel-dev-bakery')}
        className="w-full flex items-stretch text-left rounded-2xl overflow-hidden bg-[#4a1526] text-white shadow-sm active:scale-[0.99] transition-transform cursor-pointer"
      >
        <span className="flex-1 min-w-0 px-4 py-4 sm:px-5">
          <span className="inline-block bg-amber-300 text-[#4a1526] text-[11px] font-black px-2.5 py-0.5 rounded-full">Happy New Year</span>
          <span className="block text-lg sm:text-xl font-black leading-tight mt-2">New Year special price</span>
          <span className="block text-white/85 text-xs font-medium mt-0.5">On every cake at Dev Bakery</span>
          <span className="inline-block mt-3 bg-white text-[#4a1526] text-xs font-black px-4 py-2 rounded-full">
            {open ? 'Order a cake' : 'See the cakes'}
          </span>
        </span>
        <img src="/black_forest_cake.webp" alt="" className="w-32 sm:w-44 object-cover shrink-0" />
      </button>
    </div>
  );
}
