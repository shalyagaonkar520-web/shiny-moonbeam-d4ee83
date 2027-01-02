import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { Phone } from 'lucide-react';
import { db, firebaseReady } from '../firebase';

/**
 * The JIS Kitchen kill switch.
 *
 * JIS writes `system/settings`, and this closes the whole storefront when it
 * does. Kept separate from OperatingHoursGate on purpose: that one is about
 * opening hours, this is a deliberate "we are shut" that has to work whatever
 * the clock says.
 *
 * Checkout already refuses to submit while the site is off, so this is the
 * visible half of a rule the backend enforces regardless.
 */
export default function SiteClosedGate({ children }: { children: React.ReactNode }) {
  const [closed, setClosed] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    if (!firebaseReady) return;
    const unsub = onSnapshot(
      doc(db, 'system', 'settings'),
      (snap) => {
        const d: any = snap.data() || {};
        setClosed(d.websiteStatus === 'OFF' || d.emergencyStop === true);
      },
      // A read failure must never close a working shop.
      () => setClosed(false)
    );
    return () => unsub();
  }, []);

  // Staff pages keep working on a closed day: that is when stock gets sorted.
  if (!closed || pathname.startsWith('/admin') || pathname.startsWith('/partner')) return <>{children}</>;

  // Local preview (npm run dev) keeps working while the live site is shut, so
  // new screens can be checked on a closed day. Production builds never take
  // this branch.
  if (import.meta.env.DEV) {
    return (
      <>
        <div className="fixed bottom-[76px] left-2 z-[200] pointer-events-none bg-amber-400/90 text-amber-950 text-[10px] font-bold rounded-full px-3 py-0.5 shadow">
          Preview · live site closed
        </div>
        {children}
      </>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#fff1f4] via-[#fff8fa] to-white px-5 text-center">
      <div className="max-w-sm space-y-4">
        <div className="text-6xl">🍽️</div>
        <h1 className="text-2xl font-black text-gray-900">
          We're closed right now
        </h1>
        <p className="text-gray-600">
          Minto is not taking orders at the moment. Please check back a
          little later — we'll be right here.
        </p>
        <a
          href="tel:+919483235488"
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-2xl bg-[#e11d48] text-white font-bold shadow-md shadow-rose-200 active:scale-95 transition-transform"
        >
          <Phone className="w-5 h-5" /> Call us: 94832 35488
        </a>
      </div>
    </div>
  );
}
