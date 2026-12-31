import { Minus, Plus } from 'lucide-react';
import { FEATURED_COMBO_KEYS } from '../data/combos';
import { useCartStore } from '../store/cartStore';
import { Product } from '../types';
import DishImage from './DishImage';

interface Props {
  /** Dishes that can be ordered now; a combo missing from it is not shown. */
  products: Product[];
  onAdd: (product: Product) => void;
  disabled?: boolean;
}

/** Home page highlight for the special combos. */
export default function FeaturedCombos({ products, onAdd, disabled }: Props) {
  const { items, updateQuantity } = useCartStore();
  const combos = FEATURED_COMBO_KEYS.flatMap((key) => products.find((p) => p.id === key) ?? []);
  if (!combos.length) return null;
  return (
    <section aria-labelledby="featured-combos" className="max-w-xl lg:max-w-5xl mx-auto px-4 mt-3">
      <div className="rounded-2xl bg-amber-300 p-3">
        <h2 id="featured-combos" className="text-lg font-black text-gray-900 leading-tight px-1">Special combos</h2>
        <div className="grid grid-cols-2 gap-3 mt-2.5">
          {combos.map((combo) => {
            const qty = items.find((i) => i.id === combo.id)?.quantity || 0;
            const saving = (combo.originalPrice ?? 0) - combo.price;
            return (
              <div key={combo.id} className="bg-white rounded-xl overflow-hidden flex flex-col text-left">
                <DishImage src={combo.image} alt="" className="w-full h-28 sm:h-40 object-cover" />
                <div className="p-2.5 flex flex-col flex-1">
                  <h3 className="text-[13px] font-bold text-gray-900 leading-snug flex-1">{combo.name.replace(/^Combo: /, '')}</h3>
                  <p className="flex items-baseline gap-1.5 mt-1.5">
                    <span className="text-lg font-black text-gray-900">₹{combo.price}</span>
                    {saving > 0 && <s className="text-xs text-gray-500">₹{combo.originalPrice}</s>}
                  </p>
                  {saving > 0 && <p className="text-xs font-bold text-emerald-700">Save ₹{saving}</p>}
                  {qty > 0 ? (
                    <div className="mt-2 h-11 rounded-xl bg-gray-900 text-white flex items-center justify-between">
                      <button onClick={() => updateQuantity(combo.id!, qty - 1)} aria-label={`Decrease ${combo.name}`} className="w-11 h-11 flex items-center justify-center cursor-pointer"><Minus className="w-4 h-4" /></button>
                      <span className="text-sm font-black">{qty}</span>
                      <button onClick={() => updateQuantity(combo.id!, qty + 1)} aria-label={`Increase ${combo.name}`} className="w-11 h-11 flex items-center justify-center cursor-pointer"><Plus className="w-4 h-4" /></button>
                    </div>
                  ) : (
                    <button onClick={() => onAdd(combo)} disabled={disabled} aria-label={`Add ${combo.name}`} className="mt-2 h-11 rounded-xl bg-gray-900 text-white text-sm font-black cursor-pointer active:scale-[0.98] transition-transform disabled:opacity-50">Add</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
