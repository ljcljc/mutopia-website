import { useEffect, useReducer } from "react";

type Coupon = { status: string; expires_at: string };

// Only schedule the next change on screen. Browser timers cannot cover
// the full 30-day coupon lifetime in one go and may pause in the background.
export function useCouponClock(coupons: Coupon[]) {
  const [tick, wake] = useReducer((value: number) => value + 1, 0);
  const now = Date.now();
  const next = coupons.reduce((earliest, item) => {
    const end = Date.parse(item.expires_at);
    return item.status === "active" && end > now
      ? Math.min(end, earliest)
      : earliest;
  }, Infinity);

  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const delay = Math.min(2147483647, Math.max(0, next - Date.now()));
    const timer = window.setTimeout(wake, delay);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [next, tick]);

  return now;
}
