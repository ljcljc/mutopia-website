import { useSiteText } from "@/i18n/language";
import { useEffect, useMemo, useState } from "react";
import { Calendar } from "@/components/common/Calendar";
import { Icon } from "@/components/common/Icon";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/components/ui/use-mobile";
import { cn } from "@/components/ui/utils";
import { AvailableTimeCombobox, buildHalfHourOptions } from "@/modules/groomer/components/AvailableTimeCombobox";
import type { BookingRequestDecisionTimeOption } from "@/modules/groomer/components/BookingRequestContent";
import { serviceNowParts, serviceTimeZoneLabel, toLocalDateTimeString } from "@/lib/localDateTime";

interface ProposeNewTimeModalProps {
  open: boolean;
  onClose: () => void;
  initialServiceSlot?: string;
  initialServiceSlots?: string[];
  initialTimeOptions?: BookingRequestDecisionTimeOption[];
  onSubmit?: (timeOptions: BookingRequestDecisionTimeOption[]) => Promise<void> | void;
  onPassAppointment?: () => Promise<void> | void;
  isSubmitting?: boolean;
  businessTimezone?: string;
}

type SelectedTimeEntry = {
  date: string;
  suffix: "AM" | "PM";
  time: string | null;
};

type TimeSuffix = SelectedTimeEntry["suffix"];

const MAX_ENTRIES = 6;
const FIRST_AVAILABLE_MINUTE = 0;
const LAST_AVAILABLE_MINUTE = 23 * 60 + 30;
const PROPOSED_TIME_OPTIONS = buildHalfHourOptions(FIRST_AVAILABLE_MINUTE, LAST_AVAILABLE_MINUTE);

function isPmTime(value: string) {
  const normalized = normalizeTimeInput(value);
  if (!normalized) return false;
  return Number(normalized.split(":")[0]) >= 12;
}

function parseServiceSlot(serviceSlot?: string) {
  if (!serviceSlot) return null;

  const match = serviceSlot.match(/^(\d{4})\.(\d{2})\.(\d{2})\s+(AM|PM)$/);
  if (!match) return null;

  const [, year, month, day, suffix] = match;

  return {
    date: new Date(Number(year), Number(month) - 1, Number(day)),
    suffix: suffix as TimeSuffix,
  };
}

function parseInitialTimeOption(option: BookingRequestDecisionTimeOption): SelectedTimeEntry | null {
  const normalizedTime = normalizeTimeInput(option.time);
  const normalizedSlot = option.slot.toLowerCase();
  if (!option.date || !normalizedTime || (normalizedSlot !== "am" && normalizedSlot !== "pm")) return null;

  return {
    date: option.date,
    suffix: normalizedSlot === "pm" ? "PM" : "AM",
    time: normalizedTime,
  };
}

function buildInitialModalState(
  initialServiceSlots: string[],
  initialTimeOptions: BookingRequestDecisionTimeOption[],
  businessTimezone?: string,
) {
  const serviceNow = serviceNowParts(businessTimezone);
  const now = new Date(serviceNow.year, serviceNow.month - 1, serviceNow.day);
  const initialEntries = initialTimeOptions
    .map(parseInitialTimeOption)
    .filter((entry): entry is SelectedTimeEntry => Boolean(entry))
    .filter((entry, index, entries) =>
      entries.findIndex((candidate) => candidate.date === entry.date && candidate.time === entry.time) === index,
    )
    .slice(0, MAX_ENTRIES);
  const parsedSlots = initialServiceSlots
    .map((slot) => parseServiceSlot(slot))
    .filter((slot): slot is NonNullable<typeof slot> => Boolean(slot))
    .sort((left, right) => left.date.getTime() - right.date.getTime());
  const parsedEntryDate = initialEntries[0] ? parseISODate(initialEntries[0].date) : null;
  const parsedSlot = parsedSlots[0] ?? null;
  const baseDate = parsedEntryDate ?? parsedSlot?.date ?? now;

  return {
    selectedDate: baseDate,
    currentDate: new Date(baseDate.getFullYear(), baseDate.getMonth(), 1),
    selectedEntries: initialEntries,
  };
}

function formatDateToISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseISODate(dateString: string): Date {
  return new Date(`${dateString}T00:00:00`);
}

function formatDateForTag(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

function formatTimeForTag(time: string): string {
  const normalized = normalizeTimeInput(time);
  if (!normalized) return time;

  const [hoursText, minutes] = normalized.split(":");
  const hours24 = Number(hoursText);
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${minutes} ${suffix}`;
}

function normalizeTimeInput(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function buildDecisionTimeOption(entry: SelectedTimeEntry): BookingRequestDecisionTimeOption | null {
  if (!entry.time) return null;

  const normalizedTime = normalizeTimeInput(entry.time);
  if (!normalizedTime) return null;

  return {
    date: entry.date,
    slot: entry.suffix.toLowerCase() as "am" | "pm",
    time: normalizedTime,
    datetime_local: toLocalDateTimeString(entry.date, normalizedTime),
  };
}

export function ProposeNewTimeModal({
  open,
  onClose,
  initialServiceSlot,
  initialServiceSlots,
  initialTimeOptions = [],
  onSubmit,
  onPassAppointment,
  isSubmitting = false,
  businessTimezone,
}: ProposeNewTimeModalProps) {
  const tx = useSiteText();
  const isMobile = useIsMobile();
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedEntries, setSelectedEntries] = useState<SelectedTimeEntry[]>([]);
  const [pendingTime, setPendingTime] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showYearPicker, setShowYearPicker] = useState(false);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const closeCalendarPickers = () => {
    setShowYearPicker(false);
    setShowMonthPicker(false);
  };

  useEffect(() => {
    if (!open) {
      return;
    }

    const initialState = buildInitialModalState(
      initialServiceSlots?.length ? initialServiceSlots : initialServiceSlot ? [initialServiceSlot] : [],
      initialTimeOptions,
      businessTimezone,
    );

    setSelectedDate(initialState.selectedDate);
    setCurrentDate(initialState.currentDate);
    setSelectedEntries(initialState.selectedEntries);
    setPendingTime(initialState.selectedEntries.find((entry) => entry.time)?.time ?? "");
    setValidationError(null);
    closeCalendarPickers();
  }, [initialServiceSlot, initialServiceSlots, initialTimeOptions, businessTimezone, open]);

  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, [open]);

  const remainingSlots = Math.max(0, MAX_ENTRIES - selectedEntries.length);
  const isMaxReached = selectedEntries.length >= MAX_ENTRIES;
  const calendarKey = `${currentDate.getFullYear()}-${currentDate.getMonth()}`;

  const minDate = useMemo(() => {
    const parts = serviceNowParts(businessTimezone, now);
    return new Date(parts.year, parts.month - 1, parts.day);
  }, [businessTimezone, now]);
  const maxDate = useMemo(() => {
    const parts = serviceNowParts(businessTimezone, now);
    return new Date(parts.year, parts.month + 1, 0, 23, 59, 59, 999);
  }, [businessTimezone, now]);

  const availableTimeOptions = useMemo(() => {
    if (!selectedDate || selectedDate > minDate) return PROPOSED_TIME_OPTIONS;
    if (selectedDate < minDate) return [];
    const parts = serviceNowParts(businessTimezone, now);
    const currentMinutes = parts.hour * 60 + parts.minute;
    return PROPOSED_TIME_OPTIONS.filter((time) => {
      const [hour, minute] = time.split(":").map(Number);
      return hour * 60 + minute > currentMinutes;
    });
  }, [businessTimezone, minDate, now, selectedDate]);

  const handleDateChange = (date: Date) => {
    setSelectedDate(date);
    const dateKey = formatDateToISO(date);
    const existingEntry = selectedEntries.find((entry) => entry.date === dateKey);
    setPendingTime(existingEntry?.time ?? "");
  };

  const handleAddTime = (value: string) => {
    setPendingTime(value);
    setValidationError(null);

    if (!selectedDate || !value) {
      return;
    }

    const normalizedTime = normalizeTimeInput(value);
    if (!normalizedTime) return;
    if (!availableTimeOptions.includes(normalizedTime)) {
      setValidationError(tx("Please choose a listed time"));
      return;
    }

    const nextEntry = {
      date: formatDateToISO(selectedDate),
      suffix: (isPmTime(normalizedTime) ? "PM" : "AM") as TimeSuffix,
      time: normalizedTime,
    };

    setSelectedEntries((current) => {
      if (current.some((entry) => entry.date === nextEntry.date && entry.time === nextEntry.time)) return current;

      if (current.length >= MAX_ENTRIES) return current;

      return [...current, nextEntry];
    });
    setPendingTime(normalizedTime);
  };

  const handleRemoveEntry = (entryToRemove: SelectedTimeEntry) => {
    if (selectedDate && formatDateToISO(selectedDate) === entryToRemove.date && pendingTime === entryToRemove.time) {
      setPendingTime("");
    }
    setSelectedEntries((current) =>
      current.filter(
        (entry) =>
          !(
            entry.date === entryToRemove.date &&
            entry.suffix === entryToRemove.suffix &&
            entry.time === entryToRemove.time
          ),
      ),
    );
  };

  const handleSubmit = async () => {
    if (!onSubmit) return;
    if (pendingTime && !availableTimeOptions.includes(normalizeTimeInput(pendingTime) ?? "")) {
      setValidationError(tx("Please choose a listed time"));
      return;
    }

    const timeOptions = selectedEntries
      .map((entry) => buildDecisionTimeOption(entry))
      .filter((entry): entry is BookingRequestDecisionTimeOption => Boolean(entry));

    if (!timeOptions.length) {
      const message = "Please select at least one available time";
      setValidationError(message);
      return;
    }
    await onSubmit(timeOptions);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        overlayClassName={isMobile ? "service-area-dialog-overlay z-[70]!" : "z-[70]!"}
        className={cn(
          "flex flex-col overflow-hidden bg-white p-0 [&>button]:hidden",
          isMobile
            ? "service-area-dialog inset-x-0! bottom-0! top-auto! z-[75]! mx-auto! flex! max-h-[80vh]! w-full! max-w-none! translate-x-0! translate-y-0! gap-0! rounded-b-none rounded-t-[calc(24*var(--px393))] shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)]"
            : "left-1/2! top-1/2! z-[75]! flex! max-h-[80vh]! w-[min(560px,calc(100vw-48px))]! max-w-[560px]! -translate-x-1/2! -translate-y-1/2! gap-0! rounded-[24px] shadow-[0px_24px_60px_rgba(74,44,85,0.16)]",
        )}
      >
        <DialogTitle className="sr-only">{tx("Propose new time")}</DialogTitle>
        <DialogDescription className="sr-only">{tx("Choose up to six dates and times to propose a new appointment window.")}</DialogDescription>

        <div className="flex min-h-0 flex-1 flex-col bg-white" onClick={closeCalendarPickers}>
          <div className="sticky top-0 z-10 shrink-0 bg-white px-[calc(20*var(--px393))] pb-[calc(16*var(--px393))] pt-[calc(20*var(--px393))] sm:px-5 sm:pb-4 sm:pt-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-comfortaa text-[12px] font-bold leading-[18px] text-[#8B6357]">{tx("Dashboard > BOOKING REQUEST")}</p>
                <h3 className="mt-1 font-comfortaa text-[20px] font-bold leading-[30px] text-[#4A2C55]">{tx("Propose new time")}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex size-5 shrink-0 items-center justify-center text-[#8B6357] transition-colors hover:text-[#6E4F46] cursor-pointer"
                aria-label={tx("Close propose new time dialog")}
              >
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-[calc(20*var(--px393))] pb-[calc(20*var(--px393))] sm:px-5 sm:pb-5">
            <div className="rounded-[12px] border border-[#BBF7D0] bg-[#F0FDF4] p-3">
              <p className="font-comfortaa text-[14px] font-bold leading-[22px] text-[#4A3C2A]">{tx("Select date and time")}</p>
              <p className="mt-1 font-comfortaa text-[12.25px] leading-[17.5px] text-[#4A5565]">
                {tx("Choose up to 6 proposed times in the service area's time zone")}
                {businessTimezone ? ` (${serviceTimeZoneLabel(`${formatDateToISO(selectedDate ?? minDate)} 12:00`, businessTimezone)})` : ""}
              </p>

              {(initialServiceSlots?.length || initialServiceSlot) ? (
                <div className="mt-3 font-comfortaa text-[12px] leading-5 text-[#4A3C2A]">
                  <span className="font-bold">{tx("Customer requested:") + " "}</span>
                  {(initialServiceSlots?.length ? initialServiceSlots : [initialServiceSlot]).join(", ")}
                </div>
              ) : null}

              <div className="mt-3 rounded-[16px] bg-white px-4 py-3" onClick={(event) => event.stopPropagation()}>
                <Calendar
                  key={calendarKey}
                  currentDate={currentDate}
                  onDateChange={handleDateChange}
                  selectedDate={selectedDate}
                  minDate={minDate}
                  maxDate={maxDate}
                  allowOutsideMonthSelection
                  onMonthChange={(year, month) => setCurrentDate(new Date(year, month, 1))}
                  showYearPicker={showYearPicker}
                  showMonthPicker={showMonthPicker}
                  onShowYearPickerChange={setShowYearPicker}
                  onShowMonthPickerChange={setShowMonthPicker}
                  variant="compact"
                  className="shadow-none"
                />
              </div>

              <div className="mt-3 w-[167px]">
                <p className="mb-2 font-comfortaa text-[12px] font-bold leading-4 text-[#4A3C2A]">{tx("Available time (multiple)")}</p>
                <AvailableTimeCombobox
                  value={pendingTime}
                  onValueChange={handleAddTime}
                  options={availableTimeOptions}
                  selectedValues={selectedEntries
                    .filter((entry) => selectedDate && entry.date === formatDateToISO(selectedDate))
                    .map((entry) => entry.time)
                    .filter((time): time is string => Boolean(time))}
                />
                {validationError ? (
                  <p role="alert" className="mt-2 font-comfortaa text-[12px] font-bold leading-4 text-[#DE1507]">
                    {validationError}
                  </p>
                ) : null}
              </div>

              {selectedEntries.length > 0 ? (
                <>
                  <div className="mt-3 rounded-[8px] border border-[#6AA31C] bg-[#F4FFDE] px-4 py-[6px]">
                    <div className="flex items-start gap-2">
                      <div className="mt-[2px] flex size-3 items-center justify-center rounded-full bg-[#6AA31C]">
                        <Icon name="check" className="size-[8px] text-white" aria-hidden="true" />
                      </div>
                      <p className="font-comfortaa text-[12px] font-bold leading-4 text-[#467900]">
                        {selectedEntries.length}{" " + tx("times selected.")}
                        <br />
                        {isMaxReached ? tx("You have reached the maximum available times.") : tx("You can choose {0} more available times.", remainingSlots)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedEntries.map((entry) => {
                      const parsedDate = parseISODate(entry.date);
                      const tagLabel = entry.time
                        ? `${formatDateForTag(parsedDate)} ${formatTimeForTag(entry.time)} ${serviceTimeZoneLabel(`${entry.date} ${entry.time}`, businessTimezone)}`.trim()
                        : `${formatDateForTag(parsedDate)} ${entry.suffix}`;

                      return (
                        <div
                          key={`${entry.date}-${entry.suffix}-${entry.time ?? "pending"}`}
                          className="inline-flex min-h-6 items-center gap-1 rounded-[12px] border border-[#4C4C4C] bg-white pl-[9px] pr-[5px]"
                        >
                          <span className="font-comfortaa text-[14px] font-bold leading-5 text-[#4C4C4C]">
                            {tagLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveEntry(entry)}
                            className="flex size-4 items-center justify-center text-[#4C4C4C] cursor-pointer"
                            aria-label={tx("Remove {0}", tagLabel)}
                          >
                            <Icon name="close-arrow" className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : null}
            </div>

            <div className="mt-4">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="h-12 w-full rounded-[32px] bg-[#00A63E] font-comfortaa text-[15px] font-bold leading-[22.5px] text-white shadow-[0px_4px_12px_rgba(0,166,62,0.3)] transition-colors hover:bg-[#009638] active:bg-[#008730] cursor-pointer"
              >
                {isSubmitting ? tx("Sending...") : tx("Send new time")}
              </button>

              <button
                type="button"
                onClick={onPassAppointment}
                disabled={isSubmitting}
                className="mt-[10px] flex h-12 w-full items-center justify-center font-comfortaa text-[13px] leading-[19.5px] text-[#8B6357] underline underline-offset-[2px] cursor-pointer"
              >
                {tx("Pass appointment")}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
