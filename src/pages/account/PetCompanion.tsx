import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Mic, MicOff, Sparkles } from "lucide-react";
import { toast } from "sonner";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import PetSpendCapture from "@/components/account/PetSpendCapture";
import { getPetDailyLog, getPets, savePetDailyLog, type PetDailyLogOut, type PetOut } from "@/lib/api";

type DailyForm = Omit<PetDailyLogOut, "id" | "pet_id" | "updated_at">;
type SpeechRecognitionEventLike = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const speechWindow = () => window as unknown as {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function emptyDailyForm(logDate: string): DailyForm {
  return {
    log_date: logDate,
    appetite_status: "normal",
    appetite_details: "",
    mood_status: "good",
    mood_details: "",
    stool_status: "normal",
    stool_details: "",
    activity_minutes: null,
    activity_distance_km: null,
    water_note: "",
    medication_note: "",
    notes: "",
  };
}

function ChoiceButtons<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {options.map((option) => {
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`min-h-10 rounded-full border px-4 text-sm font-medium transition ${active ? "border-[#587538] bg-[#EAF1E4] text-[#49652E]" : "border-[#E0E6DB] bg-white text-[#697564] hover:border-[#A6BA95]"}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export default function PetCompanion() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedPetId = Number(searchParams.get("pet_id")) || null;
  const initialDate = searchParams.get("date") || localDate();
  const [pets, setPets] = useState<PetOut[]>([]);
  const [selectedPetId, setSelectedPetId] = useState<number | null>(null);
  const [logDate, setLogDate] = useState(initialDate);
  const [form, setForm] = useState<DailyForm>(emptyDailyForm(initialDate));
  const [isLoadingPets, setIsLoadingPets] = useState(true);
  const [isLoadingLog, setIsLoadingLog] = useState(false);
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceUnavailable, setVoiceUnavailable] = useState(false);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    let active = true;
    getPets({ page: 1, page_size: 50 })
      .then((response) => {
        if (!active) return;
        const availablePets = response.items.filter((pet) => !pet.is_memorialized);
        setPets(availablePets);
        const requestedPet = availablePets.find((pet) => pet.id === requestedPetId);
        setSelectedPetId(requestedPet?.id ?? availablePets[0]?.id ?? null);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not load your pets."))
      .finally(() => active && setIsLoadingPets(false));
    return () => { active = false; };
  }, [requestedPetId]);

  useEffect(() => {
    if (!selectedPetId) {
      setForm(emptyDailyForm(logDate));
      return;
    }
    let active = true;
    setIsLoadingLog(true);
    getPetDailyLog(selectedPetId, logDate)
      .then((log) => {
        if (!active) return;
        if (log) {
          const { id: _id, pet_id: _petId, updated_at: _updatedAt, ...dailyForm } = log;
          setForm(dailyForm);
        } else {
          setForm(emptyDailyForm(logDate));
        }
      })
      .catch((error) => {
        if (active) toast.error(error instanceof Error ? error.message : "Could not load this check-in.");
      })
      .finally(() => active && setIsLoadingLog(false));
    return () => { active = false; };
  }, [selectedPetId, logDate]);

  useEffect(() => () => speechRef.current?.stop(), []);

  const update = <K extends keyof DailyForm>(key: K, value: DailyForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const startVoiceEntry = () => {
    if (speechRef.current) {
      speechRef.current.stop();
      return;
    }
    const SpeechRecognition = speechWindow().SpeechRecognition ?? speechWindow().webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceUnavailable(true);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-CA";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) setForm((current) => ({ ...current, notes: [current.notes.trim(), transcript].filter(Boolean).join(" ") }));
    };
    recognition.onerror = () => toast.error("Voice entry stopped. You can type your note instead.");
    recognition.onend = () => {
      speechRef.current = null;
      setIsListening(false);
    };
    speechRef.current = recognition;
    setVoiceUnavailable(false);
    setIsListening(true);
    recognition.start();
  };

  const handleDailySave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPetId) return;
    if (form.appetite_status === "changed" && !form.appetite_details.trim()) return toast.error("Add a detail about the appetite change.");
    if (form.mood_status === "different" && !form.mood_details.trim()) return toast.error("Add a detail about the mood change.");
    if (form.stool_status === "changed" && !form.stool_details.trim()) return toast.error("Add a detail about the stool change.");
    setIsSavingLog(true);
    try {
      const saved = await savePetDailyLog(selectedPetId, form);
      setForm({
        log_date: saved.log_date,
        appetite_status: saved.appetite_status,
        appetite_details: saved.appetite_details,
        mood_status: saved.mood_status,
        mood_details: saved.mood_details,
        stool_status: saved.stool_status,
        stool_details: saved.stool_details,
        activity_minutes: saved.activity_minutes,
        activity_distance_km: saved.activity_distance_km,
        water_note: saved.water_note,
        medication_note: saved.medication_note,
        notes: saved.notes,
      });
      toast.success("Daily check-in saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this check-in.");
    } finally {
      setIsSavingLog(false);
    }
  };

  const selectedPet = pets.find((pet) => pet.id === selectedPetId);
  const fieldClass = "mt-1.5 min-h-11 w-full rounded-xl border border-[#D8E1D0] bg-white px-3.5 py-2.5 text-sm text-[#344331] outline-none transition focus:border-[#587538] focus:ring-2 focus:ring-[#587538]/15";
  const labelClass = "text-xs font-semibold text-[#52634B]";

  return (
    <AccountContentContainer className="px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto w-full max-w-[960px] space-y-6 pb-8">
        <header className="flex flex-col justify-between gap-4 rounded-3xl bg-[#EAF1E4] p-5 sm:flex-row sm:items-center sm:p-7">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#587538]"><Sparkles className="size-4" /> Pet Companion</div>
            <h1 className="text-2xl font-bold text-[#344331] sm:text-3xl">A simple check-in for today</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#62705C]">Tell us how your pet ate, felt, and moved. If something changed, add a little detail so the record is useful later.</p>
          </div>
          <button type="button" onClick={() => navigate("/account/spending")} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[#A8BB98] bg-white px-5 text-sm font-semibold text-[#49652E] transition hover:bg-[#F8FBF6]">
            View pet spending <ArrowRight className="size-4" />
          </button>
        </header>

        {isLoadingPets ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-[#667361]">Loading your pets…</div>
        ) : pets.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE5D5] bg-white p-8 text-center">
            <h2 className="text-lg font-semibold text-[#344331]">Add a pet to begin</h2>
            <p className="mt-2 text-sm text-[#687463]">Your daily check-ins and spending records will be saved to your pet account.</p>
            <button type="button" onClick={() => navigate("/account/pets/new")} className="mt-5 rounded-full bg-[#587538] px-5 py-3 text-sm font-semibold text-white">Add a pet</button>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
              <label className={labelClass}>
                Pet
                <select className={fieldClass} value={selectedPetId ?? ""} onChange={(event) => setSelectedPetId(Number(event.target.value))}>
                  {pets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
                </select>
              </label>
              <label className={labelClass}>
                Check-in date
                <input className={fieldClass} type="date" value={logDate} onChange={(event) => setLogDate(event.target.value)} />
              </label>
            </div>

            <form onSubmit={handleDailySave} className="rounded-3xl border border-[#E2E8DD] bg-white p-5 shadow-[0_8px_28px_rgba(42,64,31,0.05)] sm:p-7">
              <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-[#ECF0E9] pb-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#829078]">Daily check-in</p>
                  <h2 className="mt-1 text-xl font-bold text-[#344331]">How was {selectedPet?.name ?? "your pet"} today?</h2>
                </div>
                <Link to="/account/care-history" className="inline-flex items-center gap-1 text-xs font-semibold text-[#587538] hover:underline">View care history <ArrowRight className="size-3.5" /></Link>
                {isLoadingLog && <span className="text-xs text-[#7B8775]">Loading saved check-in…</span>}
              </div>

              <div className="space-y-6">
                <section>
                  <h3 className="text-sm font-semibold text-[#344331]">Appetite</h3>
                  <p className="mt-1 text-xs text-[#7B8775]">Did {selectedPet?.name ?? "your pet"} eat as usual?</p>
                  <ChoiceButtons value={form.appetite_status} options={[{ value: "normal", label: "About normal" }, { value: "changed", label: "Something changed" }]} onChange={(value) => update("appetite_status", value)} />
                  {form.appetite_status === "changed" && <textarea className={`${fieldClass} min-h-[88px]`} value={form.appetite_details} onChange={(event) => update("appetite_details", event.target.value)} placeholder="For example: ate less than usual, skipped breakfast, or seemed unusually hungry." required />}
                </section>

                <section>
                  <h3 className="text-sm font-semibold text-[#344331]">Mood and energy</h3>
                  <p className="mt-1 text-xs text-[#7B8775]">How did {selectedPet?.name ?? "your pet"} seem today?</p>
                  <ChoiceButtons value={form.mood_status} options={[{ value: "good", label: "Usual for them" }, { value: "different", label: "Different today" }]} onChange={(value) => update("mood_status", value)} />
                  {form.mood_status === "different" && <textarea className={`${fieldClass} min-h-[88px]`} value={form.mood_details} onChange={(event) => update("mood_details", event.target.value)} placeholder="What was different? For example: quieter, restless, playful, or low energy." required />}
                </section>

                <section>
                  <h3 className="text-sm font-semibold text-[#344331]">Stool</h3>
                  <p className="mt-1 text-xs text-[#7B8775]">Anything unusual about their bowel movement?</p>
                  <ChoiceButtons value={form.stool_status} options={[{ value: "normal", label: "No change" }, { value: "changed", label: "There was a change" }]} onChange={(value) => update("stool_status", value)} />
                  {form.stool_status === "changed" && <textarea className={`${fieldClass} min-h-[88px]`} value={form.stool_details} onChange={(event) => update("stool_details", event.target.value)} placeholder="Describe what you noticed, such as consistency, colour, frequency, or discomfort." required />}
                </section>

                <section>
                  <h3 className="text-sm font-semibold text-[#344331]">Activity</h3>
                  <p className="mt-1 text-xs text-[#7B8775]">A rough estimate is enough. You can leave either field blank.</p>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className={labelClass}>Active minutes<input className={fieldClass} type="number" min="0" max="1440" value={form.activity_minutes ?? ""} onChange={(event) => update("activity_minutes", event.target.value === "" ? null : Number(event.target.value))} placeholder="e.g. 45" /></label>
                    <label className={labelClass}>Walk distance (km)<input className={fieldClass} type="number" min="0" step="0.1" value={form.activity_distance_km ?? ""} onChange={(event) => update("activity_distance_km", event.target.value === "" ? null : event.target.value)} placeholder="e.g. 2.5" /></label>
                  </div>
                </section>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelClass}>Water or drinking notes<input className={fieldClass} value={form.water_note} onChange={(event) => update("water_note", event.target.value)} placeholder="e.g. drank less than usual" /></label>
                  <label className={labelClass}>Medication or supplements<input className={fieldClass} value={form.medication_note} onChange={(event) => update("medication_note", event.target.value)} placeholder="What was given today?" /></label>
                </div>

                <section>
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="daily-notes" className="text-sm font-semibold text-[#344331]">Anything else you want to remember?</label>
                    <button type="button" onClick={startVoiceEntry} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition ${isListening ? "border-red-200 bg-red-50 text-red-700" : "border-[#CAD8BF] bg-[#F7FAF4] text-[#49652E] hover:bg-[#EDF4E8]"}`}>
                      {isListening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                      {isListening ? "Stop voice entry" : "Speak a note"}
                    </button>
                  </div>
                  <textarea id="daily-notes" className={`${fieldClass} min-h-[110px]`} value={form.notes} onChange={(event) => update("notes", event.target.value)} placeholder="Add a short note, or use voice entry." />
                  {voiceUnavailable && <p className="mt-2 text-xs text-[#7B8775]">Voice typing is not supported by this browser. You can still type your note here.</p>}
                </section>
              </div>

              <div className="mt-7 flex flex-col-reverse justify-between gap-3 border-t border-[#ECF0E9] pt-5 sm:flex-row sm:items-center">
                <p className="text-xs leading-5 text-[#84907E]">This is a personal care record, not a diagnosis.</p>
                <button type="submit" disabled={isSavingLog || isLoadingLog} className="min-h-12 rounded-full bg-[#587538] px-7 text-sm font-semibold text-white transition hover:bg-[#49652E] disabled:cursor-not-allowed disabled:opacity-60">{isSavingLog ? "Saving check-in…" : "Save daily check-in"}</button>
              </div>
            </form>

            <section className="rounded-3xl border border-[#E2E8DD] bg-white p-5 shadow-[0_8px_28px_rgba(42,64,31,0.04)] sm:p-7">
              <div className="mb-5 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#829078]">Pet spending</p>
                  <h2 className="mt-1 text-xl font-bold text-[#344331]">Save a purchase or receipt</h2>
                  <p className="mt-1 text-sm text-[#71806B]">Type the details or attach a receipt or online order screenshot.</p>
                </div>
                <Link to="/account/spending" className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-[#587538] hover:text-[#49652E] sm:inline-flex">History <ArrowRight className="size-4" /></Link>
              </div>
              <PetSpendCapture pets={pets} initialPetId={selectedPetId} onSaved={() => {}} />
              <Link to="/account/spending" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-[#587538] hover:text-[#49652E] sm:hidden">View monthly spending <ArrowRight className="size-4" /></Link>
            </section>
          </>
        )}
      </div>
    </AccountContentContainer>
  );
}
