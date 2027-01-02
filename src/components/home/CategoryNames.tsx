import { useEffect, useRef } from 'react';

interface Props {
  cards: { id: string | null; name: string }[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Changes when the line becomes visible, so the chosen name is brought into view. */
  shown?: boolean;
}

/** Category names in one line, without pictures. */
export default function CategoryNames({ cards, selected, onSelect, shown = true }: Props) {
  const names = useRef<HTMLDivElement>(null);
  // Keep the chosen name in view, moving only this line and never the page.
  useEffect(() => {
    const line = names.current;
    const on = line?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (line && on) line.scrollTo({ left: on.offsetLeft - (line.clientWidth - on.offsetWidth) / 2, behavior: 'instant' });
  }, [selected, shown]);
  return (
    <div ref={names} role="group" aria-label="Food categories" className="relative max-w-6xl mx-auto px-2 flex overflow-x-auto no-scrollbar">
      {cards.map((c) => {
        const on = selected === c.id;
        return (
          <button key={c.name} type="button" aria-pressed={on} onClick={() => onSelect(c.id)} className={`shrink-0 h-[46px] min-w-11 px-3 text-sm font-bold whitespace-nowrap border-b-[3px] cursor-pointer ${on ? 'text-[#be123c] border-[#e11d48]' : 'text-gray-700 border-transparent hover:text-gray-950'}`}>{c.name}</button>
        );
      })}
    </div>
  );
}
