import type { VetCycle, VetDate } from "@/lib/api";

export const recordCareLabel: Record<VetDate["kind"], string> = {
  wellness: "Record new checkup",
  parasite: "Record new treatment",
  vaccine: "Record new vaccination",
};

// Use date-only UTC arithmetic, so a change in local clock time cannot shift a reminder.
export function nextCalendarDate(last: string, cycle: VetCycle) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(last)) return "";
  const day = new Date(last + "T00:00:00Z");
  if (
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== last
  )
    return "";
  const monthDelta =
    cycle === "annual"
      ? 12
      : cycle === "senior"
        ? 6
        : cycle === "monthly"
          ? 1
          : 0;
  if (monthDelta) {
    const originalDay = day.getUTCDate();
    day.setUTCDate(1);
    day.setUTCMonth(day.getUTCMonth() + monthDelta);
    const end = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)
    );
    day.setUTCDate(Math.min(originalDay, end.getUTCDate()));
  } else {
    day.setUTCDate(
      day.getUTCDate() + (cycle === "4w" ? 28 : cycle === "8w" ? 56 : 84)
    );
  }
  return day.toISOString().slice(0, 10);
}
