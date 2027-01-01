import Rail from './Rail';

export interface CategoryCard { id: string | null; name: string; image: string; from: number | null }

/** Outlined category cards with a food cut-out and the lowest price. */
export default function CategoryCards({ cards, selected, onSelect }: { cards: CategoryCard[]; selected: string | null; onSelect: (id: string | null) => void }) {
  return (
    <Rail label="Food categories" className="pb-3 pt-1 md:px-2! gap-3.5 sm:gap-5">
      {cards.map((c) => {
        const on = selected === c.id;
        return (
          <button
            key={c.name}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(c.id)}
            className={`relative shrink-0 w-[92px] h-[108px] sm:w-[120px] sm:h-[138px] rounded-[22px] border-[1.5px] cursor-pointer active:scale-95 transition-transform ${on ? 'bg-gradient-to-b from-[#ffd3e2] to-[#ffeaf1] border-[#ff9dbd]' : 'bg-white border-rose-200/80 hover:border-rose-300'}`}
          >
            <span className={`absolute inset-x-0 top-2 text-xs sm:text-sm font-bold truncate px-1 ${on ? 'text-[#be123c]' : 'text-gray-700'}`}>{c.name}</span>
            <span className="absolute -inset-x-1.5 bottom-1.5 h-[72px] sm:h-[94px] flex items-center justify-center">
              <img src={c.image} alt="" loading="lazy" className="max-w-full max-h-full object-contain drop-shadow-[0_5px_6px_rgba(120,20,50,0.22)]" />
            </span>
            {c.from !== null && (
              <span className="absolute left-1/2 -translate-x-1/2 -bottom-2 whitespace-nowrap bg-[#e11d48] text-white text-[11px] sm:text-xs font-black px-2.5 py-1 rounded-full leading-none">From ₹{c.from}</span>
            )}
          </button>
        );
      })}
    </Rail>
  );
}
