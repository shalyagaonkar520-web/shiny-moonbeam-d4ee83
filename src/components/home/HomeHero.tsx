import { useState, type ReactNode } from 'react';
import { ChevronsRight, Pause, Play } from 'lucide-react';
import { heroMedia, type Hero } from '../../data/heroes';
import HeroVideo from './HeroVideo';

interface Props {
  hero: Hero;
  /** Lowest dish price on sale; the {from} line is dropped when nothing is. */
  fromPrice: number | null;
  freeDelivery: boolean;
  onPress: () => void;
  /** The address row and the search box, which sit on the same pink block. */
  children: ReactNode;
  /** While searching only the address and search stay. */
  compact?: boolean;
}

/** The pink top block: address, search, and the festival video with its offer. */
export default function HomeHero({ hero, fromPrice, freeDelivery, onPress, children, compact }: Props) {
  const [paused, setPaused] = useState(false);
  const { video, poster, glow } = heroMedia(hero);
  const asTiles = hero.tiles.length > 0 && hero.tiles.length <= 7 && !/\s/.test(hero.tiles);
  const subtitle = hero.subtitle.includes('{from}')
    ? fromPrice === null ? '' : hero.subtitle
    : hero.subtitle;
  const [before, after] = subtitle.split('₹{from}');

  return (
    <header className="safe-top home-top relative isolate overflow-hidden text-white">
      {!compact && (
        <div className="home-top absolute inset-0 -z-10">
          <div className={glow ? 'absolute inset-0 mix-blend-screen' : 'absolute inset-0'}><HeroVideo video={video} poster={poster} paused={paused} /></div>
          <div className={`absolute inset-0 ${glow ? 'home-top-glow' : 'home-top-tint'}`} />
        </div>
      )}

      <div className="relative z-10 max-w-6xl mx-auto px-4 pt-3">{children}</div>

      {!compact && (
        <section aria-label={`${hero.title} ${hero.tiles}`.trim()} className="relative max-w-6xl mx-auto px-4 pt-6 pb-8 sm:pt-10 sm:pb-12 min-h-[236px] sm:min-h-[300px] flex flex-col items-center justify-center text-center">
          {video && (
            <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play the video' : 'Pause the video'} className="absolute right-2 bottom-1 z-20 w-11 h-11 rounded-full flex items-center justify-center text-white cursor-pointer active:scale-95">
              <span className="w-7 h-7 rounded-full bg-black/35 flex items-center justify-center">{paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5 fill-current" />}</span>
            </button>
          )}
          {hero.plates && (
            <>
              <img src="/cut/biryani.webp" alt="" className="home-plate home-plate-left" />
              <img src="/cut/noodles.webp" alt="" className="home-plate home-plate-right" />
            </>
          )}
          <div className="relative z-10 flex flex-col items-center">
            {hero.title && <p className="text-2xl sm:text-4xl font-black uppercase tracking-wide leading-none drop-shadow-sm">{hero.title}</p>}
            {asTiles ? (
              <p className="flex gap-1 sm:gap-2 mt-2.5" aria-label={hero.tiles}>
                {[...hero.tiles.toUpperCase()].map((ch, i) => (
                  <span key={i} aria-hidden="true" className={`home-tile ${hero.tiles.length > 5 ? 'home-tile-sm' : ''}`}>{ch}</span>
                ))}
              </p>
            ) : hero.tiles ? (
              <p className="text-[34px] sm:text-6xl font-black leading-[1.05] mt-1.5 max-w-[11ch] sm:max-w-none text-balance text-[#ffe500] drop-shadow-sm">{hero.tiles}</p>
            ) : null}
            {subtitle && (
              <p className="text-[15px] sm:text-xl font-bold mt-3 max-w-[250px] sm:max-w-none leading-snug drop-shadow-sm">
                {before}
                {after !== undefined && <span className="text-[#ffe500] underline decoration-2 underline-offset-4">₹{fromPrice}</span>}
                {after}
              </p>
            )}
            {hero.button && (
              <button type="button" onClick={onPress} className="mt-4 min-h-11 pl-6 pr-4 rounded-full bg-[#ffe500] text-gray-950 text-sm sm:text-base font-black uppercase tracking-wide inline-flex items-center gap-1 shadow-lg shadow-black/15 active:scale-95 transition-transform cursor-pointer">
                {hero.button} <ChevronsRight className="w-5 h-5" strokeWidth={2.5} />
              </button>
            )}
            {freeDelivery && <p className="mt-3 text-xs sm:text-sm font-bold">Free delivery today</p>}
          </div>
        </section>
      )}
    </header>
  );
}
