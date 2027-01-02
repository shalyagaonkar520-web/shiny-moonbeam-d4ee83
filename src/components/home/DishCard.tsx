import { memo } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useCartStore } from '../../store/cartStore';
import { playSound, SOUNDS } from '../../utils/audio';
import DishImage from '../DishImage';

interface Props {
  product: any;
  onAdd: (product: any) => void;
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
      <button type="button" onClick={() => onAdd(product)} aria-label={`Add ${product.name}`} className="group absolute right-0 bottom-0 w-11 h-11 flex items-end justify-end p-1.5 cursor-pointer">
        {/* Small to look at, full size to tap. */}
        <span className="w-8 h-8 rounded-full bg-white border-[1.5px] border-[#ff2e74] text-[#ff2e74] shadow-md flex items-center justify-center group-active:scale-90 group-hover:bg-rose-50 transition-transform"><Plus className="w-4 h-4" strokeWidth={2.5} /></span>
      </button>
    );
  }
  return (
    <div className="absolute inset-x-1 bottom-1 mx-auto max-w-[120px] h-10 rounded-full bg-[#e11d48] text-white shadow-md flex items-center">
      <button type="button" onClick={() => step(qty - 1)} aria-label={`Decrease ${product.name}`} className="flex-1 h-10 flex items-center justify-center active:scale-90 cursor-pointer"><Minus className="w-4 h-4" strokeWidth={2.5} /></button>
      <span className="min-w-4 text-center text-sm font-black">{qty}</span>
      <button type="button" onClick={() => step(qty + 1)} aria-label={`Increase ${product.name}`} className="flex-1 h-10 flex items-center justify-center active:scale-90 cursor-pointer"><Plus className="w-4 h-4" strokeWidth={2.5} /></button>
    </div>
  );
}

function Price({ product }: { product: any }) {
  const offer = (product.originalPrice ?? 0) > product.price;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm sm:text-[15px] font-black text-gray-900 leading-none">
      {offer ? <span className="home-ticket">₹{product.price}</span> : <span>₹{product.price}</span>}
      {offer && <s className="text-xs font-semibold text-gray-500">₹{product.originalPrice}</s>}
    </p>
  );
}

/** One dish on the home page. Al Amin dishes carry their kitchen's name like the rest. */
function DishCard({ product, onAdd, sub }: Props) {
  const name = product.category === 'Combos' ? product.name.replace(/^Combo: /, '') : product.name;
  const hotel = sub ?? (product.hotelName || (product.category === 'Ice Cakes' ? 'Minto' : 'Hotel Al Amin'));

  return (
    <article className="min-w-0 snap-start">
      <div className="relative aspect-square rounded-[20px] bg-rose-50 border border-rose-100">
        <div className="absolute inset-0 rounded-[inherit] overflow-hidden"><DishImage src={product.image} alt="" className="w-full h-full object-cover" /></div>
        <span className="absolute top-1.5 left-1.5 inline-flex p-[2px] rounded-md bg-white shadow-sm"><VegMark veg={product.isVeg} /></span>
        <AddButton product={product} onAdd={onAdd} />
      </div>
      <div className="px-0.5 pt-2">
        <Price product={product} />
        <h3 className={`text-[13px] font-bold text-gray-900 leading-[1.3] mt-1 break-words ${product.category === 'Combos' ? 'line-clamp-5' : 'line-clamp-3'}`}>
          {name}
        </h3>
        {hotel && <p className={`text-[11px] text-gray-600 mt-0.5 ${sub ? 'line-clamp-2' : 'truncate'}`}>{hotel}</p>}
      </div>
    </article>
  );
}
export default memo(DishCard);
