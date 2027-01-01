import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  title?: string;
  note?: string;
  onSeeAll?: () => void;
  seeAllLabel?: string;
  /** 2 = two lines of cards, each scrolling on its own. */
  rows?: 1 | 2;
  /** Classes for the scrolling strip (card widths live there). */
  className?: string;
  label?: string;
  children: ReactNode;
}

const ARROW = 'hidden md:flex absolute top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white border border-rose-200 text-[#e11d48] shadow-md items-center justify-center cursor-pointer hover:bg-rose-50';

/** One line of cards: swipe on a phone, arrows with a mouse. */
function Strip({ className, children }: { className: string; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setEdge((e) => (e.left === left && e.right === right ? e : { left, right }));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => { el.removeEventListener('scroll', update); ro?.disconnect(); };
  }, [children]);

  const go = (dir: 1 | -1) => strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="relative">
      {edge.left && <button type="button" onClick={() => go(-1)} aria-label="Scroll left" className={`${ARROW} -left-4`}><ChevronLeft className="w-5 h-5" /></button>}
      <div ref={strip} className={`home-strip -mx-5 px-5 scroll-px-5 md:mx-0 md:px-0 md:scroll-px-0 overflow-x-auto overscroll-x-contain no-scrollbar flex items-stretch gap-3 ${className}`}>
        {children}
      </div>
      {edge.right && <button type="button" onClick={() => go(1)} aria-label="Scroll right" className={`${ARROW} -right-4`}><ChevronRight className="w-5 h-5" /></button>}
    </div>
  );
}

export default function Rail({ title, note, onSeeAll, seeAllLabel = 'See all', rows = 1, className = '', label, children }: Props) {
  const cards = Children.toArray(children);
  // Every other card goes to the second line, so both start with good picks.
  const lines = rows === 2 && cards.length > 5
    ? [cards.filter((_, i) => i % 2 === 0), cards.filter((_, i) => i % 2 === 1)]
    : [children];

  return (
    // Bleeds 20px each side: sections are painted in isolation (index.css), so
    // anything outside the box, like the arrows, would be cut off.
    <section aria-label={title || label} className="-mx-5 px-5">
      {title && (
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h2 className="text-gray-900 font-black text-xl sm:text-2xl tracking-tight leading-tight">{title}</h2>
            {note && <p className="text-xs sm:text-sm text-gray-600 font-medium mt-0.5">{note}</p>}
          </div>
          {onSeeAll && (
            <button type="button" onClick={onSeeAll} aria-label={`${seeAllLabel}: ${title}`} className="shrink-0 min-h-11 -my-2 pl-3 inline-flex items-center gap-0.5 text-sm font-bold text-gray-700 hover:text-[#e11d48] cursor-pointer">
              {seeAllLabel} <ChevronRight className="w-4 h-4" strokeWidth={2.5} />
            </button>
          )}
        </div>
      )}
      <div className="space-y-5">
        {lines.map((line, i) => <Strip key={i} className={rows === 2 ? `home-row ${className}` : className}>{line}</Strip>)}
      </div>
    </section>
  );
}
