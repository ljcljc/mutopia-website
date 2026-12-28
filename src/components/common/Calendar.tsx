import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useCallback } from "react";
import { Icon } from "./Icon";
import { useCalendar, CalendarDay } from "@/hooks/useCalendar";
import { cn } from "@/components/ui/utils";

export interface CalendarProps {
  currentDate: Date;
  onDateChange: (date: Date) => void;
  selectedDate?: Date | null;
  rangeStartDate?: Date | null;
  rangeEndDate?: Date | null;
  minDate?: Date;
  maxDate?: Date;
  yearRange?: { min: number; max: number };
  onMonthChange?: (year: number, month: number) => void;
  allowToggle?: boolean; // 是否允许取消选择（Step5需要，DatePicker不需要）
  allowOutsideMonthSelection?: boolean;
  disabled?: boolean;
  className?: string;
  variant?: "default" | "mobile" | "compact";
  showYearPicker?: boolean;
  showMonthPicker?: boolean;
  onShowYearPickerChange?: (show: boolean) => void;
  onShowMonthPickerChange?: (show: boolean) => void;
}

export function Calendar({
  currentDate,
  onDateChange,
  selectedDate,
  rangeStartDate,
  rangeEndDate,
  minDate,
  maxDate,
  yearRange,
  onMonthChange,
  allowToggle = false,
  allowOutsideMonthSelection = false,
  disabled = false,
  className,
  variant = "default",
  showYearPicker: controlledShowYearPicker,
  showMonthPicker: controlledShowMonthPicker,
  onShowYearPickerChange,
  onShowMonthPickerChange,
}: CalendarProps) {
  const tx = useSiteText();
  const isMobileVariant = variant === "mobile";
  const isCompactVariant = variant === "compact";
  const calendar = useCalendar({
    initialDate: currentDate,
    minDate,
    maxDate,
    yearRange,
    selectedDate,
    onDateChange: (date) => {
      if (allowToggle && selectedDate && 
          date.getDate() === selectedDate.getDate() &&
          date.getMonth() === selectedDate.getMonth() &&
          date.getFullYear() === selectedDate.getFullYear()) {
        // Toggle: if clicking the same date, deselect it
        onDateChange(date);
      } else {
        onDateChange(date);
      }
    },
    onMonthChange,
  });

  // Use controlled or uncontrolled state for pickers
  const showYearPicker = controlledShowYearPicker !== undefined 
    ? controlledShowYearPicker 
    : calendar.showYearPicker;
  const showMonthPicker = controlledShowMonthPicker !== undefined 
    ? controlledShowMonthPicker 
    : calendar.showMonthPicker;

  const setShowYearPicker = useCallback((show: boolean) => {
    if (onShowYearPickerChange) {
      onShowYearPickerChange(show);
    } else {
      calendar.setShowYearPicker(show);
    }
  }, [onShowYearPickerChange, calendar]);

  const setShowMonthPicker = useCallback((show: boolean) => {
    if (onShowMonthPickerChange) {
      onShowMonthPickerChange(show);
    } else {
      calendar.setShowMonthPicker(show);
    }
  }, [onShowMonthPickerChange, calendar]);

  // Store refs for year buttons to enable scrolling
  const yearButtonRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  // Scroll to selected year when year picker opens
  useEffect(() => {
    if (showYearPicker && calendar.yearScrollRef.current) {
      // Determine which year to scroll to: prefer selectedDate, fallback to currentYear
      const yearToScroll = selectedDate ? selectedDate.getFullYear() : calendar.currentYear;
      const yearButton = yearButtonRefs.current.get(yearToScroll);
      
      if (yearButton && calendar.yearScrollRef.current) {
        // Calculate scroll position manually
        const container = calendar.yearScrollRef.current;
        const buttonTop = yearButton.offsetTop;
        const buttonHeight = yearButton.offsetHeight;
        const containerHeight = container.clientHeight;
        
        // Calculate scroll position to center the button
        const scrollPosition = buttonTop - (containerHeight / 2) + (buttonHeight / 2);
        
        // Use requestAnimationFrame to ensure DOM is ready
        requestAnimationFrame(() => {
          if (container) {
            container.scrollTop = Math.max(0, scrollPosition);
          }
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showYearPicker, selectedDate, calendar.currentYear]);

  // Close pickers when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const isInsideCalendar = calendar.calendarRef.current?.contains(target);
      
      if (calendar.calendarRef.current && !isInsideCalendar) {
        setShowYearPicker(false);
        setShowMonthPicker(false);
      }
    }

    if (showYearPicker || showMonthPicker) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [showYearPicker, showMonthPicker, calendar.calendarRef, setShowYearPicker, setShowMonthPicker]);

  const handleDateClick = (dayInfo: CalendarDay) => {
    if (disabled) return;
    if (!dayInfo.isCurrentMonth && !allowOutsideMonthSelection) return;
    if (calendar.isDateDisabled(dayInfo.date)) return;
    
    if (allowToggle && calendar.isDateSelected(dayInfo.date)) {
      // Toggle: deselect
      onDateChange(dayInfo.date);
    } else {
      calendar.handleDateClick(dayInfo.date);
    }
  };

  const isSameDate = (left?: Date | null, right?: Date | null) => {
    if (!left || !right) return false;

    return (
      left.getDate() === right.getDate() &&
      left.getMonth() === right.getMonth() &&
      left.getFullYear() === right.getFullYear()
    );
  };

  const isDateWithinRange = (date: Date) => {
    if (!rangeStartDate || !rangeEndDate) return false;

    const start = new Date(rangeStartDate.getFullYear(), rangeStartDate.getMonth(), rangeStartDate.getDate()).getTime();
    const end = new Date(rangeEndDate.getFullYear(), rangeEndDate.getMonth(), rangeEndDate.getDate()).getTime();
    const current = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

    return current >= Math.min(start, end) && current <= Math.max(start, end);
  };

  return (
    <div
      ref={calendar.calendarRef}
      onClick={() => {
        if (showYearPicker || showMonthPicker) {
          setShowYearPicker(false);
          setShowMonthPicker(false);
        }
      }}
      className={cn(
        "bg-white flex flex-col items-start relative shrink-0",
        isMobileVariant
          ? "gap-[calc(20*var(--px393))] p-0 rounded-[calc(16*var(--px393))] w-full"
          : isCompactVariant
            ? "gap-[12px] p-0 rounded-[16px] w-full"
            : "gap-[20px] p-[24px] rounded-[16px]",
        disabled && "opacity-60 cursor-not-allowed",
        className
      )}
    >
      {/* Calendar Header */}
      <div className={cn("flex items-center w-full", isMobileVariant ? "gap-[calc(8*var(--px393))]" : isCompactVariant ? "gap-[6px]" : "gap-[8px]")}>
        {/* Year Section - clickable to show picker, with next year arrow */}
        <div className={cn("flex items-center w-full", isMobileVariant ? "gap-[calc(8*var(--px393))]" : isCompactVariant ? "gap-[6px]" : "gap-[8px]")}>
          <button
            onClick={(e) => {
              if (disabled) return;
              e.stopPropagation();
              calendar.goToPreviousYear();
            }}
            disabled={disabled || !calendar.canGoToPreviousYear}
            className={cn(
              "flex items-center justify-center hover:opacity-70 transition-opacity cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed rotate-180",
              isMobileVariant
                ? "h-[calc(16*var(--px393))] w-[calc(8.864*var(--px393))]"
                : "h-[16px] w-[8.864px]"
            )}
            aria-label={tx("Previous year")}
          >
            <Icon
              name="nav-next"
              aria-label={tx("Previous year")}
              className="block size-full text-[#DE6A07]"
            />
          </button>
          <button
            onClick={(e) => {
              if (disabled) return;
              e.stopPropagation();
              setShowYearPicker(!showYearPicker);
              setShowMonthPicker(false);
            }}
            disabled={disabled}
            className={cn(
              "font-poppins font-bold not-italic text-black text-nowrap whitespace-pre hover:opacity-80 transition-opacity cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed",
              isMobileVariant
                ? "leading-[calc(24*var(--px393))] text-[calc(20*var(--px393))] tracking-[calc(0.38*var(--px393))]"
                : isCompactVariant
                  ? "leading-[26px] text-[18px] tracking-[0.2px]"
                  : "leading-[24px] text-[20px] tracking-[0.38px]"
            )}
          >
            {calendar.currentYear}
          </button>
          <button
            onClick={(e) => {
              if (disabled) return;
              e.stopPropagation();
              calendar.goToNextYear();
            }}
            disabled={disabled || !calendar.canGoToNextYear}
            className={cn(
              "flex items-center justify-center hover:opacity-70 transition-opacity cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed",
              isMobileVariant
                ? "h-[calc(16*var(--px393))] w-[calc(8.864*var(--px393))]"
                : "h-[16px] w-[8.864px]"
            )}
            aria-label={tx("Next year")}
          >
            <Icon
              name="nav-next"
              aria-label={tx("Next year")}
              className="block size-full text-[#DE6A07]"
            />
          </button>
        </div>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Month Section - with navigation arrows and clickable to show picker */}
        <div className={cn("flex items-center", isMobileVariant ? "gap-[calc(8*var(--px393))]" : isCompactVariant ? "gap-[6px]" : "gap-[8px]")}>
          {/* Previous Month Arrow */}
          <button
            onClick={(e) => {
              if (disabled) return;
              e.stopPropagation();
              calendar.goToPreviousMonth();
            }}
            disabled={disabled || !calendar.canGoToPreviousMonth}
            className={cn(
              "flex items-center justify-center hover:opacity-70 transition-opacity cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed",
              isMobileVariant
                ? "h-[calc(16*var(--px393))] w-[calc(8.864*var(--px393))]"
                : "h-[16px] w-[8.864px]"
            )}
            aria-label={tx("Previous month")}
          >
            <Icon
              name="nav-prev"
              aria-label={tx("Previous month")}
              className="block size-full text-[#DE6A07]"
            />
          </button>

          {/* Month - clickable to show picker */}
          <button
            ref={calendar.monthButtonRef}
            onClick={(e) => {
              if (disabled) return;
              e.stopPropagation();
              setShowMonthPicker(!showMonthPicker);
              setShowYearPicker(false);
            }}
            disabled={disabled}
            className={cn(
              "font-poppins font-bold not-italic text-black text-nowrap whitespace-pre tracking-[0.38px] hover:opacity-80 transition-opacity cursor-pointer w-[120px] text-center disabled:opacity-60 disabled:cursor-not-allowed",
              isMobileVariant
                ? "leading-[calc(24*var(--px393))] text-[calc(20*var(--px393))] tracking-[calc(0.38*var(--px393))]"
                : isCompactVariant
                  ? "w-[104px] leading-[26px] text-[18px] tracking-[0.2px]"
                  : "leading-[24px] text-[20px] tracking-[0.38px]"
            )}
          >
            {calendar.MONTHS[calendar.currentMonth]}
          </button>

          {/* Next Month Arrow */}
          <button
            onClick={(e) => {
              if (disabled) return;
              e.stopPropagation();
              calendar.goToNextMonth();
            }}
            disabled={disabled || !calendar.canGoToNextMonth}
            className={cn(
              "flex items-center justify-center hover:opacity-70 transition-opacity cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed",
              isMobileVariant
                ? "h-[calc(16*var(--px393))] w-[calc(8.864*var(--px393))]"
                : "h-[16px] w-[8.864px]"
            )}
            aria-label={tx("Next month")}
          >
            <Icon
              name="nav-next"
              aria-label={tx("Next month")}
              className="block size-full text-[#DE6A07]"
            />
          </button>
        </div>
      </div>

      {/* Year Picker (Overlay) */}
      {showYearPicker && (
        <div
          ref={calendar.yearScrollRef}
          className={cn(
            "absolute bg-white rounded-[8px] z-60 overflow-y-auto shadow-[0px_30px_84px_0px_rgba(19,10,46,0.08),0px_8px_32px_0px_rgba(19,10,46,0.07),0px_3px_14px_0px_rgba(19,10,46,0.03),0px_1px_3px_0px_rgba(19,10,46,0.13)]",
            isCompactVariant
              ? "top-[12px] left-[12px] max-h-[280px] w-[64px] py-[6px]"
              : "top-[16px] left-[16px] max-h-[400px] w-[68px] py-[10px]"
          )}
          style={{
            scrollbarWidth: "thin",
            scrollbarColor: "#d1d5db transparent",
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="relative">
            {calendar.yearRangeList.map((year) => {
              const isSelected = year === calendar.currentYear;
              const isDisabled = calendar.isYearDisabled(year);
              
              return (
                <button
                  key={year}
                  ref={(el) => {
                    // Store ref for all year buttons
                    if (el) {
                      yearButtonRefs.current.set(year, el);
                    } else {
                      yearButtonRefs.current.delete(year);
                    }
                  }}
                  onClick={() => {
                    if (!isDisabled) {
                      calendar.handleYearClick(year);
                      setShowYearPicker(false);
                    }
                  }}
                  disabled={isDisabled}
                  className={cn(
                    "flex items-start overflow-clip w-full transition-colors relative cursor-pointer",
                    isCompactVariant ? "gap-[6px] px-[12px] py-[3px]" : "gap-[8px] px-[16px] py-[4px]",
                    isDisabled
                      ? "opacity-30 cursor-not-allowed"
                      : isSelected
                        ? "bg-[#de6a07] cursor-pointer"
                        : "hover:bg-[#f8f7fa] group cursor-pointer"
                  )}
                >
                  <p
                    className={cn(
                      "basis-0 font-['Inter:Semi_Bold',sans-serif] grow min-h-px min-w-px not-italic relative shrink-0",
                      isCompactVariant ? "text-[13px] leading-[20px]" : "text-[14px] leading-[24px]",
                      isSelected
                        ? "text-[#f8f7fa] font-semibold"
                        : "text-[#19181a] font-normal group-hover:text-[#333333] group-hover:font-semibold"
                    )}
                  >
                    {year}
                  </p>
                  {isSelected && (
                    <div
                      aria-hidden="true"
                      className="absolute border border-[#de6a07] border-solid inset-0 pointer-events-none"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Month Picker (Overlay) */}
      {showMonthPicker && (
        <div
          className={cn(
            "absolute bg-white rounded-[8px] right-0 z-60 shadow-[0px_30px_84px_0px_rgba(19,10,46,0.08),0px_8px_32px_0px_rgba(19,10,46,0.07),0px_3px_14px_0px_rgba(19,10,46,0.03),0px_1px_3px_0px_rgba(19,10,46,0.13)]",
            isCompactVariant ? "top-[34px] w-[124px]" : "top-[44px] w-[140px]"
          )}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={cn("relative flex flex-col items-start px-0", isCompactVariant ? "py-[6px]" : "py-[8px]")}>
            {calendar.MONTHS.map((month, index) => {
              const isSelected = index === calendar.currentMonth;
              const isDisabled = calendar.isMonthDisabled(index);
              return (
                <button
                  key={month}
                  onClick={() => {
                    if (!isDisabled) {
                      calendar.handleMonthClick(index);
                      setShowMonthPicker(false);
                    }
                  }}
                  disabled={isDisabled}
                  className={cn(
                    "relative shrink-0 w-full transition-colors",
                    isDisabled
                      ? "opacity-30 cursor-not-allowed"
                      : isSelected
                        ? "bg-[#de6a07]"
                        : "hover:bg-[#f8f7fa]"
                  )}
                >
                  <div className="overflow-clip rounded-[inherit] size-full">
                    <div className={cn("flex items-start relative w-full", isCompactVariant ? "gap-[6px] px-[12px] py-[3px]" : "gap-[8px] px-[16px] py-[4px]")}>
                      <p
                        className={cn(
                          "basis-0 font-['Inter:Semi_Bold',sans-serif] grow min-h-px min-w-px not-italic relative shrink-0",
                          isCompactVariant ? "text-[13px] leading-[20px]" : "text-[14px] leading-[24px]",
                          isSelected
                            ? "text-[#f8f7fa] font-semibold"
                            : "text-[#19181a] font-normal"
                        )}
                      >
                        {month}
                      </p>
                    </div>
                  </div>
                  {isSelected && (
                    <div
                      aria-hidden="true"
                      className="absolute border border-[#de6a07] border-solid inset-0 pointer-events-none"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Days of Week */}
      <div
        className={cn(
          "flex items-center leading-0 relative shrink-0 text-[rgba(60,60,67,0.6)] text-center whitespace-nowrap w-full",
          isMobileVariant
            ? "font-comfortaa font-bold text-[calc(12*var(--px393))]"
            : isCompactVariant
              ? "font-comfortaa font-medium text-[11px]"
              : "font-comfortaa font-medium text-[12px]"
        )}
      >
        {calendar.DAYS.map((day) => (
          <div
            key={day}
            className={cn(
              "flex flex-col justify-center relative shrink-0 flex-1",
              isMobileVariant
                ? "h-[calc(38.286*var(--px393))]"
                : isCompactVariant
                  ? "h-[34px]"
                  : "h-[38.286px]"
            )}
          >
            <p className={cn(isMobileVariant ? "leading-[calc(17.5*var(--px393))]" : isCompactVariant ? "leading-[16px]" : "leading-[17.5px]")}>{day}</p>
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="flex flex-col items-start relative shrink-0 w-full">
        {/* Generate 6 rows of 7 days each */}
        {Array.from({ length: 6 }, (_, rowIndex) => {
          const startIndex = rowIndex * 7;
          const rowDays = calendar.calendarDays.slice(startIndex, startIndex + 7);
          
          return (
            <div
              key={`row-${rowIndex}`}
              className={cn(
                "flex font-comfortaa font-normal items-center leading-0 overflow-clip relative shrink-0 text-center w-full",
                isMobileVariant ? "text-[calc(16*var(--px393))]" : isCompactVariant ? "text-[15px]" : "text-[16px]",
                rowDays[0]?.isCurrentMonth ? "text-black" : "text-[grey]"
              )}
            >
              {rowDays.map((dayInfo) => {
                const isSelectableMonth = dayInfo.isCurrentMonth || allowOutsideMonthSelection;
                const isSelected = isSelectableMonth && calendar.isDateSelected(dayInfo.date);
                const isRangeStart = dayInfo.isCurrentMonth && isSameDate(dayInfo.date, rangeStartDate);
                const isRangeEnd = dayInfo.isCurrentMonth && isSameDate(dayInfo.date, rangeEndDate);
                const isRangeBoundary = isRangeStart || isRangeEnd;
                const isInRange = dayInfo.isCurrentMonth && isDateWithinRange(dayInfo.date);
                const isDisabled = disabled || (isSelectableMonth && calendar.isDateDisabled(dayInfo.date));
                
                return (
                  <div
                    key={`${dayInfo.isCurrentMonth ? "current" : dayInfo.isNextMonth ? "next" : "prev"}-${dayInfo.day}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (showYearPicker || showMonthPicker) {
                        setShowYearPicker(false);
                        setShowMonthPicker(false);
                      }
                      handleDateClick(dayInfo);
                    }}
                    className={cn(
                      "flex flex-col justify-center leading-0 relative shrink-0 text-center flex-1",
                      isMobileVariant
                        ? "h-[calc(38.286*var(--px393))] text-[calc(16*var(--px393))]"
                        : isCompactVariant
                          ? "h-[34px] text-[15px]"
                          : "h-[38.286px] text-[16px]",
                      isSelectableMonth && !isDisabled && "cursor-pointer",
                      isDisabled && "cursor-not-allowed",
                      isInRange && !isRangeBoundary && (isMobileVariant ? "bg-[#FDE8D6]" : "bg-[#FDE8D6]"),
                      isSelected && (isMobileVariant ? "bg-[#de6a07] rounded-[calc(8*var(--px393))] text-white" : "bg-[#de6a07] rounded-[8px] text-white"),
                      isRangeBoundary && (isMobileVariant ? "bg-[#de6a07] rounded-[calc(8*var(--px393))] text-white" : "bg-[#de6a07] rounded-[8px] text-white"),
                      isInRange && !isRangeBoundary && "text-[#4A2C55]",
                      !dayInfo.isCurrentMonth && !isSelected && "text-[grey]",
                      isDisabled && "text-[grey] opacity-50"
                    )}
                  >
                    <p
                      className={cn(
                        "whitespace-pre-wrap font-comfortaa font-normal",
                        isMobileVariant ? "leading-[calc(28*var(--px393))]" : isCompactVariant ? "leading-[24px]" : "leading-[28px]"
                      )}
                    >
                      {dayInfo.day}
                    </p>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
