import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CategoryCard } from './CategoryCards';

interface Props {
  cards: CategoryCard[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** The filter row. */
  children: ReactNode;
}

/**
 * What stays on top while the page scrolls: category names without pictures,
 * and the filters. The names show only once the picture cards have scrolled
 * away. They hang above the filters, so showing them moves nothing on the page.
 */
export default function TopBar({ cards, selected, onSelect, children }: Props) {
  const mark = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const update = () => {
      const bar = mark.current?.nextElementSibling;
      if (!mark.current || !bar) return;
      setStuck(mark.current.getBoundingClientRect().top < parseFloat(getComputedStyle(bar).top) - 1);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
  }, []);

  // Keep the chosen name in view, moving only this line and never the page.
  useEffect(() => {
    const line = names.current;
    const on = line?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (line && on) line.scrollTo({ left: on.offsetLeft - (line.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' });
  }, [selected, stuck]);

  return (
    <>
      <div ref={mark} aria-hidden="true" />
      <div className="home-bar sticky top-[calc(46px+env(safe-area-inset-top,0px))] z-30 bg-white border-b border-gray-200">
        <div className={`home-names absolute inset-x-0 bottom-full bg-white pt-[env(safe-area-inset-top,0px)] transition-opacity duration-150 ${stuck ? 'opacity-100' : 'opacity-0 invisible'}`}>
          <div ref={names} role="group" aria-label="Food categories" className="relative max-w-6xl mx-auto px-2 flex overflow-x-auto no-scrollbar">
            {cards.map((c) => {
              const on = selected === c.id;
              return (
                <button key={c.name} type="button" aria-pressed={on} onClick={() => onSelect(c.id)} className={`shrink-0 h-[46px] min-w-11 px-3 text-sm font-bold whitespace-nowrap border-b-[3px] cursor-pointer ${on ? 'text-[#be123c] border-[#e11d48]' : 'text-gray-700 border-transparent hover:text-gray-950'}`}>{c.name}</button>
              );
            })}
          </div>
        </div>
        <div className="max-w-6xl mx-auto px-4 py-2">{children}</div>
      </div>
    </>
  );
}
