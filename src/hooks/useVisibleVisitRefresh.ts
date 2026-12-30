import { useLayoutEffect } from "react";

// Read only. Each caller also guards against a pending request so a focus
// event and the timer cannot start two reads or repeat an AI retry.
export function useVisibleVisitRefresh(read: (() => void) | null, delay: number | null) {
  // Subscribe before the first paint so a focus or pageshow event during
  // restoration cannot slip between rendering the form and attaching listeners.
  useLayoutEffect(() => {
    if (!read) return;
    let timer: number | undefined;
    const refresh = () => { if (!document.hidden) read(); };
    const schedule = () => {
      window.clearInterval(timer);
      if (delay !== null && !document.hidden) timer = window.setInterval(refresh, delay);
    };
    const resume = () => { schedule(); refresh(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    schedule();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", restore);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", restore);
    };
  }, [read, delay]);
}
