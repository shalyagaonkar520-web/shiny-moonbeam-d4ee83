import Rail from './Rail';

export interface HotelIcon { id: string; name: string; image: string; status: string }

/** Every hotel as a small round picture with its name under it, on the blue wavy strip. */
export default function HotelIcons({ hotels, onOpen }: { hotels: HotelIcon[]; onOpen: (id: string) => void }) {
  return (
    <>
    <div className="flex items-baseline justify-between gap-3 mb-3">
      <h2 className="text-white font-black text-xl sm:text-2xl tracking-tight leading-tight">Hotels</h2>
      <span className="text-sm font-bold text-white">{hotels.filter((h) => h.status === 'Open').length} open now</span>
    </div>
    <Rail label="Hotels" className="gap-1! sm:gap-3!">
      {hotels.map((h) => {
        const open = h.status === 'Open';
        return (
          <button key={h.id} type="button" onClick={() => onOpen(h.id)} aria-label={`Open ${h.name}, ${h.status}`} className="hotel-icon shrink-0 w-[78px] sm:w-[96px] flex flex-col items-center text-center cursor-pointer active:scale-95 transition-transform">
            <span className={`w-[58px] h-[58px] sm:w-[72px] sm:h-[72px] rounded-full p-[2px] border-2 ${open ? 'border-white' : 'border-white/50'}`}>
              <img src={h.image} alt="" decoding="async" className={`w-full h-full rounded-full object-cover ${open ? '' : 'grayscale opacity-70'}`} />
            </span>
            <span className="mt-1.5 text-xs sm:text-[13px] font-bold text-white leading-tight line-clamp-2">{h.name}</span>
            {!open && <span className="text-[11px] font-semibold text-blue-100 leading-tight mt-0.5">{h.status}</span>}
          </button>
        );
      })}
    </Rail>
    </>
  );
}
