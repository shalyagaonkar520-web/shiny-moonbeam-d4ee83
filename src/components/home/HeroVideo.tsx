import { useEffect, useRef, useState } from 'react';

/**
 * The moving background of the home page's top block. The poster shows at
 * once; the video is fetched only after the page has loaded, plays silently,
 * stops when scrolled away, and is never fetched for people who asked their
 * phone to save data or reduce motion.
 */
export default function HeroVideo({ video, poster }: { video: string; poster: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [load, setLoad] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setLoad(false);
    if (!video) return;
    const saveData = (navigator as any).connection?.saveData === true;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (saveData || still) return;
    const start = () => setLoad(true);
    if (document.readyState === 'complete') {
      const t = window.setTimeout(start, 200);
      return () => clearTimeout(t);
    }
    window.addEventListener('load', start, { once: true });
    return () => window.removeEventListener('load', start);
  }, [video]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !load) return;
    // React does not write the muted attribute, and phones refuse to autoplay without it.
    el.muted = true;
    const play = () => { el.play().catch(() => { /* not allowed (battery saver): the poster stays */ }); };
    play();
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? play() : el.pause()));
    io.observe(el);
    return () => io.disconnect();
  }, [load, video]);

  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
      {poster && <img src={poster} alt="" decoding="async" className="absolute inset-0 w-full h-full object-cover" />}
      {load && (
        <video
          ref={ref}
          key={video}
          src={video}
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          tabIndex={-1}
          onPlaying={() => setPlaying(true)}
          onError={() => setPlaying(false)}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${playing ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}
