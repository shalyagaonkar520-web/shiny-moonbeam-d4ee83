// The Christmas look is on from 24 Dec 2026 to 31 Dec 2026 (IST); the
// dates are in freeDeliveryDays.ts. After that the
// normal look comes back by itself: no release is needed to switch it off.
import { useEffect, useState } from 'react';
import { isChristmasSeason, isFreeDeliveryOffer } from './freeDeliveryDays';

export { isChristmasSeason };

/** True during the Christmas window; re-checked every minute so an open tab flips at midnight. */
export function useChristmasSeason(): boolean {
  return useLiveFlag(isChristmasSeason);
}

/** True while delivery is free every day (till 30 Dec 2026). */
export function useFreeDeliveryOffer(): boolean {
  return useLiveFlag(isFreeDeliveryOffer);
}

function useLiveFlag(check: () => boolean): boolean {
  const [on, setOn] = useState(() => check());
  useEffect(() => {
    const id = window.setInterval(() => setOn(check()), 60 * 1000);
    return () => clearInterval(id);
  }, [check]);
  return on;
}
