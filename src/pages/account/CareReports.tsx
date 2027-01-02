import { petChoiceLabel } from "./petChoice";
import { siteLocale, useLanguage, useSiteText, uiText } from "@/i18n/language";
import { MedicalHistory } from "./MedicalHistory";
import { ChooseAvailablePet, usePetRoute } from "./usePetRoute";
import { useCareDay } from "./useCareDay";
import { careDateLabel, dailyLink, isCareDate, shiftDay } from "./carePeriod";
import { CheckinCalendar, SummaryPeriod } from "./CheckinCalendar";
import { CareReminders } from "./CareReminders";
import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, HeartPulse, PawPrint, Sparkles } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAccountStore } from "@/components/account/accountStore";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { Icon } from "@/components/common/Icon";
import { StoreVisitHistorySection } from "@/components/common/StoreVisitHistorySection";
import PetCareSharingSection from "@/pages/account/PetCareSharingSection";
import { buildImageUrl, getPetCareSummary, getPetDailyHistory, type PetCareSummaryOut, type PetDailyHistoryOut, type PetOut } from "@/lib/api";

function PetAvatar({ pet }: { pet: PetOut }) {
  const photo = pet.primary_photo || pet.photos?.[0];
  return <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EAF4EA] text-[#3F7652]">{photo ? <img src={buildImageUrl(photo)} alt="" className="size-full object-cover" /> : <Icon name="pet" className="size-5" aria-hidden="true" />}</span>;
}

function statusLabel(status: string, normal: string, changed: string) {
  if (status === "unrecorded") return uiText("Not recorded");
  return uiText(status === "normal" || status === "good" ? normal : changed);
}

function matchesPeriod(
  data: Pick<PetCareSummaryOut, "pet_id" | "start_date" | "end_date">,
  petId: number,
  end: string,
) {
  return data.pet_id === petId && data.end_date === end && data.start_date === shiftDay(end, -13);
}

function CareLoadError({ message, label, retry }: { message: string; label: string; retry: () => void }) {
  return (
    <div className="my-3 flex flex-wrap items-center justify-between gap-x-3 rounded-lg bg-[#FFF5F1] px-3 py-2 text-sm text-[#9B4E35]">
      <p role="alert" className="min-w-0 [overflow-wrap:anywhere]">{message}</p>
      <button type="button" className="min-h-11 text-left font-semibold underline" onClick={retry}>
        {label}
      </button>
    </div>
  );
}

function CheckinSuggestion({ counts }: { counts: PetCareSummaryOut["source_counts"] }) {
  const tx = useSiteText();
  const count = counts.daily_check_ins;
  if (count === 0) {
    const noRecords = counts.medical_visits === 0 && counts.grooming_visits === 0 && counts.pet_spending_records === 0;
    return <li>{noRecords
      ? tx("• There are no saved care records in this period yet. Start with a quick check-in whenever you’re ready.")
      : tx("• No daily check-in was saved in this period. Record appetite, stool, mood or activity when you have a moment.")}</li>;
  }
  if (!count) return null;
  return <li>{count === 1
    ? tx("• You saved 1 daily check-in this period. Add a dated note if anything changes.")
    : tx("• You saved {0} daily check-ins this period. Add a dated note if anything changes.", count)}</li>;
}

export default function CareReports() {
  const [searchParams] = useSearchParams();
  const { pets, isLoadingPets, fetchPets } = useAccountStore();
  const { activePet, choosePet, unavailable } = usePetRoute(pets);
  const end = searchParams.get("end_date");
  const requestedEndDate = isCareDate(end) && searchParams.getAll("end_date").length === 1 ? end : null;
  useEffect(() => { void fetchPets(); }, [fetchPets]);
  if (unavailable && pets.length) return <ChooseAvailablePet pets={pets} choosePet={choosePet} />;
  return <PetReport key={`${activePet?.id}:${requestedEndDate}`} activePet={activePet} pets={pets}
    isLoadingPets={isLoadingPets} choosePet={choosePet} requestedEndDate={requestedEndDate} />;
}

function PetReport({ activePet, pets, isLoadingPets, choosePet, requestedEndDate }: {
  activePet: PetOut | null;
  pets: PetOut[];
  isLoadingPets: boolean;
  choosePet: (id: number) => void;
  requestedEndDate: string | null;
}) {
  const tx = useSiteText();
  const language = useLanguage();
  const [searchParams] = useSearchParams();
  const activePetId = activePet?.id;
  const petName = activePet?.name ?? tx("your pet");
  const { today } = useCareDay();
  const periodEnd = requestedEndDate ?? today;
  const [refresh, setRefresh] = useState(0);
  const [historyAttempt, retryHistory] = useState(0);
  const [summaryAttempt, retrySummary] = useState(0);
  useEffect(() => {
    // A restored tab may hold an earlier version of a purchase or check-in.
    // One return can fire both pageshow and visibilitychange in either order.
    // Two side-by-side windows can switch focus without hiding the owner page.
    let away = document.visibilityState === "hidden";
    const leave = () => { away = true; };
    const resume = () => {
      if (document.visibilityState === "hidden") { leave(); return; }
      if (!away) return;
      away = false;
      setRefresh(value => value + 1);
    };
    const reconnect = () => { leave(); resume(); };
    window.addEventListener("blur", leave);
    window.addEventListener("focus", resume);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", reconnect);
    return () => {
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", reconnect);
    };
  }, []);
  const [history, setHistory] = useState<PetDailyHistoryOut | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const { hash, key: navigationKey } = useLocation();
  useEffect(() => {
    if (!history || !hash.startsWith("#check-in-")) return;
    const target = document.getElementById(hash.slice(1));
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "center" });
  }, [hash, history]);
  const [careSummary, setCareSummary] = useState<PetCareSummaryOut | null>(null);
  const localized = language === "en" ? undefined : careSummary?.summary_translations?.[language];
  const hasTranslation = typeof localized === "string" && localized.trim().length > 0;
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  useEffect(() => {
    if (!activePetId) { setHistory(null); return; }
    let active = true;
    setHistory(null);
    setIsLoadingHistory(true);
    setHistoryError("");
    getPetDailyHistory({ petId: activePetId, startDate: shiftDay(periodEnd, -13), endDate: periodEnd, pageSize: 30 })
      .then((result) => {
        if (!active) return;
        if (!result || !matchesPeriod(result, activePetId, periodEnd) || !Array.isArray(result.items)
          || result.items.some(log => log.pet_id !== activePetId
            || !isCareDate(log.log_date, periodEnd) || log.log_date < result.start_date)) {
          setHistoryError("We couldn’t match these daily records to this pet and date range.");
          return;
        }
        setHistory(result);
      })
      .catch((error) => { if (active) setHistoryError(error instanceof Error ? error.message : "Could not load daily records."); })
      .finally(() => { if (active) setIsLoadingHistory(false); });
    return () => { active = false; };
  }, [activePetId, periodEnd, refresh, historyAttempt]);

  useEffect(() => {
    if (!activePetId) { setCareSummary(null); return; }
    let active = true;
    setCareSummary(null);
    setIsLoadingSummary(true);
    setSummaryError("");
    getPetCareSummary(activePetId, requestedEndDate)
      .then((result) => {
        if (!active) return;
        if (!result || !matchesPeriod(result, activePetId, periodEnd)) {
          setSummaryError("We couldn’t match this summary to this pet and date range.");
          return;
        }
        setCareSummary(result);
      })
      .catch((error) => { if (active) setSummaryError(error instanceof Error ? error.message : "Could not load this Care Summary."); })
      .finally(() => { if (active) setIsLoadingSummary(false); });
    return () => { active = false; };
  }, [activePetId, requestedEndDate, periodEnd, refresh, summaryAttempt]);


  // A direct visit link must not shift out of view as the longer care sections load.
  const groomingFirst = searchParams.get("reminders") !== "1"
    && (hash === "#grooming-history" || /^#grooming-visit-[1-9][0-9]*$/.test(hash));
  const groomingHistory = activePet && (
    <div id="grooming-history" className={groomingFirst ? "mb-6" : undefined}>
      <StoreVisitHistorySection petId={activePet.id} petName={activePet.name || tx("your pet")} />
    </div>
  );

  return (
    <div className="pet-care-theme flex min-h-full w-full flex-col">
      <AccountContentContainer className="flex-1 px-5 pb-8 sm:px-6 sm:pb-10">
        <div className="mb-5 flex flex-col gap-3 sm:mb-7 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[0.13em] text-[#4E8060]"><PawPrint className="size-4" aria-hidden="true" />{" " + tx("Pet-specific care records")}</p>
            <h1 className="font-['Comfortaa:Bold',sans-serif] text-2xl font-bold text-[#315B42] sm:text-[30px]">{tx("Care History")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#66796A]">{tx("Browse two weeks at a time or add a check-in for an earlier day.")}</p>
          </div>
          <Link to={activePet ? `/account/companion?pet_id=${activePet.id}` : "/account/companion"} className="inline-flex items-center gap-2 self-start py-2 text-sm font-semibold text-[#3F7652] hover:text-[#315F42] sm:self-auto">{tx("Open Pet Companion") + " "}<ArrowRight className="size-4" /></Link>
        </div>

        <div className="mb-5 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] px-4 py-3 text-sm leading-6 text-[#58715D]">{tx("Daily check-ins, medical visit notes and salon reports are stored against the selected pet. This Care Summary covers") + " "}{requestedEndDate ? tx("the 14 days ending {0}", careDateLabel(requestedEndDate)) : tx("the past 14 days")}{tx(". It provides a record for you and your vet.")}</div>

        {pets.length > 0 && <div className="mb-5 flex gap-2 overflow-x-auto pb-1" aria-label={tx("Choose a pet")}>{pets.map((pet) => { const selected = activePetId === pet.id; return <button key={pet.id} type="button" onClick={() => choosePet(pet.id)} aria-pressed={selected} className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold ${selected ? "border-[#77A581] bg-[#EAF4EA] text-[#315B42]" : "border-[#E1E8E1] bg-white text-[#6D7D70] hover:border-[#77A581]"}`}><PetAvatar pet={pet} /><span className="max-w-[65vw] whitespace-normal [overflow-wrap:anywhere]">{petChoiceLabel(pet, pets, tx)}</span></button>; })}</div>}

        {!activePet && !isLoadingPets && <div className="mb-5 rounded-xl border border-dashed border-[#C8DCCB] bg-white p-4 text-sm text-[#66796A]">{tx("Add a pet profile to keep care history organized by animal.")}</div>}

        {groomingFirst && groomingHistory}
        {activePet && searchParams.get("reminders") === "1" && <CareReminders key={searchParams.get("grooming") === "1" ? navigationKey : "reminders"} pet={activePet} focus startGrooming={searchParams.get("grooming") === "1"} />}
        {activePet && <section className="mb-6 rounded-2xl border border-[#CFE0D0] bg-white p-5 shadow-sm" aria-labelledby="care-summary-title"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mb-1 text-xs font-bold uppercase tracking-wide text-[#4E8060]">{tx("Two-week overview")}</p><h2 id="care-summary-title" className="[overflow-wrap:anywhere] font-comfortaa text-lg font-bold text-[#315B42]">{tx("{0}’s Care Summary", activePet.name)}</h2></div><span className="rounded-full bg-[#EDF6ED] px-3 py-1.5 text-[11px] font-semibold text-[#58715D]">{tx("From saved records")}</span></div>
          <SummaryPeriod petId={activePet.id} end={periodEnd} />
          {summaryError && <CareLoadError message={tx(summaryError)} label={tx("Retry Care Summary")}
            retry={() => retrySummary(value => value + 1)} />}
          {isLoadingSummary ? <p className="mt-4 rounded-xl bg-[#F7FBF7] p-4 text-center text-sm text-[#718174]">{tx("Preparing this 14-day summary…")}</p> : careSummary ? <><p lang={hasTranslation ? siteLocale() : "en-CA"} className="mt-4 whitespace-pre-line [overflow-wrap:anywhere] text-sm leading-6 text-[#526B57]">{hasTranslation ? localized : careSummary.summary}</p><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><SummaryCount label={tx("Daily check-ins")} value={careSummary.source_counts.daily_check_ins} /><SummaryCount label={tx("Medical visits")} value={careSummary.source_counts.medical_visits} /><SummaryCount label={tx("Grooming reports")} value={careSummary.source_counts.grooming_visits} /><SummaryCount label={tx("Pet expenses")} value={careSummary.source_counts.pet_spending_records} /></div></> : null}</section>}

        {activePet && careSummary && <section className="mb-7 rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5" aria-labelledby="care-actions-title">
          <div className="mb-4"><p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4E8060]"><Sparkles className="size-4" aria-hidden="true" />{" " + tx("Based on this summary")}</p><h2 id="care-actions-title" className="font-comfortaa text-lg font-bold text-[#315B42]">{tx("Next steps")}</h2><p className="mt-1 text-xs leading-5 text-[#66796A]">{tx("Based on your saved care notes for this period.")}</p></div>
          <div>
            <div className="rounded-xl bg-[#F7FBF7] p-4"><h3 className="text-sm font-bold text-[#315B42]">{tx("Care suggestions")}</h3><ul className="mt-3 space-y-2 text-xs leading-5 text-[#58715D] [overflow-wrap:anywhere]">
              <CheckinSuggestion counts={careSummary.source_counts} />
              {(careSummary.source_counts.appetite_changes + careSummary.source_counts.stool_changes + careSummary.source_counts.mood_changes) > 0 && <li>{tx("• You recorded changes in appetite, stool or mood. Keep the date and details together; ask your veterinarian if you have concerns.")}</li>}
              {careSummary.source_counts.medical_visits > 0 && <li>
                {tx("• Review the clinic notes and follow-up instructions in {0}’s medical visit history below.", activePet.name)}
              </li>}
            </ul><Link to={`/account/companion?scenario=daily&pet_id=${activePet.id}`} className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-[#3F7652]">{tx("Open Pet Companion") + " "}<ArrowRight className="size-3.5" aria-hidden="true" /></Link></div>
          </div>
        </section>}

        <section className="mb-7 rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5" aria-labelledby="daily-history-title">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4E8060]"><CalendarDays className="size-4" aria-hidden="true" /> {careDateLabel(shiftDay(periodEnd, -13), false)} – {careDateLabel(periodEnd)}</p><h2 id="daily-history-title" className="font-comfortaa text-lg font-bold text-[#315B42]">{tx("Daily check-ins for {0}", petName)}</h2></div>
            {history && <span className="rounded-full bg-[#EDF6ED] px-3 py-1.5 text-xs font-semibold text-[#58715D]">
              {history.summary.log_count === 1 ? tx("1 saved day") : tx("{0} saved days", history.summary.log_count)}
            </span>}
          </div>
          {historyError && <CareLoadError message={tx(historyError)} label={tx("Retry daily records")}
            retry={() => retryHistory(value => value + 1)} />}
          {activePet && history && !historyError && !isLoadingHistory &&
            <CheckinCalendar petId={activePet.id} end={periodEnd} items={history.items} />}
          {isLoadingHistory ? <p className="rounded-xl bg-[#F7FBF7] p-6 text-center text-sm text-[#718174]">{tx("Loading saved check-ins…")}</p> : !history ? null : history.items.length ? <div className="space-y-3">{history.items.map((log) => <article key={log.id} id={`check-in-${log.log_date}`} tabIndex={-1} className="scroll-mt-24 rounded-xl border border-[#E7EEE7] p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-comfortaa text-sm font-bold text-[#315B42]">{new Date(`${log.log_date}T00:00:00Z`).toLocaleDateString(siteLocale(), { timeZone: "UTC", weekday: "long", month: "short", day: "numeric", year: "numeric" })}</h3>{activePet && <Link className="text-xs font-semibold text-[#3F7652] underline" to={dailyLink(activePet.id, log.log_date, periodEnd)}>{tx("Update check-in")}</Link>}<span className="text-xs text-[#718174]">{log.activity_minutes == null ? tx("Activity not timed") : tx("{0} min activity", log.activity_minutes)}{log.activity_distance_km != null ? (" " + tx("· {0} km", log.activity_distance_km)) : ""}</span></div><div className="grid gap-2 sm:grid-cols-3"><p className="rounded-lg bg-[#F7FBF7] px-3 py-2 text-xs text-[#58715D]">{tx("Appetite:") + " "}<strong>{statusLabel(log.appetite_status, "Normal", "Changed")}</strong>{log.appetite_details ? ` · ${log.appetite_details}` : ""}</p><p className="rounded-lg bg-[#F7FBF7] px-3 py-2 text-xs text-[#58715D]">{tx("Stool:") + " "}<strong>{statusLabel(log.stool_status, "Normal", "Changed")}</strong>{log.stool_details ? ` · ${log.stool_details}` : ""}</p><p className="rounded-lg bg-[#F7FBF7] px-3 py-2 text-xs text-[#58715D]">{tx("Mood:") + " "}<strong>{statusLabel(log.mood_status, "Good", "Different")}</strong>{log.mood_details ? ` · ${log.mood_details}` : ""}</p></div>{(log.water_note || log.medication_note || log.notes) && <div className="mt-3 space-y-1 text-xs leading-5 text-[#66796A]">{log.water_note && <p><strong>{tx("Water:")}</strong> {log.water_note}</p>}{log.medication_note && <p><strong>{tx("Medication:")}</strong> {log.medication_note}</p>}{log.notes && <p className="whitespace-pre-wrap"><strong>{tx("Notes:")}</strong> {log.notes}</p>}</div>}</article>)}</div> : <div className="rounded-xl bg-[#F7FBF7] p-6 text-center"><HeartPulse className="mx-auto size-6 text-[#6B9573]" aria-hidden="true" /><p className="mt-2 text-sm font-semibold text-[#526B57]">{tx("No check-ins saved for these dates.")}</p><p className="mt-1 text-xs text-[#718174]">{tx("Daily notes you save in Pet Companion will appear here.")}</p><Link to={activePet ? dailyLink(activePet.id, periodEnd, periodEnd) : "/account/companion"} className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-[#3F7652]">{tx("Record a check-in") + " "}<ArrowRight className="size-4" /></Link></div>}
        </section>

        {activePet && searchParams.get("reminders") !== "1" && <CareReminders pet={activePet} focus={false} />}
        {!groomingFirst && groomingHistory}

        {activePet && <PetCareSharingSection petId={activePet.id} petName={activePet.name} />}

        {activePet && <MedicalHistory key={activePet.id} pet={activePet} />}
      </AccountContentContainer>
    </div>
  );
}

function SummaryCount({ label, value }: { label: string; value: number }) {
  const tx = useSiteText();
  return <div className="rounded-lg bg-[#F7FBF7] px-3 py-2"><p className="text-[10px] font-semibold text-[#718174]">{tx(label)}</p><p className="mt-1 font-comfortaa text-lg font-bold text-[#315B42]">{value}</p></div>;
}
