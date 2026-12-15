import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Lock } from 'lucide-react';
import { useLocationStore } from '../store/locationStore';
import { isInYellapur } from '../lib/yellapur';

/** Remembered for the browser session, so the question is asked once per visit. */
const CHOSEN_KEY = 'mintoo_yellapur_choice';

/**
 * Where the YLP TAXI app lives (its own site, own backend). Set VITE_TAXI_URL
 * in Vercel once it is deployed. Until then the Taxi side says "opening soon"
 * instead of sending people to a page that does not exist.
 */
const TAXI_URL: string = (import.meta.env.VITE_TAXI_URL as string | undefined)?.trim() || 'https://taxi.momsmagic.shop/';

/** Locked for now: Taxi shows COMING SOON and opens nothing, even if VITE_TAXI_URL is set. Set to false to launch. */
const TAXI_LOCKED = false;

function alreadyChosen(): boolean {
  try {
    return !!sessionStorage.getItem(CHOSEN_KEY);
  } catch {
    return false;
  }
}

/**
 * In Yellapur the app offers two things, so the home page first asks which:
 * Food (the existing home page, unchanged) or Taxi (YLP TAXI). Elsewhere there
 * is only food, so nothing is shown.
 */
export default function YellapurChooser() {
  const deliveryLocation = useLocationStore((s) => s.deliveryLocation);
  const [open, setOpen] = useState(() => !alreadyChosen());
  const [soon, setSoon] = useState(false);

  if (!open || !isInYellapur(deliveryLocation)) return null;

  const chooseFood = () => {
    try {
      sessionStorage.setItem(CHOSEN_KEY, 'food');
    } catch {}
    setOpen(false);
  };

  const chooseTaxi = () => {
    if (TAXI_LOCKED || !TAXI_URL) {
      setSoon(true);
      return;
    }
    window.location.href = TAXI_URL;
  };

  return createPortal(
    <div className="fixed inset-0 z-[150] bg-gradient-to-b from-[#fff1f4] via-[#fff8fa] to-white overflow-y-auto" role="dialog" aria-modal="true" aria-label="What would you like today?">
      <div className="min-h-full max-w-3xl mx-auto px-4 py-8 md:py-14 flex flex-col justify-center">
        <p className="text-center text-[11px] font-black uppercase tracking-[0.18em] text-[#e11d48]">Minto in Yellapur</p>
        <h1 className="text-center text-2xl md:text-4xl font-black text-gray-900 mt-1">What would you like today?</h1>
        <p className="text-center text-sm text-gray-500 mt-1.5">Food to your door, or a ride around town</p>

        <div className="grid grid-cols-2 gap-3 md:gap-5 mt-7">
          <button
            onClick={chooseFood}
            className="group text-left rounded-3xl overflow-hidden bg-white border border-rose-100 shadow-sm hover:shadow-xl active:scale-[0.98] transition-all cursor-pointer"
          >
            {/* Real dishes, checked by eye: biryani, and dosa rolls with chutneys. */}
            <div className="relative h-32 md:h-52 grid grid-cols-2 gap-0.5 bg-rose-50 overflow-hidden">
              <img src="/chicken_biryani_new.webp" alt="Chicken biryani" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
              <img src="/images/menu/dosa/butter-plain-dosa.jpg" alt="Dosa with chutney" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
            </div>
            <div className="p-3 md:p-5 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <h2 className="text-base md:text-xl font-black text-gray-900">Food</h2>
                <p className="text-[11px] md:text-sm text-gray-500 leading-snug">Biryani, chaats, meals, cakes and more</p>
              </div>
              <ChevronRight className="w-5 h-5 md:w-6 md:h-6 text-[#e11d48] shrink-0" />
            </div>
          </button>

          <button
            onClick={chooseTaxi}
            aria-disabled={TAXI_LOCKED}
            className="group text-left rounded-3xl overflow-hidden bg-white border border-gray-200 shadow-sm active:scale-[0.98] transition-all cursor-pointer"
          >
            <div className="relative h-32 md:h-52 bg-amber-300 overflow-hidden">
              <img src="/images/taxi/scooter-taxi.webp" alt="Scooter taxi rider in Yellapur" className={`w-full h-full object-cover object-[30%_40%] group-hover:scale-105 transition-transform duration-300 ${TAXI_LOCKED ? 'opacity-60 grayscale' : ''}`} />
              {TAXI_LOCKED && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="w-11 h-11 md:w-14 md:h-14 rounded-full bg-white/95 grid place-items-center shadow-lg">
                    <Lock className="w-5 h-5 md:w-7 md:h-7 text-gray-900" aria-hidden />
                  </span>
                </div>
              )}
              <span className="absolute top-2.5 left-2.5 text-[10px] font-black uppercase tracking-wider bg-amber-400 text-amber-950 px-2 py-0.5 rounded-full">{TAXI_LOCKED ? 'Coming soon' : 'New'}</span>
            </div>
            <div className="p-3 md:p-5 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <h2 className="text-base md:text-xl font-black text-gray-900">Book a taxi</h2>
                <p className="text-[11px] md:text-sm text-gray-500 leading-snug">{TAXI_LOCKED ? 'Scooter rides in Yellapur, coming soon' : 'Scooter rides in Yellapur'}</p>
              </div>
              {TAXI_LOCKED ? <Lock className="w-4 h-4 md:w-5 md:h-5 text-gray-400 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 md:w-6 md:h-6 text-amber-600 shrink-0" />}
            </div>
          </button>
        </div>

        {soon && (
          <p className="mt-4 text-center text-sm font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3" role="status">
            Taxi rides are coming soon. Please order food for now.
          </p>
        )}
      </div>
    </div>,
    document.body
  );
}
