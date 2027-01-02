import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { VegMark } from './DishCard';

export type Diet = 'all' | 'veg' | 'nonveg';
export type PriceSort = 'relevance' | 'low' | 'high';
export const PRICE_CAPS = [99, 149, 299];

interface Props {
  /** Leave out where every dish is the same kind. */
  diet?: Diet;
  onDiet?: (d: Diet) => void;
  priceCap: number | null;
  onPriceCap: (cap: number | null) => void;
  priceSort: PriceSort;
  onPriceSort: (s: PriceSort) => void;
  /** Combo offers only. Leave out where there are none. */
  combos?: boolean;
  onCombos?: () => void;
  /** The list already starts with the cheapest dish. */
  cheapestFirst?: boolean;
  className?: string;
}

const SORTS: { id: PriceSort; label: string }[] = [
  { id: 'relevance', label: 'Our picks first' },
  { id: 'low', label: 'Price: low to high' },
  { id: 'high', label: 'Price: high to low' },
];

/** The one filter row: sort button, Veg / Non-veg, Combos, Under ₹99 / ₹149 / ₹299. */
export default function FilterRow({ diet, onDiet, priceCap, onPriceCap, priceSort, onPriceSort, combos = false, onCombos, cheapestFirst = false, className = '' }: Props) {
  const [open, setOpen] = useState(false);
  const chip = (on: boolean) => `shrink-0 min-h-11 px-3.5 rounded-full border text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${on ? 'bg-[#ffe4ec] text-[#be123c] border-[#e11d48]' : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50'}`;
  const sorts = cheapestFirst ? SORTS.slice(1) : SORTS;
  const current = cheapestFirst && priceSort === 'relevance' ? 'low' : priceSort;
  const sorted = current !== sorts[0].id;
  return (
    <div className={className}>
      <div role="group" aria-label="Filter dishes" className="-mx-4 px-4 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button type="button" aria-expanded={open} aria-label="Sort dishes" onClick={() => setOpen(!open)} className={`relative w-11 h-11 shrink-0 rounded-full border flex items-center justify-center cursor-pointer ${open || sorted ? 'bg-[#ffe4ec] text-[#be123c] border-[#e11d48]' : 'bg-white text-gray-800 border-gray-300 hover:bg-gray-50'}`}>
          <SlidersHorizontal className="w-5 h-5" />
        </button>
        {diet !== undefined && onDiet && (['veg', 'nonveg'] as const).map((d) => (
          <button key={d} type="button" aria-pressed={diet === d} onClick={() => onDiet(diet === d ? 'all' : d)} className={chip(diet === d)}>
            <span aria-hidden="true" className="inline-flex"><VegMark veg={d === 'veg'} /></span>{d === 'veg' ? 'Veg' : 'Non-veg'}
          </button>
        ))}
        {onCombos && <button type="button" aria-pressed={combos} onClick={onCombos} className={chip(combos)}>Combos</button>}
        {PRICE_CAPS.map((cap) => (
          <button key={cap} type="button" aria-pressed={priceCap === cap} onClick={() => onPriceCap(priceCap === cap ? null : cap)} className={chip(priceCap === cap)}>Under ₹{cap}</button>
        ))}
      </div>
      {open && (
        <div role="group" aria-label="Sort by" className="-mx-4 px-4 pt-2 flex gap-2 overflow-x-auto no-scrollbar">
          {sorts.map((s) => (
            <button key={s.id} type="button" aria-pressed={current === s.id} onClick={() => { onPriceSort(s.id); setOpen(false); }} className={chip(current === s.id)}>{s.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
