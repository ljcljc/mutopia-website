import { useSiteText, uiText } from "@/i18n/language";
import { useBookingRequestClock } from "../useBookingRequestClock";
import { bookingRequestExpiry } from "@/modules/groomer/bookingRequestExpiry";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Icon } from "@/components/common/Icon";
import { Spinner } from "@/components/common/Spinner";
import { PageLoadingCard } from "@/modules/groomer/components/PageLoadingCard";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import DEFAULT_PET_AVATAR from "@/assets/icons/icon-pet-avatar-placeholder.svg";
import { useIsMobile } from "@/components/ui/use-mobile";
import { cn } from "@/components/ui/utils";
import {
  BookingRequestInteraction,
  type BookingRequestDecisionTimeOption,
} from "@/modules/groomer/components/BookingRequestContent";
import {
  CancelAppointmentModal,
  type CancelAppointmentFormData,
} from "@/modules/groomer/components/CancelAppointmentModal";
import { HistoryDetailsModal, type HistoryDetailsAppointment } from "@/modules/groomer/components/HistoryDetailsModal";
import { GroomerUpNextCard, type GroomerUpNextAppointment } from "@/modules/groomer/components/GroomerUpNextCard";
import { useGroomerMyWorkStore } from "@/modules/groomer/stores/myWorkStore";
import { formatGroomerTimeLabel, shouldShowCancelAppointment, shouldShowStartTravel } from "@/modules/groomer/utils/time";
import { buildImageUrl } from "@/lib/api";
import { HttpError } from "@/lib/http";
import { formatPreferredTimeSlotLocal, serviceTimeZoneLabel } from "@/lib/localDateTime";

type WorkTab = "schedule" | "history";
type CalendarMode = "collapsed" | "week" | "month";
type HistoryBadgeTone = "service" | "success" | "warning" | "neutral";

type CalendarDay = {
  dateKey: string;
  day: string;
  isPast: boolean;
  isToday: boolean;
  isOutsideMonth?: boolean;
  green: boolean;
  yellow: boolean;
};

type PendingJobCard = GroomerUpNextAppointment & {
  id: string;
  bookingId: number;
  invitationId: number;
  canProposeNewTime: boolean;
  proposalSlots: string[];
  proposedTimeOptions: BookingRequestDecisionTimeOption[];
  businessTimezone?: string;
  invitationStatus: string;
  receivedAtLabel: string;
  expiresInLabel?: string;
  requestDeadline?: number;
};

type UpNextCard = GroomerUpNextAppointment & {
  id: string;
  bookingId: number;
  scheduledTime: string;
  status?: string;
};

type ScheduleSection = {
  id: string;
  label: string;
  dateKey: string;
  pendingJobs: PendingJobCard[];
  upNext: UpNextCard[];
};

type HistoryBadge = {
  label: string;
  tone: HistoryBadgeTone;
};

type HistoryAppointmentCard = {
  id: string;
  bookingId: number;
  detailUri?: string;
  date: string;
  petName: string;
  breed: string;
  amount: string;
  badges: HistoryBadge[];
};

type HistorySection = {
  id: string;
  label: string;
  appointments: HistoryAppointmentCard[];
};

const WEEKDAY_SHORT_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_FULL_LABELS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
const MONTH_SHORT_LABELS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"] as const;
const HISTORY_PAGE_SIZE = 20;
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function getItems(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data.map(asRecord);
  const record = asRecord(data);
  if (Array.isArray(record.items)) return record.items.map(asRecord);
  return [];
}

function getArray(source: Record<string, unknown>, key: string): Record<string, unknown>[] {
  const value = source[key];
  return Array.isArray(value) ? value.map(asRecord) : [];
}

function getDecisionTimeOptions(source: Record<string, unknown>): BookingRequestDecisionTimeOption[] {
  return getArray(source, "time_options")
    .map((option) => {
      const date = getString(option, ["date"]);
      const slot = getString(option, ["slot"]).toLowerCase();
      const time = getString(option, ["time"]);
      const datetimeLocal = getString(option, ["datetime_local"]) || (date && time ? `${date} ${time}` : "");
      if (!date || (slot !== "am" && slot !== "pm") || !time) return null;
      return { date, slot, time, datetime_local: datetimeLocal };
    })
    .filter((option): option is BookingRequestDecisionTimeOption => Boolean(option));
}

function getString(source: Record<string, unknown>, keys: string[], fallback: string = ""): string {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return fallback;
}

function getNumber(source: Record<string, unknown>, keys: string[], fallback: number = 0): number {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

function getNestedRecord(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  for (const key of keys) {
    const value = source[key];
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  }
  return {};
}

function parseDateKey(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function parseDate(value: string): Date | null {
  if (!value) return null;
  const dateKey = parseDateKey(value);
  if (dateKey) return dateKey;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getMondayFirstWeekIndex(date: Date) {
  return (date.getDay() + 6) % 7;
}

function getStartOfWeek(date: Date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(date.getDate() - getMondayFirstWeekIndex(date));
  return start;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(date.getDate() + days);
  return next;
}

function isSameDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatMonthYear(date: Date) {
  return `${MONTH_SHORT_LABELS[date.getMonth()].charAt(0)}${MONTH_SHORT_LABELS[date.getMonth()].slice(1).toLowerCase()} ${date.getFullYear()}`;
}

function formatScheduleSectionLabel(date: Date, today: Date) {
  const weekday = WEEKDAY_FULL_LABELS[getMondayFirstWeekIndex(date)];
  const month = MONTH_SHORT_LABELS[date.getMonth()];
  const base = `${weekday}, ${month} ${date.getDate()}`;
  if (isSameDay(date, today)) return `TODAY - ${base}`;
  if (isSameDay(date, addDays(today, 1))) return `TOMORROW - ${base}`;
  return base;
}

function formatShortDate(value: string): string {
  const parsed = parseDate(value);
  if (!parsed) return value || "-";
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatMonthSectionLabel(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" }).toUpperCase();
}

function formatTimeLabel(value: string): string {
  return formatGroomerTimeLabel(value, "--");
}

function formatReceivedAtLabel(value: string): string {
  if (!value) return "--";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "--";
  return parsed.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function formatAmount(value: unknown, fallback = "-") {
  if (value === null || value === undefined || value === "") return fallback;
  const raw = typeof value === "number" ? value.toFixed(2) : String(value);
  return raw.startsWith("$") ? raw : `$${raw}`;
}

function formatAmountLabel(source: Record<string, unknown>): string {
  const price = getNestedRecord(source, ["price"]);
  const raw =
    getString(source, ["amount", "final_amount", "payable_amount", "deposit_amount"]) ||
    getString(price, ["final_amount", "paid_total", "payable_amount"]);
  return formatAmount(raw);
}

function formatDurationLabel(source: Record<string, unknown>): string {
  const explicit = getString(source, ["duration", "duration_text", "estimated_duration", "service_time"]);
  if (explicit) return explicit.toLowerCase().includes("duration") || explicit.toLowerCase().includes("est.") ? explicit : `Est. duration: ${explicit}`;
  const minutes = getNumber(source, ["estimated_duration_minutes", "duration_minutes", "service_duration_minutes"]);
  if (minutes > 0) return `Est. duration: ${minutes} minutes`;
  return "Est. duration: --";
}

function formatStatusLabel(status: string): string {
  if (!status) return "Unknown";
  return status
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function normalizeStatus(status?: string): string {
  return (status ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function isAwaitingClientConfirmation(status?: string): boolean {
  const normalized = normalizeStatus(status);
  return normalized === "awaiting_client_confirmation" || normalized === "awaiting_customer_confirmation";
}

function getStatusTone(label: string): HistoryBadgeTone {
  const normalized = label.toLowerCase();
  if (normalized.includes("complete")) return "success";
  if (normalized.includes("terminate") || normalized.includes("cancel") || normalized.includes("refund")) return "warning";
  return "neutral";
}

function formatPreferredTimeSlotLabel(slot: Record<string, unknown>): string {
  return formatPreferredTimeSlotLocal(slot) ?? "";
}

function mapPendingJob(item: Record<string, unknown>, dateKey: string, now: number): PendingJobCard | null {
  const expiry = bookingRequestExpiry(item, now);
  if (expiry.expired) return null;
  const bookingId = getNumber(item, ["booking_id", "id"], 0);
  const invitationId = getNumber(item, ["invitation_id"], 0);
  const petName = getString(item, ["pet_name"], "Pet");
  const proposalSlots = getArray(item, "preferred_time_slots").map(formatPreferredTimeSlotLabel).filter(Boolean);
  const createdAt = getString(item, ["created_at"]);

  return {
    id: `pending-${invitationId || bookingId || `${dateKey}-${petName}`}`,
    bookingId,
    invitationId,
    canProposeNewTime: item.can_propose_new_time !== false,
    petName,
    breed: getString(item, ["pet_breed", "breed"], "Breed"),
    owner: getString(item, ["owner_name"], "Pet owner"),
    avatarUrl: buildImageUrl(getString(item, ["pet_avatar", "avatar", "avatar_url"])) || DEFAULT_PET_AVATAR,
    address: getString(item, ["service_address", "address"], "Address unavailable"),
    service: getString(item, ["service_name", "service_type"], "Service"),
    duration: formatDurationLabel(item),
    time: "Pending",
    proposalSlots,
    proposedTimeOptions: getDecisionTimeOptions(item),
    businessTimezone: getString(item, ["business_timezone"]),
    invitationStatus: getString(item, ["invitation_status", "status"]),
    receivedAtLabel: formatReceivedAtLabel(createdAt),
    expiresInLabel: expiry.label,
    requestDeadline: expiry.deadline,
  };
}

function mapUpNext(item: Record<string, unknown>, dateKey: string): UpNextCard {
  const bookingId = getNumber(item, ["id", "booking_id"], 0);
  const petName = getString(item, ["pet_name"], "Pet");
  const scheduledTime = getString(item, ["scheduled_time_utc", "scheduled_time", "appointment_time", "time"]);
  const serviceScheduledTime = getString(item, ["service_scheduled_time", "scheduled_time", "appointment_time", "time"]);
  const status = getString(item, ["status"]);
  return {
    id: `upnext-${bookingId || `${dateKey}-${petName}`}`,
    bookingId,
    petName,
    breed: getString(item, ["pet_breed", "breed"], "Breed"),
    owner: getString(item, ["owner_name", "user_name"], "Pet owner"),
    avatarUrl: buildImageUrl(getString(item, ["pet_avatar", "avatar", "avatar_url"])) || DEFAULT_PET_AVATAR,
    address: getString(item, ["service_address", "address"], "Address unavailable"),
    service: getString(item, ["service_name", "service_type"], "Service"),
    duration: formatDurationLabel(item),
    time: [formatTimeLabel(serviceScheduledTime), serviceTimeZoneLabel(serviceScheduledTime, getString(item, ["business_timezone"]))]
      .filter(Boolean).join(" "),
    businessTimezone: getString(item, ["business_timezone"]),
    previousBusinessTimezone: getString(item, ["previous_business_timezone"]),
    scheduledTime,
    status,
  };
}

function mapCalendarDays(myWork: Record<string, unknown>, today: Date): CalendarDay[] {
  return getArray(myWork, "calendar").map((item) => {
    const dateKey = getString(item, ["date"]);
    const parsed = parseDateKey(dateKey);
    return {
      dateKey,
      day: parsed ? String(parsed.getDate()) : dateKey.slice(-2),
      isPast: Boolean(item.is_past),
      isToday: Boolean(item.is_today) || (parsed ? isSameDay(parsed, today) : false),
      green: Boolean(item.green),
      yellow: Boolean(item.yellow),
    };
  });
}

function buildMonthCalendarDays(days: CalendarDay[]): Array<CalendarDay | null> {
  const firstDay = days[0] ? parseDateKey(days[0].dateKey) : null;
  const leadingEmptyDays = firstDay ? getMondayFirstWeekIndex(firstDay) : 0;
  return [...Array.from({ length: leadingEmptyDays }, () => null), ...days];
}

function buildWeekCalendarDays(days: CalendarDay[], today: Date): CalendarDay[] {
  const calendarByDateKey = new Map(days.map((day) => [day.dateKey, day]));
  const startOfWeek = getStartOfWeek(today);

  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(startOfWeek, index);
    const dateKey = toDateKey(date);
    const calendarDay = calendarByDateKey.get(dateKey);
    if (calendarDay) return calendarDay;

    return {
      dateKey,
      day: String(date.getDate()),
      isPast: date < today && !isSameDay(date, today),
      isToday: isSameDay(date, today),
      isOutsideMonth: true,
      green: false,
      yellow: false,
    };
  });
}

function mapScheduleSections(myWork: Record<string, unknown>, today: Date, now: number): ScheduleSection[] {
  return getArray(myWork, "schedule_sections").map((section) => {
    const dateKey = getString(section, ["date"]);
    const date = parseDateKey(dateKey) ?? today;
    return {
      id: `schedule-${dateKey}`,
      label: formatScheduleSectionLabel(date, today),
      dateKey,
      pendingJobs: getArray(section, "pending_jobs").map((item) => mapPendingJob(item, dateKey, now))
        .filter((job): job is PendingJobCard => job !== null),
      upNext: getArray(section, "up_next").map((item) => mapUpNext(item, dateKey)),
    };
  });
}

function mapHistoryAppointment(item: Record<string, unknown>): HistoryAppointmentCard {
  const bookingId = getNumber(item, ["booking_id", "id"], 0);
  const historyItemId = getNumber(item, ["id"], bookingId);
  const historyItemType = getString(item, ["history_item_type"], "booking");
  const serviceLabel = getString(item, ["service_name", "service_type"], "Service");
  const statusLabel = getString(item, ["status_label"]) || formatStatusLabel(getString(item, ["status"], "Unknown"));

  return {
    id: `history-${historyItemType}-${historyItemId || bookingId || Math.random().toString(36).slice(2)}`,
    bookingId,
    detailUri: getString(item, ["detail_uri"]) || undefined,
    date: getString(item, ["date"]) || formatShortDate(getString(item, ["scheduled_time", "created_at"])),
    petName: getString(item, ["pet_name"], "Pet"),
    breed: getString(item, ["pet_breed", "breed"], "Breed"),
    amount: formatAmountLabel(item),
    badges: [
      { label: serviceLabel, tone: "service" },
      { label: statusLabel, tone: getStatusTone(statusLabel) },
    ],
  };
}

function groupHistoryAppointments(items: HistoryAppointmentCard[], sourceRecords: Record<string, unknown>[]): HistorySection[] {
  const grouped = new Map<string, HistorySection>();
  items.forEach((appointment, index) => {
    const source = sourceRecords[index] ?? {};
    const parsed = parseDate(getString(source, ["scheduled_time", "created_at"]));
    const label = getString(source, ["month"]) || (parsed ? formatMonthSectionLabel(parsed) : "HISTORY");
    const section = grouped.get(label);
    if (section) {
      section.appointments.push(appointment);
      return;
    }
    grouped.set(label, {
      id: `history-section-${label.toLowerCase().replace(/\s+/g, "-")}`,
      label,
      appointments: [appointment],
    });
  });
  return Array.from(grouped.values());
}

function getInvitationErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpError) {
    const data = error.data && typeof error.data === "object" && !Array.isArray(error.data) ? (error.data as { error?: string }) : null;
    if (typeof data?.error === "string" && data.error.trim()) return data.error.trim();
    if (error.message.trim()) return error.message.trim();
  }
  return fallback;
}

function SegmentControl({ activeTab, onChange }: { activeTab: WorkTab; onChange: (tab: WorkTab) => void }) {
  const tx = useSiteText();
  return (
    <div className="rounded-full border border-[rgba(255,255,255,0.16)] bg-[rgba(255,255,255,0.04)] p-[2px]">
      <div className="grid grid-cols-2 gap-1">
        {[
          { key: "schedule" as const, label: "Schedule" },
          { key: "history" as const, label: "History" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            className={cn(
              "h-9 rounded-full px-4 font-comfortaa text-[14px] font-medium leading-[21px] transition-colors cursor-pointer",
              activeTab === tab.key ? "bg-white text-[#4A2C55]" : "text-[#F3EAF7]",
            )}
          >
            {tx(tab.label)}
          </button>
        ))}
      </div>
    </div>
  );
}

function DateSectionHeader({ label }: { label: string }) {
  const tx = useSiteText();
  return (
    <div className="flex items-center gap-3">
      <p className="shrink-0 font-comfortaa text-[12px] font-bold uppercase leading-[18px] tracking-[0.6px] text-[rgba(255,255,255,0.7)]">{tx(label)}</p>
      <div className="h-px flex-1 bg-[rgba(255,255,255,0.5)]" />
    </div>
  );
}

function HistorySearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const tx = useSiteText();
  return (
    <label className="flex h-[42px] w-full items-center gap-2 rounded-full border border-[rgba(255,255,255,0.2)] bg-[rgba(255,255,255,0.1)] px-[12px]">
      <Icon name="search" className="size-5 shrink-0 text-white" aria-hidden="true" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={tx("Search past work by pet name...")}
        className="w-full bg-transparent font-comfortaa text-[14px] leading-[21px] text-white outline-none placeholder:text-white"
      />
    </label>
  );
}

function CalendarDots({ day }: { day: CalendarDay }) {
  return (
    <div className="mt-[7px] flex min-h-[8px] items-center gap-[3px]">
      {day.green ? <span className="size-[6px] rounded-full bg-[#27AE60]" /> : null}
      {day.yellow ? <span className="size-[6px] rounded-full bg-[#F59E0B]" /> : null}
    </div>
  );
}

function CalendarOverviewCard({
  mode,
  monthLabel,
  weekDays,
  monthDays,
  onCollapse,
  onExpandMonth,
  onShowWeek,
  onDateClick,
  selectedDateKey,
}: {
  mode: Exclude<CalendarMode, "collapsed">;
  monthLabel: string;
  weekDays: CalendarDay[];
  monthDays: Array<CalendarDay | null>;
  onCollapse: () => void;
  onExpandMonth: () => void;
  onShowWeek: () => void;
  onDateClick: (day: CalendarDay) => void;
  selectedDateKey: string;
}) {
  const tx = useSiteText();
  const selectedMonthDay = monthDays.find((day) => day?.dateKey === selectedDateKey);
  const selectedMonthWeekdayIndex = selectedMonthDay ? getMondayFirstWeekIndex(parseDate(selectedMonthDay.dateKey) ?? new Date()) : -1;

  const renderDayButton = (day: CalendarDay) => {
    const isDisabled = day.isPast || day.isOutsideMonth;
    const isSelected = day.dateKey === selectedDateKey;

    return (
      <>
        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onDateClick(day)}
          aria-label={tx("{0}, completed {1}, upcoming {2}", day.dateKey, day.green ? "yes" : "no", day.yellow ? "yes" : "no")}
          className={cn(
            "flex size-10 items-center justify-center rounded-full font-comfortaa text-[14px] font-bold leading-[21px] transition-transform active:scale-[0.96]",
            isSelected ? "bg-[#DE6A07] text-white shadow-[0px_4px_5px_rgba(222,106,7,0.3)] cursor-pointer" : "text-[#8B6357]",
            isDisabled && !isSelected ? "cursor-default opacity-40" : !isSelected ? "hover:bg-[#FFF5EC] cursor-pointer" : "",
          )}
        >
          {day.day}
        </button>
        <CalendarDots day={day} />
      </>
    );
  };

  return (
    <div className="rounded-[24px] border border-[rgba(139,99,87,0.05)] bg-white px-4 py-3 shadow-[0px_4px_8px_rgba(139,99,87,0.06)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[#DE6A07]">
          <Icon name="calendar" size={15} aria-hidden="true" />
          <p className="font-comfortaa text-[16px] font-bold leading-6 text-[#8B6357]">{monthLabel}</p>
        </div>
        <button type="button" onClick={onCollapse} className="flex size-6 items-center justify-center cursor-pointer" aria-label={tx("Collapse calendar")}>
          <Icon name="chevron-down" size={16} className="text-[#F08A12]" aria-hidden="true" />
        </button>
      </div>

      {mode === "week" ? (
        <>
          <div className="mt-[14px] grid grid-cols-7 gap-y-[10px]">
            {weekDays.map((day, index) => (
              <div key={`${day.dateKey}-${index}`} className="flex flex-col items-center">
                <span
                  className={cn(
                    "font-comfortaa text-[12px] font-bold leading-[18px]",
                    day.dateKey === selectedDateKey ? "text-[#DE6A07]" : "text-[rgba(139,99,87,0.5)]",
                  )}
                >
                  {tx(WEEKDAY_SHORT_LABELS[index])}
                </span>
                <div className="mt-[7px] flex flex-col items-center">{renderDayButton(day)}</div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onExpandMonth}
            className="mx-auto mt-[2px] block font-comfortaa text-[13px] leading-[19.5px] text-[#7F5B7A] underline underline-offset-[2px] sm:mx-0 sm:ml-auto sm:mt-3 cursor-pointer"
          >
            {tx("See all dates")}
          </button>
        </>
      ) : (
        <>
          <div className="mt-[14px]">
            <div className="grid grid-cols-7 gap-y-2">
              {WEEKDAY_SHORT_LABELS.map((label, index) => {
                const isSelectedWeekday = selectedMonthWeekdayIndex === index;
                return (
                  <div key={label} className="flex justify-center">
                    <span
                      className={cn(
                        "font-comfortaa text-[12px] font-bold leading-[18px]",
                        isSelectedWeekday ? "text-[#DE6A07]" : "text-[rgba(139,99,87,0.5)]",
                      )}
                    >
                      {tx(label)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-[6px] grid grid-cols-7 gap-y-[10px]">
              {monthDays.map((day, index) =>
                day ? (
                  <div key={day.dateKey} className="flex flex-col items-center">
                    {renderDayButton(day)}
                  </div>
                ) : (
                  <div key={`empty-${index}`} />
                ),
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onShowWeek}
            className="mx-auto mt-[10px] block font-comfortaa text-[13px] leading-[19.5px] text-[#7F5B7A] underline underline-offset-[2px] sm:mx-0 sm:ml-auto cursor-pointer"
          >
            {tx("Show week dates")}
          </button>
        </>
      )}
    </div>
  );
}

function HistoryBadgeView({ badge }: { badge: HistoryBadge }) {
  const tx = useSiteText();
  const toneClasses: Record<HistoryBadgeTone, string> = {
    service: "border border-[#4C4C4C] bg-white text-[#4C4C4C]",
    success: "bg-[#DCFCE7] text-[#27AE60]",
    warning: "bg-[rgba(245,158,11,0.1)] text-[#F59E0B]",
    neutral: "bg-[rgba(139,99,87,0.05)] text-[#8B6357]",
  };

  return (
    <div className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2", toneClasses[badge.tone])}>
      {badge.tone === "success" ? <Icon name="check-green" className="size-[14px]" aria-hidden="true" /> : null}
      {badge.tone === "warning" ? <Icon name="clock" className="size-[14px] text-[#F59E0B]" aria-hidden="true" /> : null}
      <span className="font-comfortaa text-[10px] font-bold leading-[14px]">{tx(badge.label)}</span>
    </div>
  );
}

function HistoryAppointmentItem({
  appointment,
  onViewHealthDetails,
}: {
  appointment: HistoryAppointmentCard;
  onViewHealthDetails: (appointment: HistoryAppointmentCard) => void;
}) {
  return (
    <article className="rounded-[24px] border border-[rgba(139,99,87,0.05)] bg-white px-[20px] pb-[20px] pt-[20px] shadow-[0px_4px_16px_rgba(139,99,87,0.06)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-comfortaa text-[13px] font-bold leading-[19.5px] text-[rgba(139,99,87,0.6)]">{appointment.date}</p>
          <h3 className="mt-1 font-comfortaa text-[18px] font-bold leading-[22.5px] text-[#8B6357]">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onViewHealthDetails(appointment);
              }}
              className="underline underline-offset-2 cursor-pointer"
            >
              {appointment.petName}
            </button>
            <span className="font-medium text-[rgba(139,99,87,0.6)]">{` (${appointment.breed})`}</span>
          </h3>
        </div>
        <p className="shrink-0 font-comfortaa text-[20px] font-bold leading-[30px] text-[#DE6A07]">{appointment.amount}</p>
      </div>

      <div className="mt-3 flex flex-wrap gap-3">
        {appointment.badges.map((badge) => (
          <HistoryBadgeView key={`${appointment.id}-${badge.label}`} badge={badge} />
        ))}
      </div>
    </article>
  );
}

function BookingRequestCard({
  request,
  isHighlighted,
  onConfirmOriginalTime,
  onProposeNewTime,
  onDecline,
}: {
  request: PendingJobCard;
  isHighlighted?: boolean;
  onConfirmOriginalTime: (request: PendingJobCard, confirmedTime: BookingRequestDecisionTimeOption) => Promise<void>;
  onProposeNewTime: (request: PendingJobCard, timeOptions: BookingRequestDecisionTimeOption[]) => Promise<void>;
  onDecline: (request: PendingJobCard) => Promise<void>;
}) {
  const tx = useSiteText();
  const [isExpanded, setIsExpanded] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);

  // Scroll to highlighted card on mount
  useEffect(() => {
    if (isHighlighted && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [isHighlighted]);

  return (
    <article
      ref={cardRef}
      className={cn(
        "relative overflow-hidden rounded-[14px] bg-[#A86140] px-[18px] pb-5 pt-4 shadow-[0px_10px_18px_rgba(0,0,0,0.16)]",
        isHighlighted && "ring-4 ring-[#DE6A07] ring-offset-2 ring-offset-[#fffbf5]"
      )}
    >
      <span className="absolute inset-y-0 left-0 w-[6px] bg-[#DE6A07]" aria-hidden="true" />

      <div className="flex items-start justify-between gap-3">
        <div className="font-comfortaa font-bold">
          <p className="text-[12px] leading-[14px] text-white/70">{tx("Received at")}</p>
          <p className="text-[16px] leading-[20px] text-white">{request.receivedAtLabel}</p>
        </div>
        <div className="inline-flex items-center gap-1 rounded-full bg-white px-[12px] py-[6px] shadow-[0px_4px_8px_rgba(255,255,255,0.12)]">
          <Icon name="clock" size={12} className="text-[#F08A12]" aria-hidden="true" />
          <span className="font-comfortaa text-[11px] font-bold leading-[16.5px] text-[#DE6A07]">{tx("Pending")}</span>
        </div>
      </div>

      {isExpanded ? (
        <div className="mt-3 rounded-[16px] bg-white px-5 py-5 shadow-[0px_4px_16px_rgba(139,99,87,0.06)]">
          <p className="font-comfortaa text-[12px] leading-[18px] tracking-[0.5px] text-[#8B6357]">{tx("BOOKING REQUEST")}</p>
          <h3 className="mt-1 font-comfortaa text-[20px] font-bold leading-[30px] text-[#4A2C55]">{tx("Confirm appointment")}</h3>
          <div className="mt-4">
            <BookingRequestInteraction
              request={request}
              expanded={isExpanded}
              onToggleExpanded={() => setIsExpanded((current) => !current)}
              passAppointmentContextLabel="MY WORK > BOOKING REQUEST"
              passAppointmentReturnLabel="Back to my work"
              onConfirmOriginalTime={onConfirmOriginalTime}
              onProposeNewTime={onProposeNewTime}
              onDecline={onDecline}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsExpanded((current) => !current)}
          aria-expanded={isExpanded}
          aria-label={tx("Expand booking request")}
          className="mt-3 w-full rounded-[10px] bg-[#F8F7F3] px-3 py-[11px] text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <img src={request.avatarUrl} alt={request.petName} className="size-[50px] rounded-full object-cover" />
            <div className="min-w-0 flex-1">
              <p className="font-comfortaa text-[14px] leading-[21px] text-[#4A2C55]">
                {request.petName} - {request.breed}
              </p>
              <p className="mt-0.5 font-comfortaa text-[11px] leading-[16.5px] text-[#15A34A]">
                <span aria-hidden="true">• </span>
                {tx("Owner:") + " "}{request.owner}
              </p>
              {request.expiresInLabel ? (
                <div className="mt-[7px] inline-flex rounded-full border border-[#DE1507] px-[10px] py-[4px]">
                  <span className="font-comfortaa text-[11px] leading-[16.5px] text-[#DE1507]">{request.expiresInLabel}</span>
                </div>
              ) : null}
            </div>
            <Icon name="chevron-down" size={14} className="text-[#8B6357]" aria-hidden="true" />
          </div>
        </button>
      )}
    </article>
  );
}

function UpNextAppointmentItem({
  appointment,
  now,
  isCancelingAppointment,
  isStartingTravel,
  onViewHealthDetails,
  onCancelAppointment,
  onStartTravel,
}: {
  appointment: UpNextCard;
  now: Date;
  isCancelingAppointment: boolean;
  isStartingTravel: boolean;
  onViewHealthDetails: (appointment: UpNextCard) => void;
  onCancelAppointment: (appointment: UpNextCard) => void;
  onStartTravel: (appointment: UpNextCard) => void;
}) {
  const tx = useSiteText();
  const showStartTravel = shouldShowStartTravel(appointment.scheduledTime, now, appointment.status);
  const showCancelAppointment = shouldShowCancelAppointment(appointment.scheduledTime, now, appointment.status);
  const waitingForCustomer = isAwaitingClientConfirmation(appointment.status);

  return (
    <GroomerUpNextCard
      appointment={appointment}
      eyebrow={waitingForCustomer ? "BOOKING REQUEST" : undefined}
      title={waitingForCustomer ? tx("Waiting for customer confirmation") : undefined}
      showDuration
      onPetNameClick={() => onViewHealthDetails(appointment)}
      footer={
        <>
          {showStartTravel ? (
            <button
              type="button"
              onClick={() => onStartTravel(appointment)}
              disabled={isStartingTravel}
              className="flex h-[38px] w-full items-center justify-center rounded-full bg-[linear-gradient(180deg,#F7A01B_0%,#F08A12_100%)] font-comfortaa text-[14px] font-bold leading-[21px] text-white shadow-[0px_10px_18px_rgba(240,138,18,0.28)] transition-transform active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isStartingTravel ? <Spinner size="small" color="white" /> : tx("Start Travel")}
            </button>
          ) : null}
          {showCancelAppointment ? (
            <button
              type="button"
              onClick={() => onCancelAppointment(appointment)}
              disabled={isCancelingAppointment || isStartingTravel}
              className="mt-4 flex w-full items-center justify-center font-comfortaa text-[13px] leading-[19.5px] text-[#8B6357] underline underline-offset-[3px] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {tx("Cancel appointment")}
            </button>
          ) : null}
        </>
      }
    />
  );
}

function StatusCard({ title, description }: { title: string; description: string }) {
  const tx = useSiteText();
  return (
    <div className="rounded-[16px] bg-[rgba(255,255,255,0.12)] px-4 py-4 text-white">
      <p className="font-comfortaa text-[16px] font-bold leading-6">{tx(title)}</p>
      <p className="mt-2 font-comfortaa text-[13px] leading-5 text-[rgba(255,255,255,0.8)]">{tx(description)}</p>
    </div>
  );
}

export default function GroomerMyWorkPage() {
  const tx = useSiteText();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const highlightBookingId = searchParams.get("highlight");
  const today = useMemo(() => new Date(), []);
  const todayDateKey = useMemo(() => toDateKey(today), [today]);
  const [now, setNow] = useState(() => new Date());
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const [selectedCalendarDateKey, setSelectedCalendarDateKey] = useState(todayDateKey);
  const {
    myWork,
    history,
    selectedHistoryDetail,
    isLoadingMyWork,
    isLoadingHistory,
    isLoadingHistoryDetail,
    isCancelingAppointment,
    isStartingTravel,
    cancelAppointment,
    fetchMyWork,
    fetchHistory,
    fetchHistoryDetail,
    clearHistoryDetail,
    decideInvitation,
    startTravel,
  } = useGroomerMyWorkStore();

  const openHealthDetails = (bookingId: number) => {
    navigate(`/groomer/bookings/${bookingId}/health-details`);
  };
  const [activeTab, setActiveTab] = useState<WorkTab>("schedule");
  const [calendarMode, setCalendarMode] = useState<CalendarMode>(() =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches ? "week" : "collapsed",
  );
  const [historySearchValue, setHistorySearchValue] = useState("");
  const [debouncedHistorySearch, setDebouncedHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [selectedHistoryAppointment, setSelectedHistoryAppointment] = useState<HistoryDetailsAppointment | null>(null);
  const [appointmentToCancel, setAppointmentToCancel] = useState<UpNextCard | null>(null);
  const [scheduleError, setScheduleError] = useState("");
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    fetchMyWork().catch((error) => {
      console.error("Failed to load groomer my work:", error);
      setScheduleError(uiText("Failed to load schedule."));
    });
  }, [fetchMyWork]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedHistorySearch(historySearchValue.trim()), 300);
    return () => window.clearTimeout(timeoutId);
  }, [historySearchValue]);

  useEffect(() => {
    if (activeTab !== "history") return;
    setHistoryError("");
    setHistoryPage(1);
    fetchHistory({
      pet_name: debouncedHistorySearch || undefined,
      date_to: todayDateKey,
      page: 1,
      page_size: HISTORY_PAGE_SIZE,
    }).catch((error) => {
      console.error("Failed to load groomer history:", error);
      setHistoryError(uiText("Failed to load history."));
    });
  }, [activeTab, debouncedHistorySearch, fetchHistory, todayDateKey]);

  const myWorkRecord = useMemo(() => asRecord(myWork), [myWork]);
  const calendarDays = useMemo(() => mapCalendarDays(myWorkRecord, today), [myWorkRecord, today]);
  const weekCalendarDays = useMemo(() => buildWeekCalendarDays(calendarDays, today), [calendarDays, today]);
  const monthCalendarDays = useMemo(() => buildMonthCalendarDays(calendarDays), [calendarDays]);
  const scheduleSections = useMemo(() => mapScheduleSections(myWorkRecord, today, now.getTime()), [myWorkRecord, today, now]);
  const nextExpiry = Math.min(...scheduleSections.flatMap((section) =>
    section.pendingJobs.map((job) => job.requestDeadline ?? Infinity),
  ));
  useBookingRequestClock(nextExpiry, now, setNow);
  const monthLabel = useMemo(() => {
    const month = asRecord(myWorkRecord.month);
    return getString(month, ["label"]) || formatMonthYear(today);
  }, [myWorkRecord, today]);
  const historySections = useMemo(() => {
    const items = getItems(history);
    const mappedAppointments = items.map((item) => mapHistoryAppointment(item));
    return groupHistoryAppointments(mappedAppointments, items);
  }, [history]);

  const hasScheduleContent = scheduleSections.some((section) => section.pendingJobs.length > 0 || section.upNext.length > 0);
  const hasHistoryAppointments = historySections.some((section) => section.appointments.length > 0);
  const historyTotal = Array.isArray(history) ? history.length : getNumber(asRecord(history), ["total"]);
  const historyCount = getItems(history).length;

  const handleLoadMoreHistory = async () => {
    const nextPage = historyPage + 1;
    setHistoryError("");
    try {
      await fetchHistory({
        pet_name: debouncedHistorySearch || undefined,
        date_to: todayDateKey,
        page: nextPage,
        page_size: HISTORY_PAGE_SIZE,
      }, true);
      setHistoryPage(nextPage);
    } catch (error) {
      console.error("Failed to load more groomer history:", error);
      setHistoryError(tx("Failed to load more history."));
    }
  };

  const handleCalendarDateClick = (day: CalendarDay) => {
    if (day.isPast || day.isOutsideMonth) return;
    setSelectedCalendarDateKey(day.dateKey);
    sectionRefs.current[day.dateKey]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleTabChange = (tab: WorkTab) => {
    setActiveTab(tab);
    setCalendarMode(tab === "schedule" ? (isMobile ? "collapsed" : "week") : isMobile ? "collapsed" : "week");
  };

  const refreshMyWorkAfterAction = async () => {
    await fetchMyWork();
  };

  const handleConfirmOriginalTime = async (request: PendingJobCard, confirmedTime: BookingRequestDecisionTimeOption) => {
    if (!request.invitationId) {
      toast.error(tx("Missing booking invitation"));
      return;
    }
    try {
      const result = await decideInvitation(request.invitationId, {
        action: "confirm_original_time",
        confirmed_time: confirmedTime,
        note: "",
      });
      toast.success(result.waitlisted ? tx("You’re on the waiting list.") : tx("Appointment confirmed"));
      await refreshMyWorkAfterAction();
    } catch (error) {
      console.error("Failed to confirm booking invitation:", error);
      toast.error(getInvitationErrorMessage(error, "Failed to confirm appointment"));
      throw error;
    }
  };

  const handleProposeNewTime = async (request: PendingJobCard, timeOptions: BookingRequestDecisionTimeOption[]) => {
    if (!request.invitationId) {
      toast.error(tx("Missing booking invitation"));
      return;
    }
    try {
      const result = await decideInvitation(request.invitationId, {
        action: "propose_new_time",
        time_options: timeOptions,
        note: "",
      });
      toast.success(result.waitlisted ? tx("You’re on the waiting list.") : tx("New time proposed"));
      await refreshMyWorkAfterAction();
    } catch (error) {
      console.error("Failed to propose new time:", error);
      toast.error(getInvitationErrorMessage(error, "Failed to propose new time"));
      throw error;
    }
  };

  const handleDeclinePendingJob = async (request: PendingJobCard) => {
    if (!request.invitationId) {
      toast.error(tx("Missing booking invitation"));
      return;
    }
    try {
      await decideInvitation(request.invitationId, { action: "decline", note: "" });
      toast.success(tx("Appointment passed"));
      await refreshMyWorkAfterAction();
    } catch (error) {
      console.error("Failed to pass booking invitation:", error);
      toast.error(getInvitationErrorMessage(error, "Failed to pass appointment"));
      throw error;
    }
  };

  const handleStartTravel = async (appointment: UpNextCard) => {
    if (!appointment.bookingId || isStartingTravel || !shouldShowStartTravel(appointment.scheduledTime, now, appointment.status)) return;
    try {
      await startTravel(appointment.bookingId);
      toast.success(tx("Travel started"));
      await refreshMyWorkAfterAction();
    } catch (error) {
      console.error("Failed to start travel:", error);
      toast.error(tx("Failed to start travel"));
    }
  };

  const handleCancelAppointment = async (data: CancelAppointmentFormData) => {
    if (!appointmentToCancel?.bookingId || isCancelingAppointment) return;

    try {
      await cancelAppointment(appointmentToCancel.bookingId, data);
      toast.success(tx("Appointment canceled"));
      setAppointmentToCancel(null);
      await refreshMyWorkAfterAction();
    } catch (error) {
      console.error("Failed to cancel appointment:", error);
      toast.error(tx("Failed to cancel appointment"));
    }
  };

  const openHistoryDetails = async (appointment: HistoryAppointmentCard) => {
    setSelectedHistoryAppointment({
      id: String(appointment.bookingId),
      date: appointment.date,
      petName: appointment.petName,
      breed: appointment.breed,
      serviceLabel: appointment.badges[0]?.label,
    });
    const historyDetailRef = appointment.detailUri || appointment.bookingId;
    if (!historyDetailRef) return;
    try {
      await fetchHistoryDetail(historyDetailRef);
    } catch (error) {
      console.error("Failed to load history detail:", error);
      toast.error(tx("Failed to load history details"));
    }
  };

  const closeHistoryDetails = () => {
    setSelectedHistoryAppointment(null);
    clearHistoryDetail();
  };

  return (
    <div className="min-h-[calc(100vh-64px)] w-full bg-[#633479] px-[calc(20*var(--px393))] pb-[calc(112*var(--px393))] pt-[calc(8*var(--px393))] sm:px-5 sm:pb-28 sm:pt-2">
      <AccountContentContainer>
        <div className="space-y-4">
        <SegmentControl activeTab={activeTab} onChange={handleTabChange} />

        {activeTab === "schedule" ? (
          calendarMode === "collapsed" ? (
            <button
              type="button"
              onClick={() => setCalendarMode("week")}
              className="inline-flex h-9 items-center gap-2 rounded-[12px] border border-[rgba(255,255,255,0.16)] bg-[rgba(255,255,255,0.08)] px-4 font-comfortaa text-[14px] font-medium leading-[21px] text-white cursor-pointer"
            >
              <Icon name="calendar" className="size-4 text-white" aria-hidden="true" />
              <span>{tx("My calendar")}</span>
            </button>
          ) : (
            <CalendarOverviewCard
              mode={calendarMode}
              monthLabel={monthLabel}
              weekDays={weekCalendarDays}
              monthDays={monthCalendarDays}
              onCollapse={() => setCalendarMode("collapsed")}
              onExpandMonth={() => setCalendarMode("month")}
              onShowWeek={() => setCalendarMode("week")}
              onDateClick={handleCalendarDateClick}
              selectedDateKey={selectedCalendarDateKey}
            />
          )
        ) : (
          <HistorySearchField value={historySearchValue} onChange={setHistorySearchValue} />
        )}

        <div className="space-y-5">
          {activeTab === "schedule" ? (
            <>
              {isLoadingMyWork ? <PageLoadingCard label={tx("Loading schedule...")} /> : null}
              {!isLoadingMyWork && scheduleError ? <StatusCard title={tx("Schedule unavailable")} description={scheduleError} /> : null}
              {!isLoadingMyWork && !scheduleError && !hasScheduleContent ? (
                <StatusCard title={tx("No schedule found")} description={tx("There are no pending jobs or appointments for this month.")} />
              ) : null}

              {!isLoadingMyWork && !scheduleError
                ? scheduleSections.map((section) => (
                    <section
                      key={section.id}
                      ref={(element) => {
                        sectionRefs.current[section.dateKey] = element;
                      }}
                      className="scroll-mt-4 space-y-4"
                    >
                      <DateSectionHeader label={section.label} />

                      {section.pendingJobs.length > 0 ? (
                        <div className="space-y-3">
                          {section.pendingJobs.map((request) => (
                            <BookingRequestCard
                              key={request.id}
                              request={request}
                              isHighlighted={highlightBookingId === String(request.bookingId)}
                              onConfirmOriginalTime={handleConfirmOriginalTime}
                              onProposeNewTime={handleProposeNewTime}
                              onDecline={handleDeclinePendingJob}
                            />
                          ))}
                        </div>
                      ) : null}

                      {section.upNext.length > 0 ? (
                        <div className="space-y-3">
                          {section.upNext.map((appointment) => (
                            <UpNextAppointmentItem
                              key={appointment.id}
                              appointment={appointment}
                              now={now}
                              isCancelingAppointment={isCancelingAppointment}
                              isStartingTravel={isStartingTravel}
                              onViewHealthDetails={(selectedAppointment) => openHealthDetails(selectedAppointment.bookingId)}
                              onCancelAppointment={setAppointmentToCancel}
                              onStartTravel={handleStartTravel}
                            />
                          ))}
                        </div>
                      ) : null}

                      {section.pendingJobs.length === 0 && section.upNext.length === 0 ? (
                        <StatusCard title={tx("No bookings")} description={tx("No jobs or appointments are scheduled for this date.")} />
                      ) : null}
                    </section>
                  ))
                : null}
            </>
          ) : (
            <>
              {isLoadingHistory && !hasHistoryAppointments ? <PageLoadingCard label={tx("Loading history...")} /> : null}
              {historyError ? <StatusCard title={tx("History unavailable")} description={historyError} /> : null}
              {!isLoadingHistory && !historyError && !hasHistoryAppointments ? (
                <StatusCard title={tx("No history found")} description={tx("No past bookings match the current filter.")} />
              ) : null}

              {hasHistoryAppointments
                ? historySections.map((section) => (
                    <section key={section.id} className="space-y-4">
                      <DateSectionHeader label={section.label} />
                      {section.appointments.length > 0 ? (
                        <div className="space-y-4">
                          {section.appointments.map((appointment) => (
                            <div
                              key={appointment.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => void openHistoryDetails(appointment)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  void openHistoryDetails(appointment);
                                }
                              }}
                              className="block w-full text-left transition-transform active:scale-[0.99] cursor-pointer"
                            >
                              <HistoryAppointmentItem
                                appointment={appointment}
                                onViewHealthDetails={(selectedAppointment) => openHealthDetails(selectedAppointment.bookingId)}
                              />
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </section>
                  ))
                : null}
              {historyCount < historyTotal ? (
                <button
                  type="button"
                  onClick={() => void handleLoadMoreHistory()}
                  disabled={isLoadingHistory}
                  className="mx-auto block rounded-full bg-white px-6 py-2 font-comfortaa text-[14px] font-bold text-[#633479] disabled:opacity-60"
                >
                  {isLoadingHistory ? tx("Loading...") : tx("Load more")}
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
      </AccountContentContainer>

      <HistoryDetailsModal
        open={selectedHistoryAppointment !== null}
        appointment={selectedHistoryAppointment}
        detail={selectedHistoryDetail}
        isLoading={isLoadingHistoryDetail}
        onClose={closeHistoryDetails}
      />
      <CancelAppointmentModal
        open={appointmentToCancel !== null}
        isSubmitting={isCancelingAppointment}
        title={tx("Cancel appointment")}
        description={tx("Document the reason")}
        notice=""
        submitLabel="Submit"
        onClose={() => setAppointmentToCancel(null)}
        onSubmit={handleCancelAppointment}
      />
    </div>
  );
}
