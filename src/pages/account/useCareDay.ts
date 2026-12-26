import { useCallback, useEffect, useState } from "react";
import { careToday, shiftDay } from "./carePeriod";

// Sleep and a restored browser tab can delay the midnight timer. Check again
// when the page returns and synchronously when starting a new daily entry.
export function useCareDay() {
  const [today, setToday] = useState(careToday);
  const refreshDay = useCallback(() => {
    const day = careToday();
    setToday(day);
    return day;
  }, []);

  useEffect(() => {
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      const tomorrow = shiftDay(refreshDay(), 1);
      const remaining = Date.parse(tomorrow + "T00:00:00-07:00") - Date.now();
      timer = window.setTimeout(check, Math.max(1000, remaining));
    };
    check();
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refreshDay]);

  return { today, refreshDay };
}
