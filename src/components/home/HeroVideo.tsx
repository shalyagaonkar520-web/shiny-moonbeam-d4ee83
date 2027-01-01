import { useEffect, useRef, useState } from 'react';

/**
 * The moving background of the home page's top block. The poster shows at
 * once; the video follows a moment later, plays silently and stops when
 * scrolled away. Phones in battery or data saver refuse to start a video by
 * themselves, so it also starts on the first touch. (It used to be skipped
 * there, which is most phones in practice; hence the pause button instead.)
 */
export default function HeroVideo({ video, poster, paused = false }: { video: string; poster: string; paused?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [load, setLoad] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setLoad(false);
    if (!video) return;
    const start = () => setLoad(true);
    // On a slow connection 'load' can take very long, so do not wait for it forever.
    const t = window.setTimeout(start, document.readyState === 'complete' ? 200 : 2500);
    window.addEventListener('load', start, { once: true });
    return () => { clearTimeout(t); window.removeEventListener('load', start); };
  }, [video]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !load || paused) return;
    // React does not write the muted attribute, and phones refuse to autoplay without it.
    el.muted = true;
    el.defaultMuted = true;
    let visible = true;
    const play = () => { if (visible && !document.hidden && el.paused) el.play().catch(() => { /* refused: the next touch tries again */ }); };
    play();
    const wake = ['touchend', 'pointerup', 'click', 'keydown'];
    wake.forEach((n) => window.addEventListener(n, play, { passive: true }));
    document.addEventListener('visibilitychange', play);
    window.addEventListener('pageshow', play);
    el.addEventListener('canplay', play);
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) play(); else el.pause();
    });
    io?.observe(el);
    return () => {
      io?.disconnect();
      wake.forEach((n) => window.removeEventListener(n, play));
      document.removeEventListener('visibilitychange', play);
      window.removeEventListener('pageshow', play);
      el.removeEventListener('canplay', play);
      el.pause();
    };
  }, [load, video, paused]);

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
