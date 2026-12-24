// Announcements and banners the owner publishes from the Super Admin.
// Renders nothing until something is published, so the home page is
// unchanged by default.

import { useNavigate } from 'react-router-dom';
import { useLiveContentStore } from '../store/liveContentStore';
import { PARTNER_HOTEL_PRODUCTS } from '../data/partnerHotelItems';
import { toPanelHotelId } from '../lib/liveMenuApply';

const TONES = {
  info: 'bg-sky-50 text-sky-900 border-sky-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  success: 'bg-emerald-50 text-emerald-900 border-emerald-200',
} as const;

export default function LiveBanners() {
  const navigate = useNavigate();
  const { announcements, banners } = useLiveContentStore((s) => s.catalog);
  if (!announcements.length && !banners.length) return null;

  const open = (link: string) => {
    if (link.startsWith('restaurant:')) {
      const id = link.slice('restaurant:'.length);
      const hit = PARTNER_HOTEL_PRODUCTS.find((p) => toPanelHotelId(p.hotelId) === id || p.hotelId === id);
      if (hit?.hotelPath) navigate(hit.hotelPath);
    } else if (link.startsWith('url:https://')) {
      window.open(link.slice(4), '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="max-w-xl lg:max-w-5xl mx-auto px-4 mt-3 space-y-2">
      {announcements.map((a) => (
        <div key={a.id} role="status" className={`rounded-xl border px-3 py-2 text-sm ${TONES[a.tone] || TONES.info}`}>
          {a.title && <span className="font-bold">{a.title}</span>}
          {a.title && a.message ? ' · ' : ''}
          {a.message}
        </div>
      ))}
      {banners.length > 0 && (
        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-1 -mx-1 px-1">
          {banners.map((b) => {
            const clickable = b.link.startsWith('restaurant:') || b.link.startsWith('url:https://');
            return (
              <button
                key={b.id}
                type="button"
                disabled={!clickable}
                onClick={() => open(b.link)}
                className="relative shrink-0 snap-start w-[88%] sm:w-[60%] lg:w-[420px] h-36 rounded-2xl overflow-hidden bg-gray-900 text-left shadow-sm disabled:cursor-default"
              >
                {b.image && <img src={b.image} alt={b.title} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
                {(b.title || b.subtitle) && (
                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/70 to-transparent text-white">
                    <div className="font-bold leading-tight">{b.title}</div>
                    {b.subtitle && <div className="text-xs opacity-90">{b.subtitle}</div>}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
