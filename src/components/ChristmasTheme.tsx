import { useEffect } from 'react';
import { useChristmasSeason, useFreeDeliveryOffer } from '../lib/christmas';

// Light snowfall over the whole app during the Christmas window. It never
// takes taps (pointer-events: none) and is hidden for "reduce motion". The
// `xmas` class on <html> switches the colours in index.css.
const FLAKES = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 37) % 100,
  size: 8 + ((i * 7) % 9),
  duration: 9 + ((i * 5) % 8),
  delay: -((i * 13) % 17),
  drift: ((i % 5) - 2) * 12,
}));

export default function ChristmasTheme() {
  const on = useChristmasSeason();

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('xmas', on);
    return () => root.classList.remove('xmas');
  }, [on]);

  if (!on) return null;
  return (
    <div className="xmas-snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          style={{
            left: `${f.left}%`,
            fontSize: `${f.size}px`,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            ['--drift' as string]: `${f.drift}px`,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

/** Home page banner: Merry Christmas + free delivery (daily till 30 Dec, then weekends). */
export function ChristmasBanner({ onOrder }: { onOrder?: () => void }) {
  const on = useChristmasSeason();
  const everyDay = useFreeDeliveryOffer();
  if (!on) return null;
  return (
    <div className="max-w-xl lg:max-w-5xl mx-auto px-4 mt-3">
      <div className="xmas-banner relative overflow-hidden rounded-2xl px-4 py-4 sm:px-5 text-white shadow-sm">
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#fde68a]">Merry Christmas from Minto</p>
            <h2 className="text-lg sm:text-xl font-black leading-tight mt-1">{everyDay ? 'Free delivery on every order' : 'Free delivery every weekend'}</h2>
            <p className="text-white/85 text-xs font-medium mt-0.5">{everyDay ? 'Every day, till 30 December' : 'Every Saturday and Sunday'}</p>
            {onOrder && (
              <button
                type="button"
                onClick={onOrder}
                className="mt-3 bg-white text-[#b3121f] text-xs font-black px-4 py-2 rounded-full shadow-sm active:scale-95 transition-transform cursor-pointer"
              >
                Order now
              </button>
            )}
          </div>
          <div className="relative shrink-0 select-none leading-none" aria-hidden="true">
            <span className="block text-6xl sm:text-7xl">🎅</span>
            <span className="absolute -bottom-1 -left-4 text-3xl">🎁</span>
            <span className="absolute -bottom-1 -right-2 text-2xl">🎁</span>
          </div>
        </div>
      </div>
    </div>
  );
}
