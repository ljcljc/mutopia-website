import { siteLocale } from "@/i18n/language";

// Dates here are calendar days in the service region, independent of the device time zone.
export function careToday() {
  const now = new Date();
  // Older device timezone databases still roll the clock back in November.
  // BC's year-round UTC-7 started on 2026-03-08 (news.gov.bc.ca/33415).
  if (now.getTime() >= Date.parse("2026-03-08T10:00:00Z")) {
    return new Date(now.getTime() - 7 * 3_600_000).toISOString().slice(0, 10);
  }
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Vancouver" }).format(now);
}

export function isCareDate(value: string | null, today = careToday()): value is string {
  if (!value || !/^\d{4}-\d\d-\d\d$/.test(value) || value < "0001-01-28" || value > today) return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function shiftDay(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function careDateLabel(day: string, year = true) {
  return new Date(day + "T00:00:00Z").toLocaleDateString(siteLocale(), {
    timeZone: "UTC", month: "short", day: "numeric", year: year ? "numeric" : undefined,
  });
}

export function dailyLink(petId: number, day: string, end: string) {
  return `/account/companion?scenario=daily&pet_id=${petId}&log_date=${day}&end_date=${end}`;
}
