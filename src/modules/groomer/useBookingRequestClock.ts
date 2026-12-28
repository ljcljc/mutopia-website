import { useEffect } from "react";

// Keep the usual minute tick, waking earlier when a visible request expires.
export function useBookingRequestClock(nextExpiry: number, now: Date, setNow: (value: Date) => void) {
  useEffect(() => {
    const delay = Math.max(0, Math.min(60_000, nextExpiry - Date.now()));
    const timer = window.setTimeout(() => setNow(new Date()), delay);
    return () => window.clearTimeout(timer);
  }, [nextExpiry, now, setNow]);
}
