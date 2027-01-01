import { memo } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useCartStore } from '../../store/cartStore';
import { playSound, SOUNDS } from '../../utils/audio';
import DishImage from '../DishImage';

interface Props {
  product: any;
  onAdd: (product: any) => void;
  /** 'tile' for the sideways strips, 'row' for long lists. */
  layout?: 'tile' | 'row';
  /** The small line under the name; the kitchen's name unless given. */
  sub?: string;
}

export function VegMark({ veg }: { veg?: boolean }) {
  return (
    <span role="img" aria-label={veg ? 'Veg' : 'Non-veg'} className={`inline-flex w-3.5 h-3.5 rounded-[4px] border-[1.5px] items-center justify-center shrink-0 ${veg ? 'border-emerald-600' : 'border-rose-600'}`}>
      {veg
        ? <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
        : <span className="w-0 h-0 border-x-[3px] border-x-transparent border-b-[5px] border-b-rose-600" />}
    </span>
  );
}

function AddButton({ product, onAdd }: { product: any; onAdd: (p: any) => void }) {
  const qty = useCartStore((s) => s.items.find((i) => i.id === product.id)?.quantity || 0);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const step = (n: number) => { playSound(SOUNDS.QUANTITY_TICK); updateQuantity(product.id, n); };
  if (!qty) {
    return (
      <button type="button" onClick={() => onAdd(product)} aria-label={`Add ${product.name}`} className="w-11 h-11 rounded-full bg-white border-2 border-[#ff2e74] text-[#ff2e74] shadow-md flex items-center justify-center active:scale-90 hover:bg-rose-50 transition-transform cursor-pointer">
        <Plus className="w-5 h-5" strokeWidth={3} />
      </button>
    );
  }
  return (
    <div className="h-11 rounded-full bg-[#e11d48] text-white shadow-md flex items-center">
      <button type="button" onClick={() => step(qty - 1)} aria-label={`Decrease ${product.name}`} className="w-10 h-11 flex items-center justify-center active:scale-90 cursor-pointer"><Minus className="w-4 h-4" strokeWidth={3} /></button>
      <span className="min-w-4 text-center text-sm font-black">{qty}</span>
      <button type="button" onClick={() => step(qty + 1)} aria-label={`Increase ${product.name}`} className="w-10 h-11 flex items-center justify-center active:scale-90 cursor-pointer"><Plus className="w-4 h-4" strokeWidth={3} /></button>
    </div>
  );
}

function Price({ product }: { product: any }) {
  const offer = (product.originalPrice ?? 0) > product.price;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-base font-black text-gray-900 leading-none">
      {offer ? <span className="home-ticket">₹{product.price}</span> : <span>₹{product.price}</span>}
      {offer && <s className="text-xs font-semibold text-gray-500">₹{product.originalPrice}</s>}
    </p>
  );
}

/** One dish on the home page. Al Amin dishes carry their kitchen's name like the rest. */
function DishCard({ product, onAdd, layout = 'tile', sub }: Props) {
  const name = product.category === 'Combos' ? product.name.replace(/^Combo: /, '') : product.name;
  const hotel = sub ?? (product.hotelName || (product.category === 'Ice Cakes' ? 'Minto' : 'Hotel Al Amin'));

  if (layout === 'row') {
    return (
      <article className="dish-card-cv flex gap-3 bg-white rounded-3xl border border-rose-100 p-2.5">
        <div className="relative w-24 h-24 min-[360px]:w-28 min-[360px]:h-28 shrink-0 rounded-2xl overflow-hidden bg-rose-50">
          <DishImage src={product.image} alt="" className="w-full h-full object-cover" />
        </div>
        <div className="min-w-0 flex-1 py-1 flex flex-col">
          <h3 className="text-[15px] font-bold text-gray-900 leading-snug line-clamp-3"><span className="inline-block align-[1px] mr-1.5"><VegMark veg={product.isVeg} /></span>{name}</h3>
          {hotel && <p className={`text-xs text-gray-600 font-medium mt-0.5 ${sub ? 'line-clamp-2' : 'truncate'}`}>{hotel}</p>}
          <div className="mt-auto pt-1 flex items-end justify-between gap-2">
            <div className="min-w-0 pb-2"><Price product={product} /></div>
            <div className="shrink-0"><AddButton product={product} onAdd={onAdd} /></div>
          </div>
        </div>
      </article>
    );
  }
  return (
    <article className="min-w-0 snap-start">
      <div className="relative aspect-[9/8] rounded-3xl bg-rose-50 border border-rose-100">
        <div className="absolute inset-0 rounded-[inherit] overflow-hidden"><DishImage src={product.image} alt="" className="w-full h-full object-cover" /></div>
        <div className="absolute bottom-1.5 right-1.5"><AddButton product={product} onAdd={onAdd} /></div>
      </div>
      <div className="px-1 pt-2.5">
        <Price product={product} />
        <h3 className={`text-sm font-bold text-gray-900 leading-snug mt-1.5 ${product.category === 'Combos' ? 'line-clamp-4' : 'line-clamp-2'}`}>
          <span className="inline-block align-[1px] mr-1"><VegMark veg={product.isVeg} /></span>{name}
        </h3>
        {hotel && <p className={`text-xs text-gray-600 font-medium mt-0.5 ${sub ? 'line-clamp-2' : 'truncate'}`}>{hotel}</p>}
      </div>
    </article>
  );
}
export default memo(DishCard);
