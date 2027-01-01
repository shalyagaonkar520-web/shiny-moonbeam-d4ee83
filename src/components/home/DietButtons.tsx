import { VegMark } from './DishCard';

export type Diet = 'all' | 'veg' | 'nonveg';
const OPTIONS: { id: Diet; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'veg', label: 'Veg' },
  { id: 'nonveg', label: 'Non-veg' },
];

/** All / Veg / Non-veg, the same three buttons at home and on every hotel. */
export default function DietButtons({ value, onChange, className = '' }: { value: Diet; onChange: (d: Diet) => void; className?: string }) {
  return (
    <div role="group" aria-label="Veg or non-veg" className={`flex gap-2 ${className}`}>
      {OPTIONS.map((o) => {
        const on = value === o.id;
        const tone = !on ? 'bg-white text-gray-800 border-rose-200 hover:bg-rose-50'
          : o.id === 'veg' ? 'bg-emerald-700 text-white border-emerald-700'
          : o.id === 'nonveg' ? 'bg-[#be123c] text-white border-white'
          : 'bg-gray-900 text-white border-gray-900';
        return (
          <button key={o.id} type="button" aria-pressed={on} onClick={() => onChange(o.id)} className={`min-h-11 px-4 rounded-full border text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform ${tone}`}>
            {o.id !== 'all' && <span aria-hidden="true" className="inline-flex p-0.5 rounded-[6px] bg-white"><VegMark veg={o.id === 'veg'} /></span>}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
