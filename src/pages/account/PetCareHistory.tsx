import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CalendarDays, Clock3, Footprints, Pill, Sparkles } from "lucide-react";
import { toast } from "sonner";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { getPetDailyHistory, getPets, type PetDailyHistoryOut, type PetDailyLogOut, type PetOut } from "@/lib/api";

function localIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function fourteenDaysAgo() {
  const date = new Date();
  date.setDate(date.getDate() - 13);
  return localIsoDate(date);
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function activityTime(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  if (!hours) return `${remaining} min`;
  return remaining ? `${hours} hr ${remaining} min` : `${hours} hr`;
}

function DailyLogCard({ log, pet, onEdit }: { log: PetDailyLogOut; pet: PetOut; onEdit: () => void }) {
  const changes = [
    log.appetite_status === "changed" ? { title: "Appetite", details: log.appetite_details } : null,
    log.mood_status === "different" ? { title: "Mood & energy", details: log.mood_details } : null,
    log.stool_status === "changed" ? { title: "Stool", details: log.stool_details } : null,
  ].filter((item): item is { title: string; details: string } => item !== null);

  return (
    <article className="rounded-2xl border border-[#E5EAE0] bg-white p-5 shadow-[0_4px_16px_rgba(42,64,31,0.035)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#829078]">{pet.name}</p>
          <h3 className="mt-1 text-lg font-bold text-[#344331]">{formatDate(log.log_date)}</h3>
        </div>
        <button type="button" onClick={onEdit} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#CAD8BF] px-3.5 text-xs font-semibold text-[#587538] transition hover:bg-[#F3F7EF]">Edit this check-in <ArrowRight className="size-3.5" /></button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${log.appetite_status === "changed" ? "bg-amber-50 text-amber-800" : "bg-[#F0F4EC] text-[#607257]"}`}>{log.appetite_status === "changed" ? "Appetite changed" : "Appetite usual"}</span>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${log.mood_status === "different" ? "bg-amber-50 text-amber-800" : "bg-[#F0F4EC] text-[#607257]"}`}>{log.mood_status === "different" ? "Mood different" : "Mood usual"}</span>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${log.stool_status === "changed" ? "bg-amber-50 text-amber-800" : "bg-[#F0F4EC] text-[#607257]"}`}>{log.stool_status === "changed" ? "Stool changed" : "Stool usual"}</span>
      </div>

      {changes.length > 0 && <div className="mt-4 space-y-2 rounded-xl bg-[#FBF8F2] p-4">{changes.map((change) => <p key={change.title} className="text-sm leading-6 text-[#59614F]"><strong className="text-[#47533E]">{change.title}:</strong> {change.details}</p>)}</div>}

      <div className="mt-4 grid gap-2 text-sm text-[#64705E] sm:grid-cols-2">
        {log.activity_minutes !== null && <p className="flex items-center gap-2"><Clock3 className="size-4 text-[#829078]" /> Activity: {activityTime(log.activity_minutes)}</p>}
        {log.activity_distance_km !== null && <p className="flex items-center gap-2"><Footprints className="size-4 text-[#829078]" /> Walk: {log.activity_distance_km} km</p>}
        {log.water_note && <p><span className="font-semibold text-[#52634B]">Water:</span> {log.water_note}</p>}
        {log.medication_note && <p className="flex items-start gap-2"><Pill className="mt-0.5 size-4 shrink-0 text-[#829078]" /> {log.medication_note}</p>}
      </div>
      {log.notes && <p className="mt-3 border-t border-[#EEF1EB] pt-3 text-sm leading-6 text-[#64705E]">{log.notes}</p>}
    </article>
  );
}

export default function PetCareHistory() {
  const navigate = useNavigate();
  const [pets, setPets] = useState<PetOut[]>([]);
  const [selectedPetId, setSelectedPetId] = useState<number | null>(null);
  const [startDate, setStartDate] = useState(fourteenDaysAgo());
  const [endDate, setEndDate] = useState(localIsoDate(new Date()));
  const [history, setHistory] = useState<PetDailyHistoryOut | null>(null);
  const [isLoadingPets, setIsLoadingPets] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    getPets({ page: 1, page_size: 50 })
      .then((response) => {
        if (!active) return;
        const available = response.items.filter((pet) => !pet.is_memorialized);
        setPets(available);
        setSelectedPetId(available[0]?.id ?? null);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not load your pets."))
      .finally(() => active && setIsLoadingPets(false));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedPetId) {
      setHistory(null);
      return;
    }
    let active = true;
    setIsLoading(true);
    getPetDailyHistory({ petId: selectedPetId, startDate, endDate, page: 1, pageSize: 50 })
      .then((result) => active && setHistory(result))
      .catch((error) => {
        if (active) {
          setHistory(null);
          toast.error(error instanceof Error ? error.message : "Could not load care history.");
        }
      })
      .finally(() => active && setIsLoading(false));
    return () => { active = false; };
  }, [selectedPetId, startDate, endDate]);

  const selectedPet = pets.find((pet) => pet.id === selectedPetId);
  const summary = history?.summary;
  const changeCount = summary ? summary.appetite_change_count + summary.mood_change_count + summary.stool_change_count : 0;

  const loadMore = async () => {
    if (!history || !selectedPetId) return;
    setIsLoadingMore(true);
    try {
      const next = await getPetDailyHistory({ petId: selectedPetId, startDate, endDate, page: history.page + 1, pageSize: history.page_size });
      setHistory({ ...next, items: [...history.items, ...next.items] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load older check-ins.");
    } finally {
      setIsLoadingMore(false);
    }
  };

  const openLog = (log: PetDailyLogOut) => {
    navigate(`/account/companion?pet_id=${log.pet_id}&date=${log.log_date}`);
  };

  const fieldClass = "mt-1.5 min-h-11 w-full rounded-xl border border-[#D8E1D0] bg-white px-3.5 py-2.5 text-sm text-[#344331] outline-none transition focus:border-[#587538] focus:ring-2 focus:ring-[#587538]/15";
  const labelClass = "text-xs font-semibold text-[#52634B]";

  return (
    <AccountContentContainer className="px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto w-full max-w-[960px] space-y-6 pb-8">
        <header className="rounded-3xl bg-[#EAF1E4] p-5 sm:p-7">
          <Link to="/account/companion" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#587538] hover:text-[#49652E]"><ArrowRight className="size-4 rotate-180" /> Pet Companion</Link>
          <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#587538]"><Sparkles className="size-4" /> Care History</p>
              <h1 className="mt-1 text-2xl font-bold text-[#344331] sm:text-3xl">A clear view of everyday care</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-[#62705C]">Review your notes and patterns for the selected period. This recap reports what you entered; it does not diagnose.</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:min-w-[180px]">
              <label className={labelClass}>Pet<select className={fieldClass} value={selectedPetId ?? ""} onChange={(event) => setSelectedPetId(Number(event.target.value))}>{pets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}</select></label>
            </div>
          </div>
        </header>

        {isLoadingPets ? <div className="rounded-2xl bg-white p-8 text-center text-sm text-[#667361]">Loading your pets…</div> : pets.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE5D5] bg-white p-8 text-center"><h2 className="text-lg font-semibold text-[#344331]">Add a pet to start a care history</h2><Link to="/account/pets/new" className="mt-5 inline-flex rounded-full bg-[#587538] px-5 py-3 text-sm font-semibold text-white">Add a pet</Link></div>
        ) : <>
          <section className="rounded-3xl border border-[#E2E8DD] bg-white p-5 shadow-[0_8px_28px_rgba(42,64,31,0.04)] sm:p-6">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#52634B]"><CalendarDays className="size-4 text-[#587538]" /> Choose a date range</div>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <label className={labelClass}>From<input className={fieldClass} type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} /></label>
              <label className={labelClass}>To<input className={fieldClass} type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} /></label>
              <button type="button" onClick={() => { setStartDate(fourteenDaysAgo()); setEndDate(localIsoDate(new Date())); }} className="min-h-11 rounded-xl border border-[#CAD8BF] px-4 text-sm font-semibold text-[#587538] hover:bg-[#F3F7EF]">Last 14 days</button>
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.12em] text-[#829078]">14-day care recap</p><h2 className="mt-1 text-xl font-bold text-[#344331]">What your entries show</h2></div>{selectedPet && <Link to={`/account/companion?pet_id=${selectedPet.id}`} className="text-sm font-semibold text-[#587538] hover:underline">Add today’s check-in</Link>}</div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#E2E8DD] bg-white p-4"><p className="text-xs font-semibold text-[#7B8775]">Check-ins saved</p><p className="mt-1 text-2xl font-bold text-[#344331]">{summary?.log_count ?? 0}</p><p className="text-xs text-[#899284]">within this date range</p></div>
              <div className="rounded-2xl border border-[#E2E8DD] bg-white p-4"><p className="text-xs font-semibold text-[#7B8775]">Changes noted</p><p className="mt-1 text-2xl font-bold text-[#344331]">{changeCount}</p><p className="text-xs text-[#899284]">appetite, mood, or stool</p></div>
              <div className="rounded-2xl border border-[#E2E8DD] bg-white p-4"><p className="text-xs font-semibold text-[#7B8775]">Activity entered</p><p className="mt-1 text-2xl font-bold text-[#344331]">{activityTime(summary?.activity_minutes_total ?? 0)}</p><p className="text-xs text-[#899284]">{Number(summary?.activity_distance_km_total ?? 0).toFixed(1)} km recorded</p></div>
              <div className="rounded-2xl border border-[#E2E8DD] bg-white p-4"><p className="text-xs font-semibold text-[#7B8775]">Medication notes</p><p className="mt-1 text-2xl font-bold text-[#344331]">{summary?.medication_note_count ?? 0}</p><p className="text-xs text-[#899284]">days with a medication note</p></div>
            </div>
            {summary && <p className="mt-3 text-xs text-[#879181]">Changes entered: appetite {summary.appetite_change_count}, mood {summary.mood_change_count}, stool {summary.stool_change_count}. These counts reflect your notes only.</p>}
          </section>

          <section className="space-y-3">
            <div className="flex items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.12em] text-[#829078]">Daily entries</p><h2 className="mt-1 text-xl font-bold text-[#344331]">{selectedPet?.name ?? "Pet"}’s timeline</h2></div>{history && <span className="text-sm text-[#7B8775]">{history.total} record{history.total === 1 ? "" : "s"}</span>}</div>
            {isLoading ? <div className="rounded-2xl bg-white p-8 text-center text-sm text-[#788273]">Loading care history…</div> : !history?.items.length ? (
              <div className="rounded-2xl border border-[#E2E8DD] bg-white px-5 py-10 text-center"><p className="font-semibold text-[#52604C]">No check-ins in this date range</p><p className="mt-1 text-sm text-[#7B8775]">Change the dates, or start a check-in for {selectedPet?.name ?? "your pet"}.</p><Link to={`/account/companion?pet_id=${selectedPetId}`} className="mt-4 inline-flex items-center gap-1 rounded-full bg-[#587538] px-5 py-3 text-sm font-semibold text-white">Open Pet Companion <ArrowRight className="size-4" /></Link></div>
            ) : (
              <>
                {history.items.map((log) => <DailyLogCard key={log.id} log={log} pet={selectedPet!} onEdit={() => openLog(log)} />)}
                {history.has_more && <div className="pt-2 text-center"><button type="button" disabled={isLoadingMore} onClick={() => void loadMore()} className="min-h-11 rounded-full border border-[#CAD8BF] px-6 text-sm font-semibold text-[#587538] hover:bg-[#F3F7EF] disabled:opacity-50">{isLoadingMore ? "Loading…" : "Load older check-ins"}</button></div>}
              </>
            )}
          </section>
        </>}
      </div>
    </AccountContentContainer>
  );
}
