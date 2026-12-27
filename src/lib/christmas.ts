// The Christmas look is on from 24 Dec 2026 to 31 Dec 2026 (IST); the
// dates are in freeDeliveryDays.ts. After that the
// normal look comes back by itself: no release is needed to switch it off.
import { useEffect, useState } from 'react';
import { isChristmasSeason } from './freeDeliveryDays';

export { isChristmasSeason };

/** True during the Christmas window; re-checked every minute so an open tab flips at midnight. */
export function useChristmasSeason(): boolean {
  const [on, setOn] = useState(() => isChristmasSeason());
  useEffect(() => {
    const id = window.setInterval(() => setOn(isChristmasSeason()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  return on;
}
