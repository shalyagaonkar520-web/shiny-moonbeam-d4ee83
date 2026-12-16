import type { Booking } from '../api';
import { useCountdown } from '../common/ride';

/** First screen: one button. Tap it, the phone gives the location, and the ride is booked.
 *  It stays on this screen, waiting, until a rider accepts. */
export default function Home({ perKm, minFare, step, booking, err, onBook, onPickOnMap, onCancel }: {
  perKm: number; minFare: number; step: 'locating' | 'booking' | null; err: string | null; booking: Booking | null; onBook: () => void; onPickOnMap: () => void; onCancel: () => void;
}) {
  const waiting = booking?.status === 'DRIVER_SEARCHING';
  const left = useCountdown(waiting ? booking.expires_at : null);
  return (
    <div className="absolute inset-0 z-[650] overflow-hidden bg-[#f4f4f9]">
      <img src="/home/top.webp" alt="" className="ylp-fade-down absolute top-0 left-0 h-[32%] w-full object-cover select-none" draggable={false} />
      <img src="/home/bottom.webp" alt="" className="ylp-fade-up absolute bottom-0 left-0 h-[36%] lg:h-[46%] w-full object-cover object-bottom select-none" draggable={false} />
      <div className="relative mx-auto h-full max-w-[560px] flex flex-col items-center justify-center px-3 pb-[22%]">

        <div className="relative w-full max-w-[440px]">
          {/* Price banner: the number is the live price from the admin panel. */}
          <div className="relative mx-auto w-[78%] -rotate-[5deg] italic font-black text-center text-[#08142d]">
            <div className="relative z-10 -skew-x-12 rounded-2xl bg-linear-to-b from-[#ffe62b] to-[#fcc800] py-2.5 shadow-md">
              <p className="skew-x-12 leading-none whitespace-nowrap"><span className="text-[3.4rem]">₹{perKm}</span> <span className="text-[2.1rem]">per km</span></p>
            </div>
            <div className="-mt-1.5 ml-[10%] -skew-x-12 rounded-2xl bg-[#0b1a3a] pt-3 pb-2.5 text-white shadow-lg">
              <p className="skew-x-12 text-[2rem] leading-none">Book It!</p>
            </div>
          </div>

          {waiting ? (
            <div role="status" className="mt-10 rounded-[36px] border-4 border-[#0b1a3a] bg-white p-5 text-center text-[#08142d] shadow-2xl">
              <p className="flex items-center justify-center gap-2 text-2xl font-black"><span className="grid h-9 w-9 place-items-center rounded-full bg-green-600 text-xl text-white" aria-hidden>✓</span> RIDE BOOKED</p>
              <p className="mt-2 font-bold">Waiting for a rider to accept<span className="ylp-dots" /></p>
              <div className="ylp-progress mt-3" aria-hidden><span /></div>
              <p className="mt-3 text-sm text-gray-500">Booking #{booking.code}{left != null ? ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ''}</p>
              <button onClick={onCancel} className="mt-2 p-2 text-sm font-bold text-red-700 underline cursor-pointer">Cancel ride</button>
            </div>
          ) : (
            <div className="ylp-cta-wrap mt-10">
              <button onClick={onBook} disabled={!!step} aria-label="Book a scooter taxi" className="ylp-cta">
                <span className="ylp-cta-face">
                  <span className="flex items-center gap-3">
                    <img src="/home/scooter.webp" alt="" className="w-[27%] shrink-0" draggable={false} />
                    <span className="self-stretch w-[3px] rounded bg-[#0b1a3a]" aria-hidden />
                    <span className="flex-1 text-center font-black italic leading-[1.05]">
                      <span className="block text-[clamp(1.7rem,9vw,2.4rem)]">BOOK A</span>
                      <span className="block whitespace-nowrap text-[clamp(1.1rem,5.8vw,1.6rem)]">SCOOTER TAXI</span>
                    </span>
                  </span>
                  <span className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-full bg-[#0b1a3a] px-5 py-2 text-base font-black text-white">
                    <span className="ylp-tap" aria-hidden>👆</span> TAP TO BOOK
                  </span>
                </span>
              </button>
            </div>
          )}

          <p className="mt-7 text-center text-sm font-semibold text-[#0b1a3a]/75">{minFare > perKm ? `Minimum ₹${minFare} · ` : ''}Pay the rider in cash or UPI</p>
          {err && !waiting && (
            <div role="alert" className="mt-3 rounded-2xl bg-white p-3 text-center text-sm font-semibold text-red-700 shadow-lg">
              {err}
              {booking?.status !== 'NO_DRIVER_AVAILABLE' && <button onClick={onPickOnMap} className="mt-2 block w-full rounded-xl bg-[#0b1a3a] py-2.5 font-black text-white cursor-pointer">CHOOSE PICKUP ON MAP</button>}
            </div>
          )}
        </div>
        <a href="/driver" className="absolute bottom-2 left-4 p-1 text-xs font-bold text-white/90 underline">Rider login</a>
      </div>

      {step && (
        <div role="status" className="absolute inset-0 z-10 grid place-items-center bg-[#0b1a3a]/55 p-6">
          <div className="ylp-pop w-full max-w-xs rounded-[28px] bg-white p-7 text-center shadow-2xl">
            <div className="relative mx-auto h-16 w-16 ylp-pulse"><div className="absolute inset-0 z-10 grid place-items-center rounded-full bg-ylp text-3xl" aria-hidden>{step === 'locating' ? '📍' : '🛵'}</div></div>
            <p className="mt-6 text-xl font-black">{step === 'locating' ? 'Getting your location' : 'Booking your ride'}<span className="ylp-dots" /></p>
            {step === 'locating' && <p className="mt-1 text-sm text-gray-500">Tap “Allow” if your phone asks.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
