import Rail from './Rail';

export interface HotelIcon { id: string; name: string; image: string; status: string }

/** Every hotel as a small round picture with its name under it. */
export default function HotelIcons({ hotels, onOpen }: { hotels: HotelIcon[]; onOpen: (id: string) => void }) {
  return (
    <Rail label="Hotels" className="gap-1! sm:gap-3!">
      {hotels.map((h) => {
        const open = h.status === 'Open';
        return (
          <button key={h.id} type="button" onClick={() => onOpen(h.id)} aria-label={`Open ${h.name}, ${h.status}`} className="hotel-icon shrink-0 w-[78px] sm:w-[96px] flex flex-col items-center text-center cursor-pointer active:scale-95 transition-transform">
            <span className={`w-[58px] h-[58px] sm:w-[72px] sm:h-[72px] rounded-full p-[2px] border-2 ${open ? 'border-[#e11d48]' : 'border-gray-300'}`}>
              <img src={h.image} alt="" decoding="async" className={`w-full h-full rounded-full object-cover ${open ? '' : 'grayscale opacity-70'}`} />
            </span>
            <span className="mt-1.5 text-xs sm:text-[13px] font-bold text-gray-900 leading-tight line-clamp-2">{h.name}</span>
            {!open && <span className="text-[11px] font-semibold text-gray-600 leading-tight mt-0.5">{h.status}</span>}
          </button>
        );
      })}
    </Rail>
  );
}
