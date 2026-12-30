import { siteLocale, useSiteText } from "@/i18n/language";
import { Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import type { PetDailyLogOut } from "@/lib/api";
import { careDateLabel, careToday, dailyLink, isCareDate, shiftDay } from "./carePeriod";

export function SummaryPeriod({ petId, end }: { petId: number; end: string }) {
  const tx = useSiteText();
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const today = careToday();
  const prev = shiftDay(end, -14);
  const next = shiftDay(end, 14);
  const current = end === today;
  function to(day: string) {
    const query = new URLSearchParams(params);
    query.set("pet_id", String(petId));
    if (day >= today) query.delete("end_date");
    else query.set("end_date", day);
    return { search: query.toString(), hash };
  }
  const action = "flex size-11 shrink-0 items-center justify-center rounded-full border border-[#D4E4D6] text-[#315B42] hover:bg-[#EAF4EA] focus-visible:outline-2";
  const start = shiftDay(end, -13);
  return (
    <nav aria-label={tx("Care Summary dates")} className="mt-3">
      <div className="flex items-center justify-between gap-1 rounded-2xl bg-[#F4F9F4] p-1.5 sm:px-3">
        {isCareDate(prev, today)
          ? <Link to={to(prev)} aria-label={tx("Previous 14 days")} className={action}><ChevronLeft size={18} /></Link>
          : <span className="size-11" />}
        <div aria-live="polite" className="min-w-0 text-center">
          <p className="text-xs font-bold text-[#4E8060]">{current ? tx("Last 14 days") : tx("Earlier 14 days")}</p>
          <p className="mt-0.5 text-xs font-semibold text-[#315B42] sm:text-sm">
            {careDateLabel(start, start.slice(0, 4) !== end.slice(0, 4))} – {careDateLabel(end)}
          </p>
        </div>
        {current
          ? <button disabled type="button" className={action + " opacity-35"} aria-label={tx("Next 14 days")}><ChevronRight size={18} /></button>
          : <Link to={to(next)} aria-label={next > today ? tx("Go to latest period") : tx("Next 14 days")} className={action}><ChevronRight size={18} /></Link>}
      </div>
      {!current && <Link className="mt-1 inline-flex min-h-10 items-center text-sm font-semibold text-[#3F7652] underline underline-offset-4" to={to(today)}>{tx("Back to latest summary")}</Link>}
    </nav>
  );
}

export function CheckinCalendar({ petId, end, items }: { petId: number; end: string; items: PetDailyLogOut[] }) {
  const tx = useSiteText();
  const saved = new Set(items.filter(row => row.pet_id === petId).map(row => row.log_date));
  const today = careToday();
  return (
    <div className="mb-5">
      <p className="mb-3 text-xs leading-5 text-[#526B57]">{tx("Choose a saved day to read your notes or tap + to add a check-in in Pet Companion.")}</p>
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2" role="group" aria-label={tx("14-day check-in calendar")}>
        {Array.from({ length: 14 }, (_, index) => {
          const day = shiftDay(end, index - 13);
          const label = careDateLabel(day);
          const recorded = saved.has(day);
          const weekday = new Date(day + "T00:00:00Z").toLocaleDateString(siteLocale(), { timeZone: "UTC", weekday: "short" });
          const classes = "flex min-h-16 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border text-xs focus-visible:outline-2 " +
            (recorded ? "border-[#3F7652] bg-[#3F7652] text-white hover:bg-[#315B42]" : "border-[#D8E8D9] bg-[#F7FBF7] text-[#3F7652] hover:border-[#3F7652]") +
            (day === today ? " ring-2 ring-[#92B68F] ring-offset-1" : "");
          const content = <><span className="text-[10px]">{weekday}</span><span className="text-sm font-bold">{Number(day.slice(-2))}</span>
            {recorded ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}</>;
          return recorded
            ? <a key={day} className={classes} href={`#check-in-${day}`} aria-label={tx("Read check-in for {0}", label)}>{content}</a>
            : <Link key={day} className={classes} to={dailyLink(petId, day, end)} aria-label={tx("Add check-in for {0}", label)}>{content}</Link>;
        })}
      </div>
    </div>
  );
}
