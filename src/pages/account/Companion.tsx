import { clinicDocumentLabels } from "./clinicDocumentLabels";
import { useSiteText, uiText } from "@/i18n/language";
import { prepareReceiptPhoto, receiptPhotoTypes } from "@/lib/receiptPhoto";
import { useCompanionVoice } from "./useCompanionVoice";
import { useCompanionSession } from "./useCompanionSession";
import { useOfferReach } from "./useOfferReach";
import OfferPromotionLabel from "./OfferPromotionLabel";
import { ChooseAvailablePet, usePetRoute } from "./usePetRoute";
import PetCareSharingSection from "./PetCareSharingSection";
import { VetReminderEditor, careKind } from "./VetReminderEditor";
import { CareReminderLink } from "./CareReminders";
import { recordCareLabel } from "./preventiveCalendar";
import { useCompanionPicks } from "./useCompanionPicks";
import { OfferInterestsPanel } from "./OfferInterests";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { SubmissionConflict } from "@/lib/ownerSubmission";
import { useAuthStore } from "@/components/auth/authStore";
import { useAccountStore } from "@/components/account/accountStore";
import { Icon } from "@/components/common/Icon";
import {
  buildImageUrl,
  createMedicalVisit,
  createPetSpend,
  extractPetSpendReceipt,
  getCompanionChatCapability,
  getReminders,
  saveReminders,
  type VetDate,
  type PetReminders,
  getPetCareSummary,
  getMessages,
  type MessageOut,
  getPetDailyLog,
  getPetSupplyItems,
  savePetDailyLog,
  sendCompanionChat,
  uploadMedicalVisitDocument,
  uploadPetSpendReceipt,
  type LocalOfferOut,
  type PetCareGoalKey,
  type PetCareSummaryOut,
  type PetDailyLogOut,
  type PetOut,
  type PetSpendingCategory,
  type PetSupplyItemOut,
} from "@/lib/api";
import type { CompanionScenario } from "./CompanionConversation";
import { careDateLabel, careToday, isCareDate, shiftDay } from "./carePeriod";
import { checkDailyRecord, dailyMatches, dailyReplacements, dailyUpdate, movementTotals, nextCareStep, supplyLink, type CapturedDaily, type CapturedField } from "./companionDaily";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useCareFocus } from "./useCareFocus";
import { useCareDay } from "./useCareDay";
import "./Companion.css";

interface DailyReview {
  record: PetDailyLogOut;
  changes: ReturnType<typeof dailyReplacements>;
  draft: CapturedDaily;
}

interface SpendingDraft {
  merchant: string;
  description: string;
  amount: string;
  spendDate: string;
  category: PetSpendingCategory;
  petId: number | null;
  receiptCurrency?: string | null;
  receiptSourceAmount?: string | null;
}

import {newVisit, visitPrompt, visitSteps, visitDate, visitSummary, type MedicalDraft, type VisitStep} from "./medicalChat";
const visitAction="min-h-10 cursor-pointer rounded-full border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-semibold text-[#315B42]";

interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  files?: string[];
  capturedTags?: string[];
  medicalNote?: boolean;
  bookingCta?: boolean;
}

interface QuickReply {
  id: string;
  label: string;
  onSelect: () => void;
}

const previewPets: PetOut[] = [
  {
    id: -1,
    name: "Mochi",
    pet_type: "Dog",
    breed: "Cavapoo",
    birthday: "2021-05-14",
    gender: "Female",
    primary_photo: null,
    photos: [],
  },
];

const validScenarios: CompanionScenario[] = ["daily", "spending", "grooming", "medical", "chat"];

const careGoalOptions: { id: PetCareGoalKey; label: string; hint: string }[] = [
  { id: "daily_routine", label: "Daily routine", hint: "Keep a simple check-in habit" },
  { id: "activity", label: "Activity", hint: "Remember walks and play" },
  { id: "feeding", label: "Appetite & feeding", hint: "Notice eating changes" },
  { id: "coat_care", label: "Coat care", hint: "Keep grooming notes handy" },
  { id: "spending", label: "Pet spending", hint: "Keep purchase records together" },
  { id: "vet_follow_up", label: "Vet follow-up", hint: "Organize questions and visit notes" },
];

const spendingCategories: { value: PetSpendingCategory; label: string }[] = [
  { value: "food", label: "Food & treats" },
  { value: "medical", label: "Medical" },
  { value: "grooming", label: "Grooming" },
  { value: "supplies", label: "Supplies" },
  { value: "daycare_training", label: "Daycare & training" },
  { value: "other", label: "Other" },
];

const EMPTY_CAPTURED: CapturedDaily = {
  appetite: null,
  stool: null,
  mood: null,
  activity: null,
  water: null,
  medication: null,
  extra: null,
};

function localDateString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function makeIdempotencyKey(prefix: string) {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function PetAvatar({ pet, size = "sm" }: { pet: PetOut; size?: "sm" | "lg" }) {
  const photo = pet.primary_photo || pet.photos?.[0];
  const dim = size === "lg" ? "w-14 h-14" : "w-6 h-6";
  const iconDim = size === "lg" ? "w-7 h-7" : "w-3.5 h-3.5";
  return (
    <span
      className={`inline-flex ${dim} shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F1F6EB] border border-[#D4E2C3] text-[#587538]`}
    >
      {photo ? (
        <img src={buildImageUrl(photo)} alt="" className="size-full object-cover" />
      ) : (
        <Icon name="pet" className={iconDim} aria-hidden="true" />
      )}
    </span>
  );
}

function CompanionOfferCard({ offer, petId, enabled }: { offer: LocalOfferOut; petId: number; enabled: boolean }) {
  const elementRef = useOfferReach(offer.id, petId, enabled, offer.updated_at, offer.promoted);
  return (
    <article ref={elementRef} className="rounded-xl border border-[#E5D9D2] bg-[#FAF7F4] p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-[#352D2A]">{offer.title}</h3>
          <p className="mt-0.5 text-[11px] font-semibold text-[#587538]">
            {offer.partner_name} · {offer.discount_label}
          </p>
          <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-[#7B665D]">{offer.description}</p>
        </div>
        <OfferPromotionLabel promoted={offer.promoted} sponsored={offer.sponsored} />
      </div>
    </article>
  );
}

export default function Companion({
  previewMode = false,
  initialScenario: initialScenarioProp,
}: {
  previewMode?: boolean;
  initialScenario?: CompanionScenario;
}) {
  const tx = useSiteText();
  const [searchParams] = useSearchParams();
  const account = useAuthStore(state => state.userInfo?.id);
  const session = useCompanionSession(previewMode ? undefined : account);
  const { pets: accountPets, isLoadingPets, fetchPets } = useAccountStore();
  const pets = previewMode ? previewPets : accountPets;
  const { activePet, unavailable, choosePet } = usePetRoute(pets);
  const [hasCheckedPets, setHasCheckedPets] = useState(false);
  const routeScenario = searchParams.get("scenario");
  const requestedScenario = initialScenarioProp
    ?? (validScenarios.includes(routeScenario as CompanionScenario) ? routeScenario as CompanionScenario : null);

  // Fetch user pets
  useEffect(() => {
    if (previewMode) {
      setHasCheckedPets(true);
      return;
    }
    let active = true;
    void fetchPets().finally(() => {
      if (active) setHasCheckedPets(true);
    });
    return () => {
      active = false;
    };
  }, [fetchPets, previewMode]);

  if (session.status === "ended") return <section role="status" className="m-5 rounded-xl bg-[#F1F6EB] p-5 text-[#315B42]">
    <h1 className="font-bold">{tx("Your session changed")}</h1>
    <p className="my-2 text-sm">{tx("This conversation was closed to keep your pet records private.")}</p>
    <a href="/account/companion" className="font-semibold underline">{tx("Reopen Pet Companion")}</a>
  </section>;
  if (unavailable && pets.length) return <ChooseAvailablePet pets={pets} choosePet={choosePet} />;
  const linkedDay = requestedScenario === "daily" ? searchParams.get("log_date") : null;
  if (linkedDay !== null && (!isCareDate(linkedDay) || searchParams.getAll("log_date").length !== 1 || !searchParams.has("pet_id"))) {
    return <div role="alert" className="m-5 rounded-xl bg-white p-5 text-sm text-[#315B42]">
      {tx("This check-in link needs a pet and a valid date up to today.")}
      <Link className="ml-2 underline" to="/account/reports">{tx("Choose a day in Care History")}</Link>
    </div>;
  }
  return <>
    {session.status !== "ready" && <div role="status" className="m-5 rounded-xl bg-[#F1F6EB] p-5 text-[#315B42]">
      {session.status === "checking" ? tx("Checking your account…") : <>
        {tx("We couldn’t confirm your account. Your draft is hidden for privacy.")}
        <button type="button" className="ml-2 font-semibold underline" onClick={() => void session.check()}>{tx("Check again")}</button>
      </>}
    </div>}
    <div style={{ display: session.status === "ready" ? "contents" : "none" }}>
      <PetSession key={String(account) + ":" + `${activePet?.id}:${requestedScenario}:${linkedDay}`} linkedDay={linkedDay} returnEnd={searchParams.get("end_date")} draftOwner={account} guardDraftError={session.guardDraftError} activePet={activePet} pets={pets}
        choosePet={choosePet} requestedScenario={requestedScenario} previewMode={previewMode} canContinue={session.canContinue}
        sessionReady={session.status === "ready"}
        isLoadingPets={!previewMode && isLoadingPets} hasCheckedPets={hasCheckedPets} />
    </div>
  </>;
}

function PetSession({ activePet, draftOwner, guardDraftError, pets, choosePet, requestedScenario, previewMode, isLoadingPets, hasCheckedPets, linkedDay, returnEnd, canContinue, sessionReady }: {
  sessionReady: boolean;
  draftOwner?: string;
  guardDraftError: (error: unknown) => boolean;
  canContinue: () => boolean;
  linkedDay: string | null;
  returnEnd: string | null;
  activePet: PetOut | null;
  pets: PetOut[];
  choosePet: (id: number) => void;
  requestedScenario: CompanionScenario | null;
  previewMode: boolean;
  isLoadingPets: boolean;
  hasCheckedPets: boolean;
}) {
  const tx = useSiteText();
  const navigate = useNavigate();
  const activePetId = activePet?.id ?? null;
  const petQuery = activePetId && !previewMode ? `?pet_id=${activePetId}` : "";
  const historyLink = previewMode ? "/preview/care-history" : `/account/reports${petQuery}`;
  const groomingHistoryLink = previewMode ? "/preview/care-history?tab=grooming" : `${historyLink}#grooming-history`;
  const quoteLink = "/grooming/requests?tab=home&pet=" + (activePetId ?? "");
  const salonBookingLink = "/grooming/requests?tab=visit&pet=" + (activePetId ?? "");
  const storeCodeLink = `/grooming/store-qr${petQuery}`;
  const groomingReminderLink = `/account/reports?pet_id=${activePet?.id}&reminders=1&grooming=1`;
  const [petMenuOpen, setPetMenuOpen] = useState(false);

  // Live backend pet state
  const [todayCheckIn, setTodayCheckIn] = useState<"loading" | "saved" | "missing" | "unavailable">(
    previewMode ? "missing" : "loading",
  );
  const [todayLog, setTodayLog] = useState<PetDailyLogOut | null>(null);
  const [careSummary, setCareSummary] = useState<PetCareSummaryOut | null>(null);
  const [recentUpdates, setRecentUpdates] = useState<MessageOut[]>([]);
  const [suggestionHidden, setSuggestionHidden] = useState(false);
  const [lowSupplyItems, setLowSupplyItems] = useState<PetSupplyItemOut[]>([]);
  const [interestRevision, setInterestRevision] = useState(0);
  const picks = useCompanionPicks(previewMode ? null : activePetId, interestRevision);

  const focus = useCareFocus(activePetId, previewMode);

  // Conversation & live extraction state
  const [started, setStarted] = useState(false);
  const [mode, setMode] = useState<"free" | "checkin">("free");
  const [checkinStep, setCheckinStep] = useState(0);
  const [calendarDraft, setCalendarDraft] = useState<{ petId: number; initial: VetDate; index?: number; advance: boolean }>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const [inputText, setInputText] = useState("");
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const attachButton = useRef<HTMLButtonElement>(null);
  const attachOptions = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!attachMenuOpen) return;
    const panel = attachOptions.current;
    if (panel && panel.getBoundingClientRect().top < 72) {
      panel.scrollIntoView?.({ block: "start", behavior: "instant" });
    }
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAttachMenuOpen(false);
      attachButton.current?.focus();
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [attachMenuOpen]);
  const { listening, voiceNotice, toggleVoice, cancelVoice } = useCompanionVoice(inputText, text => {
    if (canContinue()) setInputText(text);
  });

  // Real AI chat capability & per-session privacy consent
  const [chatAvailable, setChatAvailable] = useState(false);
  const [chatConsentChecked, setChatConsentChecked] = useState(false);
  const [chatConsentAccepted, setChatConsentAccepted] = useState(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<string | null>(null);
  const [isSendingAi, setIsSendingAi] = useState(false);

  // Real receipt & medical files
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  // The candidate image isn't part of the expense until this specific choice is confirmed.
  const [pendingReceipt, setPendingReceipt] = useState<File | null>(null);
  const [preparingReceipt, setPreparingReceipt] = useState(false);
  const receiptConsentOpen = preparingReceipt || pendingReceipt !== null;
  const voicePaused = !sessionReady || receiptConsentOpen || !!calendarDraft || isSendingAi;
  useEffect(() => {
    if (voicePaused) cancelVoice();
  }, [voicePaused, cancelVoice]);
  const receiptVersion = useRef(0);
  const [readingMode, setReadingMode] = useState<"device" | "cloud" | "fallback" | null>(null);
  const isReadingReceipt = readingMode !== null;
  const activeScan = useRef<{ mode: "device" | "cloud"; controller: AbortController } | null>(null);
  const [receiptOffline, setReceiptOffline] = useState(() => navigator.onLine === false);
  useEffect(() => {
    const online = () => setReceiptOffline(false);
    const offline = () => {
      setReceiptOffline(true);
      if (activeScan.current?.mode !== "cloud") return;
      receiptVersion.current += 1;
      activeScan.current.controller.abort();
      activeScan.current = null;
      setReadingMode(null);
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      receiptVersion.current += 1;
      activeScan.current?.controller.abort();
      activeScan.current = null;
    };
  }, []);
  const [medicalFiles, setMedicalFiles] = useState<File[]>([]);
  const medicalLabels = clinicDocumentLabels(medicalFiles.map(file => file.name));

  // Captured structured records
  const [captured, setCaptured] = useState<CapturedDaily>(EMPTY_CAPTURED);
  const { today, refreshDay } = useCareDay();
  // An idle session follows the clock. Only a started check-in or an explicit
  // date selection stays pinned, including a link from Care History.
  const [dailyTarget, setDailyTarget] = useState<{ date: string; explicit: boolean } | null>(
    linkedDay ? { date: linkedDay, explicit: true } : null
  );
  const [dailyReview, setDailyReview] = useState<DailyReview | null>(null);
  const [reviewDay, setReviewDay] = useState(false);
  const recordDate = dailyTarget?.date ?? today;
  const earlier = recordDate !== today;
  const pinDailyDate = () => {
    const date = refreshDay();
    setDailyTarget(current => current ?? { date, explicit: false });
  };
  const reportEnd = isCareDate(returnEnd) && recordDate <= returnEnd && recordDate >= shiftDay(returnEnd, -13)
    ? returnEnd : recordDate;
  const savedRecordLink = !previewMode && activePetId
    ? `/account/reports?pet_id=${activePetId}&end_date=${reportEnd}#check-in-${recordDate}`
    : historyLink;
  const [dailySavedInSession, setDailySavedInSession] = useState(false);
  const [spendingDraft, setSpendingDraft] = useState<SpendingDraft | null>(null);
  const [spendingSaved, setSpendingSaved] = useState(false);
  const [savedExpense, setSavedExpense] = useState<{ link: string; date: string; missingReceipt: boolean; keptReceipt: boolean } | null>(null);
  const savingSpend = useRef(false);
  const [visitStep,setVisitStep] = useState<VisitStep|null>(null);
  const visitText = useRef<Partial<Record<VisitStep, string>>>({});
  const savingMedical=useRef(false);
  const [savedVisit,setSavedVisit]=useState<{date:string;link:string;missed:string[]}|null>(null);
  const [medicalDraft, setMedicalDraft] = useState<MedicalDraft | null>(null);
  const [medicalSaved, setMedicalSaved] = useState(false);

  // Saving & UI surfaces
  const [isSaving, setIsSaving] = useState(false);
  const [recordConflict, setRecordConflict] = useState<SubmissionConflict | null>(null);
  const [saveError, setSaveError] = useState("");
  const [savedBannerSummary, setSavedBannerSummary] = useState<string | null>(null);
  const [trayExpanded, setTrayExpanded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const updatesPanel = useRef<HTMLDetailsElement>(null);
  const [updatesRequest, setUpdatesRequest] = useState(0);

  // A click on the count should reveal the updates, even in an already open drawer.
  useEffect(() => {
    const panel = updatesPanel.current;
    if (!updatesRequest || !panel) return;
    panel.open = true;
    panel.querySelector("summary")?.focus({ preventScroll: true });
    panel.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, [updatesRequest]);

  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const receiptLibraryRef = useRef<HTMLInputElement | null>(null);
  const medicalInputRef = useRef<HTMLInputElement | null>(null);
  const spendKeyRef = useRef("");
  const medicalKeyRef = useRef("");
  const aiRequestIdRef = useRef(0);
  // Only successful AI turns belong here. The visible timeline also contains
  // guided answers, receipts and notes kept out of AI by the owner.
  const aiContext = useRef<Parameters<typeof sendCompanionChat>[0]["messages"]>([]);
  const msgCounterRef = useRef(1);
  const appliedScenarioKeyRef = useRef<string | null>(null);

  // Check AI chat capability once
  useEffect(() => {
    if (previewMode) {
      setChatAvailable(false);
      return;
    }
    let active = true;
    void getCompanionChatCapability()
      .then((cap) => {
        if (active) setChatAvailable(cap.enabled);
      })
      .catch(() => {
        if (active) setChatAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [previewMode]);

  const dailyReadVersion = useRef(0);
  useEffect(() => {
    if (!activePetId) return;
    setTodayLog(null);
    if (previewMode) {
      setTodayCheckIn("missing");
      return;
    }
    const version = ++dailyReadVersion.current;
    setTodayCheckIn("loading");
    void getPetDailyLog(activePetId, today)
      .then((entry) => {
        if (version !== dailyReadVersion.current) return;
        if (entry && (entry.pet_id !== activePetId || entry.log_date !== today)) {
          setTodayCheckIn("unavailable");
          return;
        }
        setTodayLog(entry);
        setTodayCheckIn(entry ? "saved" : "missing");
      })
      .catch(() => {
        if (version === dailyReadVersion.current) setTodayCheckIn("unavailable");
      });
    return () => { dailyReadVersion.current += 1; };
  }, [activePetId, previewMode, today]);

  useEffect(() => {
    if (!activePetId) return;
    if (previewMode) return;
    let active = true;
    getPetSupplyItems()
      .then((items) => {
        if (active) {
          setLowSupplyItems(items.filter((item) => item.is_low && item.remind_when_low && (item.pet_id === null || item.pet_id === activePetId)));
        }
      })
      .catch(() => {
        if (active) setLowSupplyItems([]);
      });

    getMessages({ channel: "in_app", scope: "user", page_size: 20 })
      .then(page => { if (active) setRecentUpdates(page.items); })
      .catch(() => { if (active) setRecentUpdates([]); });

    getPetCareSummary(activePetId)
      .then((summary) => {
        if (active) setCareSummary(summary);
      })
      .catch(() => {
        if (active) setCareSummary(null);
      });

    return () => {
      active = false;
    };
  }, [activePetId, previewMode]);

  useEffect(() => {
    const el = stageScrollRef.current;
    if (el && started) {
      el.scrollTo?.({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [messages, savedBannerSummary, pendingAiPrompt, receiptConsentOpen, started, calendarDraft]);

  useEffect(() => {
    const closeMenus = () => {
      setPetMenuOpen(false);
      setAttachMenuOpen(false);
    };
    document.addEventListener("click", closeMenus);
    return () => {
      document.removeEventListener("click", closeMenus);
    };
  }, []);

  const [reminders, setReminders] = useState<PetReminders>();
  const [calendarSaving, setCalendarSaving] = useState(false);
  const calendarVersion = useRef(0);
  useEffect(() => {
    let active = true;
    setReminders(undefined);
    setCalendarDraft(undefined);
    calendarVersion.current += 1;
    setCalendarSaving(false);
    if (!previewMode && activePetId) {
      void getReminders(activePetId)
        .then(result => { if (active) setReminders(result); })
        .catch(() => undefined);
    }
    return () => { active = false; };
  }, [activePetId, previewMode]);
  const schedule = reminders?.pet_id === activePetId ? reminders : undefined;
  const suggestion = activePet && !previewMode && !suggestionHidden
    ? nextCareStep(activePet, schedule, lowSupplyItems, recentUpdates) : undefined;
  const nextGrooming = schedule?.upcoming.find(item => item.kind === "grooming_due");
  const groomingDue = Boolean(nextGrooming && schedule && nextGrooming.remind_on <= schedule.today);
  const lastGrooming = schedule
    ? [schedule.last_service?.date, schedule.plan.last_grooming].filter(Boolean).sort().pop()
    : careSummary?.last_grooming_date;
  const daysSinceGrooming = lastGrooming
    ? Math.max(0, Math.round((Date.parse(schedule?.today ?? localDateString()) - Date.parse(lastGrooming)) / 86400000))
    : null;
  const todayHasChangeNotice = Boolean(
    todayLog
      && (todayLog.appetite_status === "changed"
        || todayLog.stool_status === "changed"
        || todayLog.mood_status === "different"),
  );
  const calendarAlerts = schedule?.upcoming.filter(row => row.remind_on <= schedule.today) ?? [];
  const alertCount = calendarAlerts.length + Number(lowSupplyItems.length > 0) + Number(todayHasChangeNotice);

  const dailyCount = (["appetite", "stool", "mood", "activity", "water", "medication", "extra"] as const).filter((k) =>
    Boolean(captured[k]),
  ).length;
  const totalCapturedCount = dailyCount + (spendingDraft ? 1 : 0) + (medicalDraft ? 1 : 0);

  const appendMessage = (msg: Omit<ChatMessage, "id">) => {
    const id = msgCounterRef.current++;
    setMessages((prev) => [...prev, { ...msg, id }]);
  };

  function reminderLink(petId: number): QuickReply {
    return {
      id: "care-history",
      label: "See care reminders",
      onSelect: () => navigate("/account/reports?reminders=1&pet_id=" + petId),
    };
  }

  function offerReminderActions(petId: number, kind: VetDate["kind"], entries: VetDate[]) {
    // The API indexes the saved plan, which can differ from the sorted list of upcoming dates.
    const matches = entries.flatMap((entry, index) => entry.kind === kind ? [{ entry, index }] : []);
    const open = (advance: boolean, initial: VetDate, index?: number) => {
      setQuickReplies([]);
      setSaveError("");
      setCalendarDraft({ petId, initial, index, advance });
    };
    const choose = (advance: boolean) => {
      if (matches.length === 1) {
        open(advance, matches[0].entry, matches[0].index);
        return;
      }
      appendMessage({ role: "assistant", text: tx("Which saved reminder is this for?") });
      setQuickReplies([
        ...matches.map(({ entry, index }, position) => ({
          id: "care-entry-" + index,
          label: (position + 1) + ". " + [entry.name || careKind[kind], entry.spec, entry.due].filter(Boolean).join(" · "),
          onSelect: () => open(advance, entry, index),
        })),
        reminderLink(petId),
      ]);
    };
    const replies: QuickReply[] = [];
    if (matches.length) {
      replies.push(
        { id: "care-record", label: recordCareLabel[kind], onSelect: () => choose(true) },
        { id: "care-edit", label: "Edit reminder", onSelect: () => choose(false) },
      );
    }
    if (kind !== "wellness" || !matches.length) {
      replies.push({ id: "care-add", label: "Set reminder", onSelect: () =>
        open(false, { kind, name: "", last: null, due: "" }) });
    }
    setQuickReplies([...replies, reminderLink(petId)]);
  }

  const saveCalendarDraft = async (entry: VetDate) => {
    if (!calendarDraft || !schedule || calendarSaving || calendarDraft.petId !== schedule.pet_id) return;
    const version = ++calendarVersion.current;
    const rows = [...schedule.plan.vet_dates];
    if (calendarDraft.index == null) rows.push(entry);
    else rows[calendarDraft.index] = entry;
    setCalendarSaving(true);
    setSaveError("");
    try {
      const updated = await saveReminders(schedule.pet_id, {
        ...schedule.plan, vet_dates: rows,
        advance_index: calendarDraft.advance ? calendarDraft.index : undefined,
      });
      if (version !== calendarVersion.current) return;
      setReminders(updated);
      setCalendarDraft(undefined);
      setQuickReplies([reminderLink(updated.pet_id)]);
      appendMessage({role:"assistant", text:(tx("Saved for") + " ") + activePet?.name + " · " + (entry.review_only ? tx("Ask your vet") : careKind[entry.kind]) + " · " + entry.due + tx(". You can change this in Care History.")});
    } catch (error) {
      if (version !== calendarVersion.current) return;
      setSaveError(error instanceof Error ? error.message : tx("Couldn't save the reminder."));
      setQuickReplies([reminderLink(schedule.pet_id)]);
    } finally {
      if (version === calendarVersion.current) setCalendarSaving(false);
    }
  };

  const dismissAiPrompt = () => {
    setChatConsentChecked(false);
    setPendingAiPrompt(null);
  };

  const turnOffAi = () => {
    aiRequestIdRef.current += 1;
    aiContext.current = [];
    setIsSendingAi(false);
    setChatConsentAccepted(false);
    dismissAiPrompt();
  };

  const resetConversation = () => {
    calendarVersion.current += 1;
    setCalendarDraft(undefined);
    setCalendarSaving(false);
    turnOffAi();
    setRecordConflict(null);
    spendKeyRef.current = "";
    setSavedExpense(null);
    medicalKeyRef.current = "";
    visitText.current = {};
    setVisitStep(null);
    setSavedVisit(null);
    cancelVoice();
    setStarted(false);
    setMode("free");
    setCheckinStep(0);
    setMessages([]);
    setQuickReplies([]);
    setInputText("");
    setAttachMenuOpen(false);
    setReceiptFile(null);
    changePendingReceipt(null);
    setMedicalFiles([]);
    setCaptured(EMPTY_CAPTURED);
    refreshDay();
    setDailyTarget(null);
    setDailyReview(null);
    setReviewDay(false);
    setDailySavedInSession(false);
    setSpendingDraft(null);
    setSpendingSaved(false);
    setMedicalDraft(null);
    setMedicalSaved(false);
    setSaveError("");
    setSavedBannerSummary(null);
    setTrayExpanded(false);
  };

  // Call real backend AI chat (only after per-session privacy consent)
  const callBackendAiChat = async (userText: string) => {
    if (!activePet || previewMode || !chatAvailable) return;
    setIsSendingAi(true);
    setSaveError("");
    const reqId = ++aiRequestIdRef.current;
    try {
      const historyPayload = [...aiContext.current, { role: "user" as const, content: userText }];
      const response = await sendCompanionChat({
        petId: activePet.id,
        messages: historyPayload,
        externalAiConsent: true,
      });
      if (aiRequestIdRef.current === reqId) {
        // Django accepts 12 messages of up to 1,500 characters each but can
        // return longer replies. Keep five complete turns and display the full reply.
        aiContext.current = [
          ...historyPayload,
          { role: "assistant" as const, content: Array.from(response.reply).slice(0, 1500).join("") },
        ].slice(-10);
        appendMessage({ role: "assistant", text: response.reply });
      }
    } catch (error) {
      if (aiRequestIdRef.current === reqId) {
        setSaveError(error instanceof Error ? error.message : tx("Pet Companion could not reply right now."));
      }
    } finally {
      if (aiRequestIdRef.current === reqId) {
        setIsSendingAi(false);
      }
    }
  };

  // Save daily check-in to real backend
  // Quick replies outlive the render in which they were created.
  const latestDraft = useRef({ captured, dailyTarget });
  const savingDaily = useRef(false);
  const petSessionActive = useRef(true);
  useEffect(() => {
    petSessionActive.current = true;
    return () => { petSessionActive.current = false; };
  }, []);
  useEffect(() => { latestDraft.current = { captured, dailyTarget }; }, [captured, dailyTarget]);

  const saveDailyToBackend = async (confirmedDate?: string, approved?: DailyReview) => {
    if (!activePet || savingDaily.current || !petSessionActive.current) return;
    setDailyReview(null);
    if (approved && approved.draft !== latestDraft.current.captured) return;
    const { captured: daily, dailyTarget: target } = latestDraft.current;
    const hasDaily = (["appetite", "stool", "mood", "activity", "water", "medication", "extra"] as const).some((k) =>
      Boolean(daily[k]),
    );
    if (!hasDaily) return;
    const now = refreshDay();
    if (!confirmedDate && target && !target.explicit && target.date !== now) {
      setReviewDay(true);
      return;
    }
    const date = confirmedDate ?? target?.date ?? now;
    if (confirmedDate) {
      setReviewDay(false);
      const nextTarget = { date, explicit: true };
      latestDraft.current = { captured: daily, dailyTarget: nextTarget };
      setDailyTarget(nextTarget);
    }

    savingDaily.current = true;
    setIsSaving(true);
    setSaveError("");
    try {
      if (!previewMode) {
        const petId = activePet.id;
        const read = async () => checkDailyRecord(await getPetDailyLog(petId, date), petId, date);
        const current = () => petSessionActive.current && canContinue() && latestDraft.current.captured === daily
          && (latestDraft.current.dailyTarget?.date ?? date) === date;
        const previous = await read();
        if (!current()) return;

        const data = dailyUpdate(daily, date, previous);
        const changes = previous ? dailyReplacements(previous, data) : [];
        if (approved && !previous) throw new Error("This record is no longer available. Please review your draft.");
        // Confirm only the exact snapshot that the owner just reviewed.
        if (previous && changes.length && (!approved || !dailyMatches(approved.record, previous))) {
          setDailyReview({ record: previous, changes, draft: daily });
          return;
        }

        // A lost response can leave the exact check-in already saved.
        let saved = previous;
        if (!previous || !dailyMatches(previous, data)) {
          try {
            saved = await savePetDailyLog(petId, { ...data, revision: previous?.updated_at ?? null });
          } catch (error) {
            if (!current()) return;
            const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
            if (status === 409) {
              const latest = await read();
              if (!current()) return;
              if (!latest) throw new Error("This check-in changed. Review your draft and try saving again.");
              const merged = dailyUpdate(daily, date, latest);
              if (!dailyMatches(latest, merged)) {
                setDailyReview({ record: latest, changes: dailyReplacements(latest, merged), draft: daily });
                return;
              }
              saved = latest;
            } else if (!status || status === 408 || (typeof status === "number" && status >= 500)) {
              throw new Error("We could not confirm the save. Your draft is here. Try again to check what was saved.");
            } else throw error;
          }
        }
        if (!current()) return;
        if (!saved || saved.pet_id !== petId || saved.log_date !== date) {
          throw new Error("Couldn’t confirm this pet and date. Check Care History before retrying.");
        }
        if (date === careToday()) {
          dailyReadVersion.current += 1;
          setTodayLog(saved);
          setTodayCheckIn("saved");
        }
      }

      if (latestDraft.current.captured !== daily) return;
      const parts: string[] = [date];
      if (daily.appetite) parts.push(`Appetite: ${daily.appetite.status}`);
      if (daily.stool) parts.push(`Stool: ${daily.stool.status}`);
      if (daily.mood) parts.push(`Mood: ${daily.mood.status}`);
      if (daily.activity) parts.push(`Activity: ${daily.activity.status}`);
      if (daily.water) parts.push(`Water: ${daily.water}`);
      if (daily.medication) parts.push(`Medication: ${daily.medication}`);
      if (daily.extra) parts.push(`Note: ${daily.extra}`);

      setSavedExpense(null);
      setSavedVisit(null);
      setDailySavedInSession(true);
      setTrayExpanded(false);
      setQuickReplies([]);
      setSavedBannerSummary(
        previewMode
          ? `Preview only (not sent to server) · ${parts.join(" · ")}`
          : parts.join(" · ") || `Saved check-in for ${activePet.name}.`,
      );
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : tx("Could not save this check-in."));
    } finally {
      savingDaily.current = false;
      setIsSaving(false);
    }
  };

  // Save spending record + optional receipt photo to real backend
  const saveSpendingToBackend = async () => {
    const spend = spendingDraft;
    if (!spend || spendingSaved || savingSpend.current || isSaving || receiptConsentOpen) return;
    const validSession = () => petSessionActive.current && canContinue();
    if (!previewMode && (!draftOwner || !validSession())) return;
    const amount = Number(spend.amount);
    if (!isCareDate(spend.spendDate, localDateString())) {
      setSaveError(tx("Choose a purchase date up to today."));
      setTrayExpanded(true);
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999.99 || !/^(?:[0-9]+(?:[.][0-9]{0,2})?|[.][0-9]{1,2})$/.test(spend.amount.trim())) {
      setSaveError(tx("Enter a positive CAD total with up to two decimal places."));
      setTrayExpanded(true);
      return;
    }
    savingSpend.current = true;
    setIsSaving(true);
    setSaveError("");
    try {
      if (!previewMode) {
        const saved = await createPetSpend({
          expected_owner_id: draftOwner,
          spend_date: spend.spendDate || localDateString(),
          category: spend.category,
          amount,
          idempotency_key: spendKeyRef.current || (spendKeyRef.current = makeIdempotencyKey("spend")),
          pet_id: spend.petId,
          merchant: spend.merchant.trim(),
          description: spend.description.trim(),
        });
        if (!validSession()) return;
        let missingReceipt = false;
        const keptReceipt = Boolean(receiptFile && saved.receipt_url);
        if (receiptFile && !keptReceipt) {
          try {
            await uploadPetSpendReceipt(saved.id, receiptFile, saved.revision);
          } catch {
            missingReceipt = true;
          }
        }
        if (!validSession()) return;
        setSavedExpense({
          date: saved.spend_date, missingReceipt, keptReceipt,
          link: '/account/expenses?month=' + saved.spend_date.slice(0, 7) + '&expense=' + saved.id,
        });
      }
      spendKeyRef.current = "";
      setReceiptFile(null);
      setSavedVisit(null);
      setSpendingSaved(true);
      setTrayExpanded(false);
      setQuickReplies([]);
      setSavedBannerSummary(
        'Expense saved · ' + (spend.description || spend.merchant || "Pet purchase") + ' ($' + amount.toFixed(2) + ' CAD)',
      );
    } catch (error) {
      if (!petSessionActive.current) return;
      if (guardDraftError(error)) {
        setSaveError(tx("Your sign-in was refreshed. Check the details and save again."));
        return;
      }
      setRecordConflict(error instanceof SubmissionConflict ? error : null);
      setSaveError(error instanceof Error ? error.message : tx("Could not save this spending record."));
    } finally {
      savingSpend.current = false;
      setIsSaving(false);
    }
  };

  // Save medical visit summary + optional clinic documents to backend (with graceful fallback)
  function askVisit(step: VisitStep, draft:MedicalDraft, files=medicalFiles) {
    // The paperclip can start a visit midway through a daily check-in.
    // Keep the recorded daily answers, but route new replies to the visit.
    cancelVoice();
    setMode("free");
    setCheckinStep(0);
    if (!visitStep) visitText.current = {};
    if (step !== visitStep) setInputText(visitText.current[step] ?? "");
    dismissAiPrompt();
    setVisitStep(step);
    setMedicalDraft(draft);
    setMedicalSaved(false);
    setSaveError("");
    setSavedBannerSummary(null);
    setStarted(true);
    setTrayExpanded(false);
    setQuickReplies([]);
    appendMessage({ role:"assistant", text:visitPrompt(step, activePet?.name ?? "your pet")
      + (step === "review" ? "\n\n" + visitSummary(draft,files) : "") });
  }

  function navigateVisit(step: VisitStep) {
    if (!visitStep || !medicalDraft) return;
    // Keep unsent edits on their own question when moving back or reviewing.
    visitText.current[visitStep] = inputText;
    askVisit(step, medicalDraft);
  }

  function answerVisit(text:string, skip=false){
    if(!visitStep || !medicalDraft || isSaving)return;
    const answer=text.trim();
    if(!skip && !answer)return;
    const current=visitStep;
    const plain=answer.toLowerCase().replace(/[.!。！]+$/,"").trim();
    if(current!=="visitDate" && current!=="reason" && ["skip","skip this","not sure","跳过","不清楚"].includes(plain))skip=true;
    if(current==="documents" && ["no","none","no documents","continue","没有","没有了","继续"].includes(plain))skip=true;
    if(current==="extra" && ["no","none","nothing else","没有","没有了","不用"].includes(plain))skip=true;
    if(current==="review"){
      setSaveError(tx("Tap Save visit or go back to change an answer."));
      return;
    }
    if(current==="documents" && !skip){
      appendMessage({role:"user",text:answer});
      delete visitText.current[current];
      askVisit("review",{...medicalDraft,extra:answer});
      return;
    }
    const next={...medicalDraft};
    if(current==="visitDate"){
      const value=visitDate(answer);
      if(!value){setSaveError(tx("Please choose today, yesterday or a past date in YYYY-MM-DD format."));return;}
      next.visitDate=value;
    }else if(current!=="documents"){
      if(answer.length>(current==="clinic"?180:5000)){
        setSaveError(current==="clinic"?tx("Please shorten the clinic name."):tx("Please shorten this answer to 5,000 characters."));return;
      }
      next[current]=skip?"":answer;
    }
    appendMessage({role:"user",text:skip?(current==="documents"?"Continue":"Skip"):answer});
    delete visitText.current[current];
    askVisit(visitSteps[visitSteps.indexOf(current)+1],next);
  }

  const saveMedicalToBackend = async () => {
    if (!activePet || !medicalDraft || isSaving || savingMedical.current) return;
    if (!medicalDraft.reason.trim()) {
      askVisit("reason",medicalDraft);
      return;
    }
    const observations=[medicalDraft.symptoms.trim(),medicalDraft.extra?.trim() && "Additional notes · "+medicalDraft.extra.trim()].filter(Boolean).join("\n");
    if(observations.length>5000){setSaveError(tx("Shorten your observations or additional notes to 5,000 characters combined."));return;}
    savingMedical.current=true;
    setIsSaving(true);
    setSaveError("");
    try {
      if (!previewMode) {
        const visit = await createMedicalVisit(activePet.id, {
          visit_date: medicalDraft.visitDate || careToday(),
          reason: medicalDraft.reason.trim(),
          clinic_name: medicalDraft.clinic.trim(),
          observed_signs: observations,
          clinic_findings: medicalDraft.findings.trim(),
          treatment: medicalDraft.treatment.trim(),
          follow_up: medicalDraft.followUp.trim(),
          cost_amount: null,
          idempotency_key: medicalKeyRef.current || (medicalKeyRef.current = makeIdempotencyKey("medical")),
        });
        const missed: string[] = [];
        // Only the server can compare the bytes with a previously saved scan.
        for (const [index, file] of medicalFiles.entries()) {
          if (!petSessionActive.current || !canContinue()) {
            missed.push(medicalLabels[index]);
            continue;
          }
          try { await uploadMedicalVisitDocument(visit.id, file); }
          catch { missed.push(medicalLabels[index]); }
        }
        setSavedVisit({date:visit.visit_date, link:"/account/reports?pet_id="+activePet.id+"#medical-visit-"+activePet.id+"-"+visit.id,missed});
      }
      medicalKeyRef.current="";
      setMedicalFiles([]);
      visitText.current = {};
      setVisitStep(null);
      setSavedExpense(null);
      setMedicalSaved(true);
      setDrawerOpen(false);
      setQuickReplies([]);
      setTrayExpanded(false);
      setSavedBannerSummary(previewMode?"Preview only · visit not saved.":"Visit saved to Care History · "+medicalDraft.reason);
    } catch (error) {
      setRecordConflict(error instanceof SubmissionConflict ? error : null);
      setSaveError(error instanceof Error ? error.message : tx("Couldn’t save this visit. Your draft is still here."));
    } finally {
      savingMedical.current=false;
      setIsSaving(false);
    }
  };

  function changePendingReceipt(file: File | null) {
    // Replacement, cancellation and New chat must all invalidate a delayed response.
    receiptVersion.current += 1;
    activeScan.current?.controller.abort();
    activeScan.current = null;
    setPreparingReceipt(false);
    setPendingReceipt(file);
    setReadingMode(null);
    setSaveError("");
  }

  function acceptReceipt(file: File, draft: SpendingDraft) {
    changePendingReceipt(null);
    setReceiptFile(file);
    setSpendingDraft(draft);
    setSpendingSaved(false);
    setTrayExpanded(true);
    setSavedBannerSummary(null);
    setSavedExpense(null);
    appendMessage({ role: "user", text: "Receipt attached", files: [file.name] });
  }

  const scanReceipt = async (mode: "device" | "cloud") => {
    if (!pendingReceipt || !activePet || isReadingReceipt || activeScan.current || !canContinue()) return;
    if (mode === "cloud" && receiptOffline) return;
    if (previewMode && mode === "cloud") {
      setSaveError(tx("Preview mode does not send receipt photos to AI. Continue manually instead."));
      return;
    }
    const version = ++receiptVersion.current;
    setReadingMode(mode);
    setSaveError("");
    const controller = new AbortController();
    const file = pendingReceipt;
    const isCurrent = () => version === receiptVersion.current && canContinue();
    let device = mode === "device";
    let timer: number | undefined;
    activeScan.current = { mode, controller };
    const readPhoto = async () => {
      if (mode === "cloud") {
        try {
          return await extractPetSpendReceipt(file, true, controller.signal);
        } catch (error) {
          const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
          // A fallback only reads the same pixels locally. Never replay uploads,
          // retry a cancelled scan, or continue past an auth or validation error.
          if (typeof status !== "number" || ![408, 429, 502, 503, 504].includes(status)
              || !isCurrent() || controller.signal.aborted || navigator.onLine === false) throw error;
          device = true;
          activeScan.current = { mode: "device", controller };
          setReadingMode("fallback");
        }
      }
      timer = window.setTimeout(() => controller.abort(), 35000);
      const reader = await import("@/lib/readOnDevice");
      controller.signal.throwIfAborted();
      return reader.readOnDevice(file, controller.signal);
    };
    const bothFailed = () => uiText("Neither reader could confirm the receipt. Your photo is still selected. Enter the details manually or try again.");
    try {
      const extracted = await readPhoto();
      if (!isCurrent()) return;
      controller.signal.throwIfAborted();
      const fallback = device && mode === "cloud";
      if (device && !extracted.amount && !isCareDate(extracted.spend_date, localDateString())) {
        setSaveError(fallback ? bothFailed() : tx("I couldn’t find a clear CAD total or date. Try a closer photo or enter the details manually."));
        return;
      }
      const currency = extracted.currency?.trim().toUpperCase() || null;
      const sourceAmount = extracted.amount?.trim() || null;
      const draft: SpendingDraft = {
        merchant: extracted.merchant || "",
        description: extracted.description || "",
        amount: currency === "CAD" ? sourceAmount ?? "" : "",
        spendDate: isCareDate(extracted.spend_date, localDateString()) ? extracted.spend_date : "",
        category: extracted.category || "other",
        petId: spendingDraft && !spendingSaved ? spendingDraft.petId : pets.length > 1 ? null : activePet.id,
        receiptCurrency: currency,
        receiptSourceAmount: sourceAmount,
      };
      if (device && spendingDraft && !spendingSaved) {
        draft.merchant = spendingDraft.merchant;
        draft.description = spendingDraft.description;
        draft.category = spendingDraft.category;
      }
      acceptReceipt(file, draft);
      const missing = !draft.amount && !draft.spendDate ? uiText("total paid in CAD and purchase date")
        : !draft.amount ? uiText("total paid in CAD") : uiText("purchase date");
      const review = !draft.amount || !draft.spendDate
        ? uiText("I need your help with the {0}. Check the receipt and fill in what’s missing before saving.", missing)
        : device
          ? uiText("I found the date and CAD total on this device. Check both and add what you bought before saving.")
          : uiText("I’ve read the receipt. Check the items, purchase date and CAD total before saving.");
      appendMessage({
        role: "assistant",
        text: fallback ? uiText("AI was unavailable. I used this device instead. {0}", review) : review,
        capturedTags: [draft.amount ? `Expense: $${draft.amount} CAD` : "Receipt extracted"],
      });
    } catch (error) {
      if (version !== receiptVersion.current || !canContinue()) return;
      if (device) {
        setSaveError(mode === "cloud" ? bothFailed() : tx("This device couldn’t finish reading the receipt. Try a smaller screenshot or continue manually."));
        return;
      }
      const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
      if (status === 401) {
        setSaveError(tx("Your session changed. Choose AI reading again to resend this receipt, or enter the details manually."));
        return;
      }
      setSaveError(status === 0 || status === 408 || status === 429 || status === 502 || status === 503 || status === 504
        ? tx("AI couldn’t finish reading this photo. Nothing was saved. Try again, read on this device, or enter the details manually.")
        : error instanceof Error ? error.message : tx("Could not read this receipt. You can enter the details manually."));
    } finally {
      window.clearTimeout(timer);
      if (version === receiptVersion.current) {
        activeScan.current = null;
        setReadingMode(null);
      }
    }
  };

  // Guided one-question-at-a-time daily check-in
  const startGuidedCheckin = (petOverride?: PetOut) => {
    cancelVoice();
    const target = petOverride ?? activePet;
    if (!target) return;
    pinDailyDate();
    setStarted(true);
    dismissAiPrompt();
    setMode("checkin");
    setCheckinStep(1);
    setSavedBannerSummary(null);
    setSaveError("");
    appendMessage({
      role: "assistant",
      text: tx("Let’s do a quick check-in for {0}. I’ll ask one thing at a time.\n\nFirst, how was {1}’s appetite{2}?", target.name, target.name, earlier ? tx(" on {0}", careDateLabel(recordDate)) : tx(" today")),
    });
    setQuickReplies([
      {
        id: "qr-app-normal",
        label: "Eating normally",
        onSelect: () => handleCheckinReply("Eating normally", 1, EMPTY_CAPTURED, target),
      },
      {
        id: "qr-app-changed",
        label: "Ate less / changed",
        onSelect: () => handleCheckinReply("Ate less / changed", 1, EMPTY_CAPTURED, target),
      },
      { id: "qr-app-skip", label: "Skip", onSelect: () => handleCheckinReply("Skip", 1, EMPTY_CAPTURED, target) },
    ]);
  };

  const handleCheckinReply = (
    answer: string,
    stepOverride?: number,
    currentCaptured?: CapturedDaily,
    petOverride?: PetOut,
  ) => {
    const target = petOverride ?? activePet;
    if (!target) return;
    const step = stepOverride ?? checkinStep;
    const base = currentCaptured ?? captured;
    const normalized = answer.trim().toLowerCase();
    const lower = /^(?:跳过|passer)$/.test(normalized) ? "skip" : normalized;

    appendMessage({ role: "user", text: answer });

    if (step === 1) {
      const changed =
        !/\b(?:no change|unchanged|not changed)\b/.test(lower)
        && /less|change|skip|not|refused|more than|moins|refus|pas mangé|食欲变|变化|吃得少|不吃|没吃|食欲差/.test(lower);
      const nextAppetite: CapturedField | null = lower === "skip" ? null : changed ? { status: "Changed", note: answer } : { status: "Normal" };
      const nextCaptured: CapturedDaily = { ...base, appetite: nextAppetite };
      setCaptured(nextCaptured);
      setDailySavedInSession(false);

      if (changed && /^(ate less \/ changed|changed)$/i.test(answer)) {
        setCheckinStep(11);
        appendMessage({
          role: "assistant",
          text: tx("What changed with {0}’s eating? A few words is enough.", target.name),
          capturedTags: ["Appetite: Changed"],
        });
        setQuickReplies([
          { id: "qr-app-d1", label: "Skipped a meal", onSelect: () => handleCheckinReply("Skipped a meal", 11, nextCaptured, target) },
          { id: "qr-app-d2", label: "Ate less than usual", onSelect: () => handleCheckinReply("Ate less than usual", 11, nextCaptured, target) },
        ]);
        return;
      }

      setCheckinStep(2);
      appendMessage({
        role: "assistant",
        text: tx("Got it. How was {0}’s stool{1}?", target.name, earlier ? tx(" that day") : tx(" today")),
        capturedTags: nextAppetite ? [`Appetite: ${nextAppetite.status}`] : undefined,
      });
      setQuickReplies([
        { id: "qr-stool-normal", label: "Normal", onSelect: () => handleCheckinReply("Normal", 2, nextCaptured, target) },
        { id: "qr-stool-soft", label: "Softer / changed", onSelect: () => handleCheckinReply("Softer / changed", 2, nextCaptured, target) },
        { id: "qr-stool-skip", label: "Skip", onSelect: () => handleCheckinReply("Skip", 2, nextCaptured, target) },
      ]);
      return;
    }

    if (step === 11) {
      const nextCaptured: CapturedDaily = { ...base, appetite: lower === "skip" ? null : { status: "Changed", note: answer } };
      setCaptured(nextCaptured);
      setCheckinStep(2);
      appendMessage({
        role: "assistant",
        text: tx("Noted. How was {0}’s stool{1}?", target.name, earlier ? tx(" that day") : tx(" today")),
      });
      setQuickReplies([
        { id: "qr-stool-normal", label: "Normal", onSelect: () => handleCheckinReply("Normal", 2, nextCaptured, target) },
        { id: "qr-stool-soft", label: "Softer / changed", onSelect: () => handleCheckinReply("Softer / changed", 2, nextCaptured, target) },
        { id: "qr-stool-skip", label: "Skip", onSelect: () => handleCheckinReply("Skip", 2, nextCaptured, target) },
      ]);
      return;
    }

    if (step === 2 || step === 21) {
      if (step === 2 && /^(softer \/ changed|changed|different)$/i.test(answer)) {
        setCheckinStep(21);
        appendMessage({ role: "assistant", text: tx("What was different about {0}’s stool? You can describe it in your own words.", target.name) });
        setQuickReplies(["Softer than usual", "Harder than usual", "Skip"].map(label => ({
          id: "stool-" + label, label, onSelect: () => handleCheckinReply(label, 21, base, target),
        })));
        return;
      }
      const changed = step === 21 || /soft|change|loose|hard|different|diarr|blood|molles?|dures?|inhabituel|异样|异常|软便|腹泻|偏软|偏硬/i.test(answer);
      const stool = lower === "skip" ? null : changed ? { status: "Changed", note: answer } : { status: "Normal" };
      const next = { ...base, stool };
      setCaptured(next);
      setCheckinStep(3);
      appendMessage({ role: "assistant", text: tx("How was {0}’s mood?", target.name),
        capturedTags: stool ? [`Stool: ${stool.status}`] : undefined });
      setQuickReplies(["Happy as usual", earlier ? "Different" : "Different today", "Skip"].map(label => ({
        id: "mood-" + label, label, onSelect: () => handleCheckinReply(label, 3, next, target),
      })));
      return;
    }

    if (step === 3 || step === 31) {
      if (step === 3 && /^(different( today)?|changed)$/i.test(answer)) {
        setCheckinStep(31);
        appendMessage({ role: "assistant", text: tx("What did you notice about {0}’s mood?", target.name) });
        setQuickReplies(["Quieter than usual", "More restless", "Skip"].map(label => ({
          id: "mood-detail-" + label, label, onSelect: () => handleCheckinReply(label, 31, base, target),
        })));
        return;
      }
      const different = step === 31 || /quiet|less|tired|anxious|restless|different|low|sad|fatigu|triste|anxie|inhabituel|没精神|焦虑|低落/i.test(answer);
      const mood = lower === "skip" ? null : different ? { status: "Different", note: answer } : { status: "Good" };
      const next = { ...base, mood };
      setCaptured(next);
      setCheckinStep(4);
      appendMessage({ role: "assistant", text: tx("About how much time did {0} spend walking or playing? You can say “30 minutes” or “30 min, 2 km”, or skip this.", target.name),
        capturedTags: mood ? [`Mood: ${mood.status}`] : undefined });
      setQuickReplies(["0 min", "15 min", "30 min", "60 min", "Skip"].map(label => ({
        id: "movement-" + label, label, onSelect: () => handleCheckinReply(label, 4, next, target),
      })));
      return;
    }

    if (step === 4) {
      const { minutes, km } = movementTotals(answer, true);
      const measure = [minutes != null ? minutes + " min" : "", km != null ? km + " km" : ""].filter(Boolean).join(", ");
      const activity = lower === "skip" ? base.activity : { status: measure ? "Movement" : "Activity note", note: measure || answer };
      const nextCaptured: CapturedDaily = { ...base, activity };
      setCaptured(nextCaptured);
      setDailySavedInSession(false);
      setMode("free");
      setCheckinStep(0);
      setTrayExpanded(true);

      if (!Object.values(nextCaptured).some(Boolean)) {
        appendMessage({ role: "assistant", text: tx("Nothing saved yet. You can add a note or start again when you’re ready.") });
        setQuickReplies([{ id: "start-again", label: "Start again", onSelect: () => startGuidedCheckin() }]);
        return;
      }
      appendMessage({
        role: "assistant",
        text: tx("{0}Review {1}’s check-in below, then save when you’re ready.", !measure && lower !== "skip" ? tx("I kept that as a note without estimating minutes.") + " " : "", target.name),
        capturedTags: activity ? [`Activity: ${activity.note || activity.status}`] : undefined,
      });
      setQuickReplies([
        { id: "qr-save-checkin", label: `Save to ${target.name}’s record`, onSelect: () => void saveDailyToBackend() },
        {
          id: "qr-add-more",
          label: "Add water / meds / note",
          onSelect: () => {
            setQuickReplies([]);
            inputRef.current?.focus();
          },
        },
      ]);
    }
  };

  // Handle free-form input: auto-extract structured data + route to real AI chat (or local guidance)
  const handleFreeInput = (rawText: string) => {
    cancelVoice();
    if (!activePet) return;
    const text = rawText.trim();
    if (!text) return;

    setStarted(true);
    setSavedBannerSummary(null);
    setSaveError("");

    if (mode === "checkin" && checkinStep > 0) {
      handleCheckinReply(text);
      return;
    }

    if(visitStep){answerVisit(text);return;}
    dismissAiPrompt();
    const lower = text.toLowerCase();
    const calendarIntent = /remind|when|schedule|due|how often|next|提醒|多久|下次|什么时候|多长时间|几次/.test(lower)
      || (/^(?:record|log|add)\b|^记录|^添加/.test(lower)
        && !/(?:vet|clinic|medical) visit|诊断|医院|就诊/.test(lower));
    const requestedCare: VetDate["kind"] | undefined =
      /deworm|flea|tick\b|ticks\b|heartworm|parasite|bravecto|simparica|revolution plus|驱虫|跳蚤|蜱虫/.test(lower) ? "parasite"
      : /check[ -]?up|wellness exam|physical exam|体检/.test(lower) ? "wellness"
      : /vaccin|疫苗/.test(lower) ? "vaccine" : undefined;
    if (!previewMode && calendarIntent && requestedCare &&
        !/[$]|\b(?:paid|spent|bought|cad|usd|dollars?)\b|花了|买了|加元/.test(lower)) {
      appendMessage({ role: "user", text });
      const petId = activePet.id;
      const entries = schedule?.plan.vet_dates ?? [];
      const matching = entries.filter(row => row.kind === requestedCare);
      const guidance = requestedCare === "wellness" && schedule?.guide.wellness_options
        ? "Healthy adults usually visit yearly, and senior pets often go every six months. Your clinic can confirm which fits " + activePet.name + "."
        : requestedCare === "parasite"
          ? "The timing depends on your exact product, your pet and the parasites you’re preventing. Have the package handy, or set a reminder to check with your vet."
          : "Use the next date your clinic gave you, or set a reminder to ask them.";
      const dateLine = matching.length && schedule
        ? schedule.upcoming.filter(item => item.kind === requestedCare)
          .map(item => item.label + " · " + item.due + ". " + item.note).join("\n")
        : schedule ? guidance : "Open Care History to check the latest saved dates.";
      const hint = matching.some(entry => entry.last)
        ? "\nTo keep the previous date in Care History, record a new event. Use Edit reminder for corrections."
        : "";
      appendMessage({ role: "assistant", text: dateLine + hint });
      if (schedule) offerReminderActions(petId, requestedCare, entries);
      else setQuickReplies([reminderLink(petId)]);
      return;
    }
    const isVisit = /\b(vet|clinic|vaccine|doctor)\b|医院/.test(lower);
    appendMessage({ role: "user", text });

    // A date, weight or item count is not a price. Ask rather than guessing.
    const currentPurchase = spendingSaved ? null : spendingDraft;
    const priced = text.match(/(?:[$]|\bCAD\s*)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:[.](\d{1,2}))?(?!\d|[.,]\d)/i)
      ?? text.match(/(?:^|\s)(\d+)(?:[.](\d{1,2}))?\s*(?:CAD\b|dollars?\b|加元|刀)/i)
      ?? text.match(/(?:\b(?:spent|paid)\s+|花了?\s*)(\d+)(?:[.](\d{1,2}))?(?!\d|[.,]\d)/i);
    const onlyAmount = (requestedScenario === "spending" || currentPurchase)
      ? text.match(/^(?:(?:CAD|[$])\s*)?(\d+)(?:[.](\d{1,2}))?\s*(?:CAD|dollars?|刀|加元)?$/i) : null;
    const price = priced ?? onlyAmount;
    if (/\b(bought|spent|paid|acheté|dépensé|payé)\b|[$]|买了|花了/.test(lower) || price ||
        (requestedScenario === "spending" && !spendingSaved)) {
      if (savingSpend.current || isReadingReceipt || receiptConsentOpen) return;
      const manualCurrency = /\b(USD|EUR|GBP|CNY)\b|US[$]|[€£¥]|美元|美金/i.test(text);
      const amount = price && !manualCurrency
        ? Number(price[1].replace(/,/g, "") + "." + (price[2] || "00")).toFixed(2) : "";
      const category: PetSpendingCategory = /groom|toilettage|洗护|美容/.test(lower) ? "grooming"
        : /vet|clinic|vétérinaire|医院|看病/.test(lower) ? "medical"
        : /toy|shampoo|leash|jouet|laisse|玩具|用品/.test(lower) ? "supplies"
        : /daycare|training|训练|日托/.test(lower) ? "daycare_training"
        : /food|treat|kibble|狗粮|猫粮|零食/.test(lower) ? "food" : "other";
      const today = localDateString();
      const explicit = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? null;
      const purchaseDate = isCareDate(explicit) && explicit <= today ? explicit :
        /yesterday|昨天/.test(lower) ? shiftDay(today, -1) : today;
      const draft: SpendingDraft = onlyAmount && currentPurchase
        ? { ...currentPurchase, amount }
        : {
            merchant: "", description: onlyAmount ? "" : text, amount, spendDate: purchaseDate, category,
            petId: pets.length > 1 ? null : activePet.id,
          };
      setSpendingDraft(draft);
      setSpendingSaved(false);
      setTrayExpanded(true);
      appendMessage({
        role: "assistant",
        text: amount
          ? tx("I have $") + amount + " CAD" + (draft.spendDate ? (" " + tx("for") + " ") + careDateLabel(draft.spendDate) : "") + tx(". Check the details below, then tap Save expense.")
          : manualCurrency ? tx("What was the final amount in Canadian dollars? I’ll keep the original note.")
          : tx("What did you pay in Canadian dollars? You can just say the amount."),
        capturedTags: [amount ? "Expense · $" + amount + " CAD" : "Spending draft"],
      });
      setQuickReplies([
        { id: "qr-open-spend-drawer", label: "Edit details", onSelect: () => setDrawerOpen(true) },
      ]);
      return;
    }

    if (isVisit) {
      askVisit("visitDate",{...newVisit(),reason:text});
      return;
    }

    // 3. Grooming detection
    if (
      lower.includes("groom")
      || lower.includes("bath")
      || lower.includes("brush")
      || lower.includes("shed")
      || lower.includes("洗护")
    ) {
      const lastInfo =
        daysSinceGrooming !== null
          ? `It has been ${daysSinceGrooming} days since ${activePet.name}’s last recorded grooming.`
          : `You can book At-Your-Door Grooming or check in at a partner salon right from here.`;
      appendMessage({
        role: "assistant",
        text: nextGrooming ? lastInfo + (" " + tx("Your grooming reminder is for") + " ") + nextGrooming.due + ". " + nextGrooming.note : lastInfo + (" " + tx("Would you like to book grooming or set a reminder?")),
        bookingCta: true,
      });
      setQuickReplies([
        { id: "qr-groom-reminders", label: "Care reminders", onSelect: () => navigate("/account/reports?reminders=1&pet_id=" + activePet.id) },
        { id: "qr-groom-checkin", label: "Start today’s check-in", onSelect: () => startGuidedCheckin() },
        { id: "qr-groom-history", label: "See grooming history", onSelect: () => navigate(groomingHistoryLink) },
      ]);
      return;
    }

    // 4. General Q&A -> Extract daily care details automatically!
    const nextCaptured: CapturedDaily = { ...captured };
    const tags: string[] = [];

    // A mention of water, food or a normal stool is not evidence of a change.
    if (/\b(?:breakfast|lunch|dinner|meal|ate|eat|eating|appetite)\b|食欲|吃饭/.test(lower)
      && /\b(?:skipped|less|more|poor|lost|refused|changed|not eating|didn't eat|didn’t eat)\b|不吃|没吃|食欲差/.test(lower)) {
      nextCaptured.appetite = { status: "Changed", note: text };
      tags.push("Appetite: Changed");
    }
    if (/\b(?:diarrhea|diarrhoea)\b|腹泻|软便/.test(lower)
      || (/\b(?:stool|poop)\b/.test(lower) && /\b(?:soft|hard|loose|changed|different)\b/.test(lower))) {
      nextCaptured.stool = { status: "Changed", note: text };
      tags.push("Stool: Changed");
    }
    if (/\b(?:tired|quieter|lethargic|anxious|restless)\b|没精神|焦虑/.test(lower)) {
      nextCaptured.mood = { status: "Different", note: text };
      tags.push("Mood: Different");
    }
    if (lower.includes("walk") || lower.includes("park") || lower.includes("play") || /散步|运动|走了/.test(text)) {
      nextCaptured.activity = { status: "Walked / played", note: text };
      tags.push("Activity: Walked / played");
    }
    if (lower.includes("water") || lower.includes("drink") || lower.includes("thirst")) {
      nextCaptured.water = text;
      tags.push("Water note");
    }
    if (/\b(?:pills?|dose|heartworm|meds?|medicine|medication)\b/.test(lower)) {
      nextCaptured.medication = text;
      tags.push("Medication note");
    }
    if (tags.length === 0) {
      nextCaptured.extra = text;
      tags.push("Daily note captured");
    }

    pinDailyDate();
    setCaptured(nextCaptured);
    setDailySavedInSession(false);

    // If backend AI chat is available: ask consent once (or call immediately if already consented)
    if (chatAvailable && !previewMode) {
      if (chatConsentAccepted) {
        void callBackendAiChat(text);
        setQuickReplies([
          { id: "qr-save-extracted", label: `Save captured note`, onSelect: () => void saveDailyToBackend() },
        ]);
      } else {
        setPendingAiPrompt(text);
        appendMessage({
          role: "assistant",
          text: tx("I’ve captured this detail for {0} in your record tray below. Confirm AI consent below if you’d also like an AI reply, or tap Save anytime.", activePet.name),
          capturedTags: tags,
        });
      }
      return;
    }

    // Fallback when AI chat is disabled on backend: structured supportive response + one follow-up
    appendMessage({
      role: "assistant",
      text: tx("Got it — I’ve captured this update for {0} in the record below. Would you like to save it now, or run through the quick check-in questions?", activePet.name),
      capturedTags: tags,
    });
    setQuickReplies([
      { id: "qr-save-now-local", label: tx("Save to {0}’s record", activePet.name), onSelect: () => void saveDailyToBackend() },
      { id: "qr-more-checkin", label: "Finish today’s check-in", onSelect: () => startGuidedCheckin() },
    ]);
  };

  // Honor explicit ?scenario= deep links cleanly
  useEffect(() => {
    if (!activePet || !requestedScenario) return;
    const key = `${activePet.id}:${requestedScenario}`;
    if (appliedScenarioKeyRef.current === key) return;
    appliedScenarioKeyRef.current = key;

    if (requestedScenario === "daily") {
      startGuidedCheckin(activePet);
    } else if (requestedScenario === "spending") {
      setStarted(true);
      setSpendingDraft({
        merchant: "",
        description: "",
        amount: "",
        spendDate: localDateString(),
        category: "other",
        petId: pets.length > 1 ? null : activePet.id,
      });
      setSpendingSaved(false);
      setTrayExpanded(true);
      appendMessage({
        role: "assistant",
        text: uiText("Ready to log an expense for {0}. Tell me what you bought and the CAD total, or tap + to attach a receipt photo.", activePet.name),
      });
    } else if (requestedScenario === "medical") {
      askVisit("visitDate",newVisit());
    } else if (requestedScenario === "grooming") {
      setStarted(true);
      appendMessage({
        role: "assistant",
        text: uiText("What would you like to do for {0}’s grooming?", activePet.name),
        bookingCta: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePet?.id, requestedScenario]);

  const submitComposer = () => {
    const val = inputText.trim();
    if (!val || isSendingAi || receiptConsentOpen || calendarDraft) return;
    // Keep rejected visit answers editable until the prompt advances.
    if (!visitStep) setInputText("");
    handleFreeInput(val);
  };

  const handleReceiptSelected = async (files: FileList | null) => {
    cancelVoice();
    const file = files?.[0];
    if (receiptInputRef.current) receiptInputRef.current.value = "";
    if (receiptLibraryRef.current) receiptLibraryRef.current.value = "";
    if (!file || !activePet || savingSpend.current) return;
    if(visitStep){
      setSaveError(tx("Use Add clinic documents for this visit. You can record the expense separately in Pet Spending."));
      setAttachMenuOpen(false);
      return;
    }
    setStarted(true);
    dismissAiPrompt();
    setAttachMenuOpen(false);
    changePendingReceipt(null);
    const version = receiptVersion.current;
    try {
      const candidate = prepareReceiptPhoto(file);
      if (candidate instanceof File) {
        changePendingReceipt(candidate);
        return;
      }
      setPreparingReceipt(true);
      const jpeg = await candidate;
      if (version === receiptVersion.current) changePendingReceipt(jpeg);
    } catch (error) {
      if (version !== receiptVersion.current) return;
      setPreparingReceipt(false);
      setSaveError(error instanceof Error ? error.message : tx("Choose a JPG or a screenshot instead."));
    }
  };

  const handleMedicalDocsSelected = (files:FileList|null) => {
    cancelVoice();
    if(!files?.length || !activePet || savingMedical.current)return;
    const selected=Array.from(files);
    if(medicalInputRef.current)medicalInputRef.current.value="";
    setAttachMenuOpen(false);
    if(selected.some(file=>file.size>15*1024*1024 || !["application/pdf","image/jpeg","image/png","image/webp"].includes(file.type))){
      setSaveError(tx("Choose PDF, JPG, PNG or WebP files up to 15 MB each."));
      return;
    }
    const all=[...medicalFiles,...selected];
    setMedicalFiles(all);
    setSaveError("");
    appendMessage({role:"user",text:"Added "+selected.length+" clinic document(s) to this draft."});
    if(!visitStep || !medicalDraft)askVisit("visitDate",newVisit(),all);
    else if(visitStep==="review")askVisit("review",medicalDraft,all);
  };

  const removeCapturedField = (field: keyof CapturedDaily | "spending" | "medical") => {
    if (field === "spending") {
      if (savingSpend.current) return;
      spendKeyRef.current = "";
      changePendingReceipt(null);
      setSpendingDraft(null);
      setSpendingSaved(false);
      setReceiptFile(null);
      return;
    }
    if (field === "medical") {
      visitText.current = {};
      setVisitStep(null);
      medicalKeyRef.current="";
      setMedicalDraft(null);
      setMedicalSaved(false);
      setMedicalFiles([]);
      return;
    }
    setCaptured((prev) => ({ ...prev, [field]: null }));
    setDailySavedInSession(false);
  };

  const dailyFieldRows: Array<{ key: keyof CapturedDaily; label: string; text: string; isAlert: boolean }> = (
    [
      ["appetite", "Appetite"],
      ["stool", "Stool"],
      ["mood", "Mood & Energy"],
      ["activity", "Activity"],
      ["water", "Water"],
      ["medication", "Medication"],
      ["extra", "Note"],
    ] as const
  )
    .filter(([key]) => Boolean(captured[key]))
    .map(([key, label]) => {
      const val = captured[key];
      if (typeof val === "string") return { key, label, text: val, isAlert: false };
      const f = val as CapturedField;
      return {
        key,
        label,
        text: f.note ? `${f.status} — ${f.note}` : f.status,
        isAlert: ["Changed", "Different", "Less active"].includes(f.status),
      };
    });

  const hasSavableDaily = dailyCount > 0 && !dailySavedInSession;
  const hasSavableSpend = Boolean(spendingDraft) && !spendingSaved;
  const hasSavableMedical = Boolean(medicalDraft) && !medicalSaved;
  const hasAnySavable = hasSavableDaily || hasSavableSpend || hasSavableMedical;

  const capturedParts: string[] = [];
  if (dailyCount > 0) capturedParts.push(`${dailyCount} daily ${dailyCount === 1 ? "detail" : "details"}`);
  if (spendingDraft) capturedParts.push("1 expense");
  if (medicalDraft) capturedParts.push("1 medical draft");

  const petName = activePet?.name ?? tx("your pet");

  const composerElement = (
    <div className="w-full">
      <div className="cmp-composer-shell rounded-[26px] p-2.5 sm:p-3 relative">
        <textarea
          ref={inputRef}
          rows={started ? 1 : 2}
          disabled={visitStep === "review"}
          value={inputText}
          onChange={(e) => { cancelVoice(); setInputText(e.target.value); }}
          onKeyDown={(e) => {
            // Some keyboards signal candidate selection only with key code 229.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              submitComposer();
            }
          }}
          placeholder={
            calendarDraft ? tx("Save or cancel the reminder to continue…")
              : receiptConsentOpen ? tx("Choose how to attach your receipt above…")
              : visitStep==="visitDate" ? tx("Today, yesterday or YYYY-MM-DD")
              : visitStep==="review" ? tx("Use Save visit or Edit answers above")
              : visitStep ? tx("Reply by voice or text…")
              : started
              ? tx("Reply or ask anything about {0}…", petName)
              : tx("Ask anything about {0}, or tell me how today is going…", petName)
          }
          aria-label={tx("Message Pet Companion about {0}", petName)}
          className="w-full max-h-32 resize-none border-0 bg-transparent px-2.5 pt-1 pb-2 text-base lg:text-sm scroll-mb-44 text-[#352D2A] placeholder:text-[#9D8B83] focus:outline-none leading-relaxed"
        />

        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          <div className="flex items-center gap-1.5 relative">
            {/* Secondary Photo / Receipt / Document Entry (+) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cancelVoice();
                setAttachMenuOpen((prev) => !prev);
              }}
              ref={attachButton}
              className="size-11 lg:size-9 shrink-0 rounded-full hover:bg-[#FAF7F4] border border-transparent hover:border-[#DECFC7] text-[#8B6357] flex items-center justify-center transition-colors cursor-pointer"
              title={tx("Add receipt photo or clinic document")}
              aria-label={tx("Add receipt photo or clinic document")}
              aria-expanded={attachMenuOpen}
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>

            {attachMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                ref={attachOptions}
                className="absolute left-0 bottom-[calc(100%+6px)] w-64 max-w-[calc(100vw-84px)] max-h-[max(6rem,calc(100dvh-224px))] overflow-y-auto overscroll-contain rounded-2xl bg-white border border-[#DECFC7] shadow-xl p-1.5 z-50"
              >
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept={receiptPhotoTypes}
                  capture="environment"
                  aria-label={tx("Take a receipt photo")}
                  className="hidden"
                  onChange={(e) => handleReceiptSelected(e.target.files)}
                />
                <input
                  ref={receiptLibraryRef}
                  type="file"
                  accept={receiptPhotoTypes}
                  aria-label={tx("Choose a receipt photo or screenshot")}
                  className="hidden"
                  onChange={(e) => handleReceiptSelected(e.target.files)}
                />
                <input
                  ref={medicalInputRef}
                  type="file"
                  accept="image/*,.pdf,application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => handleMedicalDocsSelected(e.target.files)}
                />
                <button
                  type="button"
                  onClick={() => receiptInputRef.current?.click()}
                  className="w-full px-3 py-2 rounded-xl hover:bg-[#FAF7F4] text-left flex items-center gap-2.5 text-xs text-[#352D2A] cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#8B6357] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">{tx("Take a receipt photo")}</div>
                    <div className="text-[11px] text-[#8B6357]">{tx("Use your camera")}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => receiptLibraryRef.current?.click()}
                  className="w-full px-3 py-2 rounded-xl hover:bg-[#FAF7F4] text-left flex items-center gap-2.5 text-xs text-[#352D2A] cursor-pointer"
                >
                  <Paperclip className="w-4 h-4 text-[#8B6357] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">{tx("Receipt or order screenshot")}</div>
                    <div className="text-[11px] text-[#8B6357]">{tx("Read with AI or enter manually")}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => medicalInputRef.current?.click()}
                  className="w-full px-3 py-2 rounded-xl hover:bg-[#FAF7F4] text-left flex items-center gap-2.5 text-xs text-[#352D2A] cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#8B6357] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">{tx("Clinic document")}</div>
                    <div className="text-[11px] text-[#8B6357]">{tx("PDF or image for a visit note")}</div>
                  </div>
                </button>
              </div>
            )}

            {/* Voice input inside composer */}
            <button
              type="button"
              onClick={() => { setAttachMenuOpen(false); toggleVoice(); }}
              disabled={voicePaused || visitStep === "review"}
              aria-pressed={listening}
              className={`inline-flex items-center gap-1.5 min-h-11 lg:min-h-9 px-2 lg:px-3 rounded-full border text-xs font-medium transition-all cursor-pointer ${
                listening
                  ? "cmp-pulse-mic bg-[#F1F6EB] border-[#587538] text-[#587538]"
                  : "bg-[#FAF7F4] hover:bg-[#F1F6EB] border-[#E5D9D2] text-[#6B5850] hover:text-[#587538]"
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4" aria-hidden="true" />}
              <span>{listening ? tx("Listening…") : tx("Voice")}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={submitComposer}
            disabled={!inputText.trim() || isSendingAi || receiptConsentOpen || !!calendarDraft || visitStep === "review"}
            aria-label={tx("Send message")}
            className="size-11 lg:size-9 shrink-0 rounded-full bg-[#587538] hover:bg-[#47602C] disabled:opacity-40 text-white flex items-center justify-center shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            {isSendingAi ? (
              <span className="w-4 h-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : (
              <ArrowUp className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      {voiceNotice && (
        <p role="status" className="mt-1.5 px-2 text-xs text-[#587538]">
          {tx(voiceNotice)}
        </p>
      )}
    </div>
  );

  // Empty state: user has no pets yet
  if (!activePet && !isLoadingPets && hasCheckedPets) {
    return (
      <div className="companion-workspace w-full px-4 py-6 sm:px-6">
        <section className="mx-auto max-w-lg rounded-3xl border border-[#DECFC7] bg-[#FAF7F4] px-6 py-12 text-center shadow-xs">
          <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-[#F1F6EB] border border-[#D4E2C3] text-[#587538]">
            <Icon name="pet" className="size-7" aria-hidden="true" />
          </span>
          <h1 className="cmp-brand-font text-xl font-bold text-[#352D2A]">{tx("Add a pet to get started")}</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#7B665D]">
            {tx("Pet Companion keeps conversations, daily check-ins, and care history organized around each pet.")}
          </p>
          <Link
            to="/account/pets/new"
            className="cmp-btn-primary mt-6 inline-flex h-[48px] items-center justify-center rounded-full px-7 text-sm font-semibold"
          >
            {tx("Add a pet")}
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="companion-workspace flex flex-col w-full min-h-[calc(100dvh-160px)] lg:min-h-[calc(100dvh-140px)] px-2 sm:px-4 pb-4">
      {dailyReview && (
        <Dialog open onOpenChange={open => { if (!open) setDailyReview(null); }}>
          <DialogContent
            overlayClassName="z-[60] bg-[#183322]/35"
            className="pet-care-theme z-[61] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 [overflow-wrap:anywhere] sm:max-w-md"
          >
            <DialogTitle className="pr-7 font-comfortaa text-lg font-bold text-[#315B42]">
              {tx("Review") + " "}{petName}{tx("’s check-in")}
            </DialogTitle>
            <DialogDescription className="text-sm leading-6 text-[#526B57]">
              {careDateLabel(dailyReview.record.log_date)} · {dailyReview.changes.length
                ? tx("These answers will replace the ones already saved. Skipped questions keep their answers.")
                : tx("This record changed while you were saving. You can add your answers to the latest check-in.")}
            </DialogDescription>
            {dailyReview.changes.map(row => (
              <section key={row.label} className="space-y-1 rounded-xl bg-[#F1F6EB] p-3 text-sm text-[#315B42]">
                <h3 className="font-semibold">{tx(row.label)}</h3>
                <p>{tx("Saved ·") + " "}<span>{row.before}</span></p>
                <p>{tx("Your draft ·") + " "}<strong>{row.after}</strong></p>
              </section>
            ))}
            <button type="button" className="min-h-11 rounded-full border border-[#ACC5A6] text-sm font-semibold text-[#315B42]"
              onClick={() => setDailyReview(null)}>{tx("Keep editing")}</button>
            <button type="button" className="min-h-11 rounded-full bg-[#315B42] px-3 text-sm font-semibold text-white"
              onClick={() => void saveDailyToBackend(dailyReview.record.log_date, dailyReview)}>{tx("Save my changes")}</button>
          </DialogContent>
        </Dialog>
      )}
      {reviewDay && (
        <Dialog open onOpenChange={setReviewDay}>
          <DialogContent
            overlayClassName="z-[60] bg-[#183322]/35"
            className="pet-care-theme z-[61] max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 [overflow-wrap:anywhere] sm:max-w-md"
          >
            <DialogTitle className="pr-7 font-comfortaa text-lg font-bold text-[#315B42]">
              {tx("Which day is") + " "}{petName}{tx("’s check-in for?")}
            </DialogTitle>
            <DialogDescription className="text-sm leading-6 text-[#526B57]">
              {tx("It’s a new day in Vancouver. You started this check-in on") + " "}{careDateLabel(recordDate)}{tx(". Choose one date to save your notes.")}
            </DialogDescription>
            {[recordDate, today].map(day => (
              <button key={day} type="button" onClick={() => void saveDailyToBackend(day)}
                className="min-h-11 rounded-full border border-[#ACC5A6] px-3 text-sm font-semibold text-[#315B42] hover:bg-[#EFF7EF]">
                {tx("Save for") + " "}{careDateLabel(day)}
              </button>
            ))}
            <button type="button" className="min-h-11 text-sm font-semibold text-[#526B57] underline"
              onClick={() => setReviewDay(false)}>{tx("Keep editing")}</button>
          </DialogContent>
        </Dialog>
      )}
      <div className="flex-1 flex flex-col rounded-2xl sm:rounded-3xl bg-[#FAF7F4] border border-[#DECFC7]/80 overflow-hidden shadow-xs min-h-[600px]">
        {/* SLIM COMPANION TOP BAR (Zero redundancy with AccountLayout header) */}
        <div className="bg-[#FAF7F4]/95 border-b border-[#DECFC7]/75 px-3.5 sm:px-5 h-14 flex items-center justify-between gap-2 shrink-0">
          {/* Left: Pet Switcher + Live Today Status Pill */}
          <div className="relative min-w-0">
            <button
              type="button"
              disabled={!activePet}
              onClick={(e) => {
                e.stopPropagation();
                setPetMenuOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 sm:gap-2 pl-1.5 pr-2.5 sm:pr-3 py-1 rounded-full bg-white border border-[#DECFC7] hover:border-[#94B46E] shadow-xs transition-all cursor-pointer max-w-full"
            >
              {activePet && <PetAvatar pet={activePet} size="sm" />}
              <span className="cmp-brand-font text-xs font-bold text-[#352D2A] truncate">
                {activePet ? activePet.name : isLoadingPets ? tx("Loading…") : tx("Select pet")}
              </span>
              {activePet && (
                <span
                  className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                    todayCheckIn === "saved"
                      ? "bg-[#F1F6EB] text-[#587538] border border-[#D4E2C3] font-semibold"
                      : dailyCount > 0
                        ? "bg-[#F1F6EB] text-[#587538]"
                        : "bg-[#F5EFEA] text-[#8B6357]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      todayCheckIn === "saved"
                        ? "bg-[#587538]"
                        : dailyCount > 0
                          ? "bg-[#94B46E]"
                          : "bg-[#C49A8A]"
                    }`}
                  />
                  <span>
                    {todayCheckIn === "saved"
                      ? tx("Logged today ✓")
                      : dailyCount > 0 && !earlier
                        ? tx("{0} captured · unsaved", dailyCount)
                        : todayCheckIn === "loading"
                          ? tx("Checking…")
                          : todayCheckIn === "unavailable" ? tx("Record unavailable") : tx("Not logged today")}
                  </span>
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-[#8B6357] shrink-0" aria-hidden="true" />
            </button>

            {petMenuOpen && pets.length > 0 && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-0 mt-2 w-60 rounded-2xl bg-white border border-[#DECFC7] shadow-lg p-1.5 z-40"
              >
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8B6357]">
                  {tx("Switch pet")}
                </div>
                {pets.map((pet) => {
                  const selected = pet.id === activePetId;
                  return (
                    <button
                      key={pet.id}
                      type="button"
                      onClick={() => {
                        setPetMenuOpen(false);
                        if (pet.id !== activePetId) choosePet(pet.id);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left cursor-pointer mt-0.5 ${
                        selected ? "bg-[#F1F6EB]" : "hover:bg-[#FAF7F4]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PetAvatar pet={pet} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#352D2A] truncate">{pet.name}</div>
                          <div className="text-[11px] text-[#7B665D] truncate">
                            {[pet.breed, pet.pet_type].filter(Boolean).join(" · ") || tx("Pet profile")}
                          </div>
                        </div>
                      </div>
                      {selected && <Check className="w-3.5 h-3.5 text-[#587538] shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
                {!previewMode && (
                  <Link
                    to="/account/pets/new"
                    onClick={() => setPetMenuOpen(false)}
                    className="mt-1 flex items-center gap-2 border-t border-[#F3EAE4] px-2.5 py-2 text-xs font-semibold text-[#587538] hover:bg-[#FAF7F4] rounded-b-xl"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tx("Add another pet")}</span>
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Right: Reset (sm+) + Collapsible Record Drawer Button */}
          <div className="flex items-center gap-2 shrink-0">
            {started && (
              <button
                type="button"
                onClick={() => resetConversation()}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white border border-[#DECFC7] hover:border-[#8B6357] text-xs font-medium text-[#8B6357] hover:text-[#352D2A] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tx("New chat")}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-label={tx("Open pet record and history")}
              className="relative inline-flex items-center justify-center gap-1.5 h-9 min-w-9 px-2.5 sm:px-3 rounded-full bg-white border border-[#DECFC7] hover:border-[#587538] text-xs font-semibold text-[#352D2A] transition-all cursor-pointer"
            >
              <ClipboardList className="w-4 h-4 text-[#587538]" aria-hidden="true" />
              <span className="hidden sm:inline">{tx("Record")}</span>
              {totalCapturedCount > 0 ? (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#587538] text-white text-[11px] font-bold inline-flex items-center justify-center">
                  {totalCapturedCount}
                </span>
              ) : alertCount > 0 ? (
                <span className="w-2 h-2 rounded-full bg-[#DE6A07]" title={tx("Updates & reminders available")} />
              ) : null}
            </button>
          </div>
        </div>

        {earlier && started && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E8D9] bg-[#EFF7EF] px-4 py-2 text-xs font-semibold text-[#315B42]">
          <span>{tx("Check-in for") + " "}{petName} · {careDateLabel(recordDate)}</span>
          <Link className="inline-flex min-h-8 items-center underline" to={savedRecordLink}>{tx("Back to Care History")}</Link>
        </div>}
        {/* MAIN BODY: SINGLE-FOCUS STAGE + COLLAPSIBLE RECORD DRAWER */}
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <div ref={stageScrollRef} className="flex-1 overflow-y-auto px-4 sm:px-6">
              {!started ? (
                /* WELCOME VIEW (ChatGPT / Gemini Single-Focus Entry) */
                <div className="max-w-[660px] mx-auto min-h-full flex flex-col justify-center py-8 sm:py-10">
                  <div className="text-center mb-6">
                    {activePet && (
                      <div className="mb-3 flex justify-center">
                        <PetAvatar pet={activePet} size="lg" />
                      </div>
                    )}

                    {/* Mobile status chip */}
                    {activePet && (
                      <div className="sm:hidden mb-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#F5EFEA] text-[#8B6357]">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              todayCheckIn === "saved" ? "bg-[#587538]" : "bg-[#C49A8A]"
                            }`}
                          />
                          <span>
                            {todayCheckIn === "saved" ? tx("Logged today ✓") : todayCheckIn === "loading" ? tx("Checking…") : todayCheckIn === "unavailable" ? tx("Record unavailable") : tx("Today’s record not logged yet")}
                          </span>
                        </span>
                      </div>
                    )}

                    <h1 className="cmp-brand-font text-2xl sm:text-[30px] font-bold text-[#352D2A] leading-tight">
                      {todayCheckIn === "saved"
                        ? tx("{0} is logged for today", petName)
                        : tx("How is {0} doing today?", petName)}
                    </h1>
                    <p className="mt-2 text-xs sm:text-sm text-[#7B665D] max-w-[500px] mx-auto leading-relaxed">
                      {tx("Ask anything about {0}, or tell me how today is going — I’ll ask one thing at a time and organize key details into your record.", petName)}
                    </p>
                  </div>

                  {suggestion && (
                    <aside aria-label={tx("Companion reminder")} className="mb-4 flex items-start gap-2 rounded-2xl bg-[#EAF3E6] px-4 py-3 text-sm text-[#315B42]">
                      <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <div className="min-w-0 flex-1 break-words">
                        <p>{tx(suggestion.text)}</p>
                        <Link className="mt-1 inline-flex items-center gap-1 font-semibold underline underline-offset-2" to={suggestion.to}>
                          {tx(suggestion.label)} <ArrowRight className="size-3.5" aria-hidden />
                        </Link>
                      </div>
                      <button type="button" className="-m-2 flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-white/60"
                        aria-label={tx("Hide this suggestion for now")} onClick={() => setSuggestionHidden(true)}>
                        <X className="size-4" aria-hidden />
                      </button>
                    </aside>
                  )}

                  {/* PRIMARY FOCAL POINT: FREE-CHAT COMPOSER */}
                  {composerElement}

                  {/* ONE CLEAR PRIMARY CTA + SUBTLE STARTERS */}
                  <div className="mt-5 flex flex-col items-center gap-4">
                    <button
                      type="button"
                      disabled={!activePet}
                      onClick={() => startGuidedCheckin()}
                      className="cmp-btn-primary w-full sm:w-auto px-7 h-[48px] rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4 text-[#D4E2C3]" aria-hidden="true" />
                      <span>
                        {todayCheckIn === "saved"
                          ? tx("Update or add to today’s check-in")
                          : dailyCount > 0
                            ? tx("Continue today’s check-in")
                            : tx("Start today’s check-in")}
                      </span>
                    </button>

                    <div className="w-full pt-1">
                      <p className="text-center text-xs text-[#8B6357] mb-2.5">{tx("Or start with a question or quick note:")}</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleFreeInput(`${petName} skipped breakfast this morning and seems tired — should I worry?`)
                          }
                          className="cmp-chip-starter px-3.5 py-2 rounded-full text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>💬</span>
                          <span>{tx("“{0} skipped breakfast & seems tired”", petName)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFreeInput(`Bought $58 kibble for ${petName} today`)}
                          className="cmp-chip-starter px-3.5 py-2 rounded-full text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>🧾</span>
                          <span>{tx("“Log a pet expense”")}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFreeInput(`When is ${petName}’s next grooming due?`)}
                          className="cmp-chip-starter px-3.5 py-2 rounded-full text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>✂️</span>
                          <span>{tx("“Grooming & coat care”")}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {!previewMode && activePet && <>
                    {suggestion?.label !== "Review reminder" && <CareReminderLink pet={activePet} data={schedule} />}
                    <OfferInterestsPanel onSaved={() => setInterestRevision(n => n + 1)} />
                  </>}
                  <p className="mt-7 text-center text-[11px] text-[#9D8B83]">
                    <Link to={historyLink} className="underline hover:text-[#587538]">
                      {tx("Care History")}
                    </Link>
                    {" · "}
                    <Link to="/account/pets" className="underline hover:text-[#587538]">
                      {tx("Pet Profiles")}
                    </Link>
                    {alertCount > 0 && (
                      <>
                        {" · "}
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerOpen(true);
                            setUpdatesRequest(n => n + 1);
                          }}
                          className="underline text-[#DE6A07] hover:text-[#B95705] cursor-pointer"
                        >
                          {alertCount}{" " + tx("care") + " "}{alertCount === 1 ? tx("update") : tx("updates")}
                        </button>
                      </>
                    )}
                  </p>
                </div>
              ) : (
                /* ACTIVE CONVERSATION THREAD */
                <div className="max-w-[680px] mx-auto py-5 pb-6 space-y-4">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`cmp-msg-enter flex items-start gap-2.5 ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      {m.role === "assistant" ? (
                        <>
                          <span className="w-8 h-8 rounded-full bg-[#F1F6EB] border border-[#D4E2C3] text-[#587538] flex items-center justify-center shrink-0 mt-0.5">
                            <Sparkles className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <div className="max-w-[85%] sm:max-w-[80%] space-y-1.5">
                            <div className="rounded-2xl rounded-tl-sm bg-white border border-[#E7DCD5] px-4 py-3 text-sm text-[#352D2A] leading-relaxed shadow-2xs whitespace-pre-line">
                              {m.text}
                            </div>
                            {m.capturedTags && m.capturedTags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pl-1">
                                <span className="text-[11px] font-semibold text-[#587538]">{tx("✓ Captured:")}</span>
                                {m.capturedTags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="text-[11px] px-2 py-0.5 rounded-full bg-[#F1F6EB] text-[#587538] border border-[#D4E2C3]"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                            {m.medicalNote && (
                              <div className="inline-flex items-center gap-1.5 pl-1 text-[11px] text-[#9A630F]">
                                <span className="px-2 py-0.5 rounded-full bg-[#FFFBEB] border border-[#F3D78B] font-semibold">
                                  {tx("Clinic documents remain source of medical advice")}
                                </span>
                              </div>
                            )}
                            {m.bookingCta && (
                              <div className="pl-1 pt-0.5 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => navigate(previewMode ? "/booking" : quoteLink)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#DE6A07] hover:bg-[#C75D05] text-white text-xs font-semibold cursor-pointer"
                                >
                                  <span>{tx("Book At-Your-Door Grooming")}</span>
                                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                {!previewMode && <Link to={salonBookingLink} className="inline-flex items-center rounded-full bg-[#356845] px-3.5 py-2 text-xs font-semibold text-white">{tx("Book a salon or studio")}</Link>}
                                <button
                                  type="button"
                                  onClick={() => navigate(storeCodeLink)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#DECFC7] hover:border-[#8B6357] text-[#8B6357] text-xs font-semibold cursor-pointer"
                                >
                                  <span>{tx("I’m at a salon now")}</span>
                                </button>
                                {activePet && !previewMode && (
                                  <Link to={groomingReminderLink} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#CFE0D0] bg-[#F1F8F1] px-3.5 text-xs font-semibold text-[#315B42]">
                                    <CalendarDays className="size-4" aria-hidden="true" />{tx("Plan next grooming")}
                                  </Link>
                                )}
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="max-w-[82%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-[#587538] text-white px-4 py-2.5 text-sm leading-relaxed shadow-xs">
                          {m.files && m.files.length > 0 && (
                            <div className="mb-1.5 text-xs text-white/85 flex items-center gap-1">
                              <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="min-w-0 break-all">{m.files.join(" · ")}</span>
                            </div>
                          )}
                          <div>{m.text}</div>
                        </div>
                      )}
                    </div>
                  ))}

                  {calendarDraft && activePet && schedule && calendarDraft.petId === activePet.id &&
                    <VetReminderEditor key={calendarDraft.initial.kind + "-" + (calendarDraft.index ?? "new")}
                      pet={activePet} data={schedule} initial={calendarDraft.initial} advance={calendarDraft.advance}
                      busy={calendarSaving} onSave={value => void saveCalendarDraft(value)}
                      onCancel={() => {
                        setCalendarDraft(undefined);
                        setSaveError("");
                        offerReminderActions(activePet.id, calendarDraft.initial.kind, schedule.plan.vet_dates);
                      }} />}
                  {/* Inline AI Consent Prompt (Only when backend AI chat is enabled and user hasn't consented yet) */}
                  {pendingAiPrompt && chatAvailable && !chatConsentAccepted && activePet && (
                    <div className="cmp-msg-enter rounded-2xl bg-white border border-[#D4E2C3] p-4 space-y-2.5 shadow-2xs">
                      <p className="text-xs font-bold text-[#352D2A]">{tx("Enable AI replies for this chat?")}</p>
                      <p className="text-xs leading-5 text-[#7B665D]">
                        {tx("Mutopia’s AI service will receive this message, your follow-up chat messages and")}
                        {" "}{activePet.name}{tx("’s name, type and breed. It uses up to five recent AI exchanges for context. Guided records, spending and attachments aren’t included automatically. Pet Companion is not a veterinarian.")}
                      </p>
                      <label className="flex items-start gap-2 text-xs text-[#352D2A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={chatConsentChecked}
                          onChange={(e) => setChatConsentChecked(e.target.checked)}
                          className="mt-0.5 accent-[#587538]"
                        />
                        <span>{tx("I agree to send these messages and basic pet details to the AI service.")}</span>
                      </label>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={!chatConsentChecked}
                          onClick={() => {
                            const promptToSend = pendingAiPrompt;
                            setChatConsentAccepted(true);
                            dismissAiPrompt();
                            void callBackendAiChat(promptToSend);
                          }}
                          className="px-4 py-1.5 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                        >
                          {tx("Allow & get AI reply")}
                        </button>
                        <button
                          type="button"
                          onClick={dismissAiPrompt}
                          className="px-3.5 py-1.5 rounded-full border border-[#DECFC7] text-xs font-medium text-[#8B6357] cursor-pointer"
                        >
                          {tx("No thanks, just keep my note")}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Per-photo Receipt AI OCR Consent Card */}
                  {preparingReceipt && (
                    <div role="status" className="rounded-2xl bg-white border border-[#D4E2C3] p-4 text-xs">
                      {tx("Preparing your receipt on this device…")}
                      <button type="button" className="ml-2 text-[#587538] underline"
                        onClick={() => changePendingReceipt(null)}>{tx("Cancel attachment")}</button>
                    </div>
                  )}
                  {pendingReceipt && (
                    <div className="cmp-msg-enter rounded-2xl bg-white border border-[#D4E2C3] p-4 space-y-2.5 shadow-2xs">
                      <p className="break-all text-xs font-bold text-[#352D2A]">{tx("Selected receipt:") + " "}{pendingReceipt.name}</p>
                      {receiptOffline && (
                        <p role="status" className="text-xs font-semibold leading-5 text-[#805F20]">
                          {tx("You're offline. Your photo is still selected. Enter the details manually or reconnect and choose AI reading again.")}
                        </p>
                      )}
                      <p className="text-xs leading-5 text-[#7B665D]">
                        {tx("Read the date and CAD total locally, or send this photo to Mutopia’s AI for item details. If AI is unavailable, this device will try once without resending the photo. Review before saving.")}
                      </p>
                      {readingMode === "fallback" && (
                        <p role="status" className="text-xs font-semibold text-[#47602C]">
                          {tx("AI is unavailable. Reading on this device without sending your photo again…")}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isReadingReceipt}
                          onClick={() => void scanReceipt("device")}
                          className="px-4 py-1.5 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {readingMode === "device" ? tx("Reading on this device…") : tx("Read on this device")}
                        </button>
                        <button
                          type="button"
                          disabled={previewMode || isReadingReceipt || receiptOffline}
                          onClick={() => void scanReceipt("cloud")}
                          className="px-3.5 py-1.5 rounded-full border border-[#DECFC7] text-xs font-semibold text-[#587538] disabled:opacity-50 cursor-pointer"
                        >
                          {readingMode === "cloud" ? tx("Reading receipt… This may take a minute.") : tx("Send photo for AI reading")}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            acceptReceipt(pendingReceipt, spendingDraft && !spendingSaved ? spendingDraft : {
                              merchant: "", description: "", amount: "",
                              spendDate: localDateString(), category: "other",
                              petId: pets.length > 1 ? null : activePet?.id ?? null,
                            });
                          }}
                          className="px-3.5 py-1.5 rounded-full border border-[#DECFC7] text-xs font-semibold text-[#587538] cursor-pointer"
                        >
                          {readingMode === "cloud" ? tx("Ignore AI result and continue manually") : tx("Continue manually")}
                        </button>
                        <button type="button" className="px-2 py-1.5 text-xs text-[#587538] underline"
                          onClick={() => changePendingReceipt(null)}>
                          {isReadingReceipt ? tx("Discard result") : tx("Cancel attachment")}
                        </button>
                      </div>
                    </div>
                  )}

                  {isSendingAi && (
                    <p role="status" className="pl-10 text-xs text-[#587538]">
                      {tx("Pet Companion is replying…")}
                    </p>
                  )}

                  {saveError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-[#FFF5F1] border border-[#F0C8B8] px-3.5 py-2.5 text-xs text-[#9B4E35]"
                    >
                      {tx(saveError)}
                      {recordConflict && recordConflict.message === saveError && (
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          <Link target="_blank" rel="noopener noreferrer" className="underline"
                            to={recordConflict.kind === "visit"
                              ? "/account/reports?pet_id=" + activePetId + "#medical-visits"
                              : "/account/expenses?month=" + spendingDraft?.spendDate.slice(0, 7)}>
                            {tx("Check saved records")}
                          </Link>
                          <button type="button" disabled={isSaving} className="min-h-10 rounded-lg border px-3 font-bold"
                            onClick={() => {
                              if (recordConflict.kind === "visit") medicalKeyRef.current = "";
                              else spendKeyRef.current = "";
                              setRecordConflict(null);
                              setSaveError("");
                            }}>
                            {recordConflict.kind === "visit" ? tx("Keep draft as a separate visit") : tx("Keep draft as a separate expense")}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* SAVED COMPLETION STATE CARD */}
                  {savedBannerSummary && (
                    <div className="cmp-msg-enter rounded-2xl bg-[#F1F6EB] border border-[#C6DAA9] p-4">
                      <div className="flex items-start gap-3">
                        <span className="w-8 h-8 rounded-full bg-[#587538] text-white flex items-center justify-center shrink-0 mt-0.5">
                          <Check className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="cmp-brand-font text-sm font-bold text-[#352D2A]">
                              {savedExpense ? tx("Saved to Pet Spending") : (tx("Saved to") + " ") + petName + tx("’s record")}
                            </h3>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-white text-[#587538] font-semibold border border-[#D4E2C3]">
                              {savedExpense?.date ?? savedVisit?.date ?? (earlier ? recordDate : tx("Today"))}
                            </span>
                          </div>
                          <p className="text-xs text-[#546741] mt-1 leading-relaxed">{savedBannerSummary}</p>
                           {savedVisit && savedVisit.missed.length>0 && <p role="alert" className="mt-2 break-all text-sm">
                            {tx("Visit saved. We couldn’t confirm the upload of {0}. Open the visit to check and retry.", savedVisit.missed.join(", "))}
                          </p>}
                          {savedExpense?.keptReceipt && (
                            <p role="status" className="mt-2 text-sm">{tx("This purchase already has a receipt. Open the purchase to review it before replacing it.")}</p>
                          )}
                          {savedExpense?.missingReceipt && (
                             <p role="alert" className="mt-2 text-sm">{tx("The photo didn’t upload. Open this purchase to add the receipt without recording it twice.")}</p>
                           )}
                          <div className="mt-3 flex flex-col sm:flex-row gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSavedBannerSummary(null);
                                inputRef.current?.focus();
                              }}
                              className="px-4 py-2 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {tx("+ Add another note")}
                            </button>
                            <Link
                              to={savedExpense?.link ?? savedVisit?.link ?? (dailySavedInSession ? savedRecordLink : historyLink)}
                              className="px-4 py-2 rounded-full bg-white hover:bg-[#FAF7F4] text-[#587538] border border-[#94B46E] text-xs font-semibold text-center transition-colors"
                            >
                              {savedExpense ? tx("View purchase →") : savedVisit ? tx("View visit →") : tx("View record →")}
                            </Link>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* PINNED BOTTOM DOCK (Once conversation starts) */}
            {started && (
              <div className="shrink-0 bg-gradient-to-t from-[#FAF7F4] via-[#FAF7F4] to-[#FAF7F4]/90 pt-2 pb-3 px-4 sm:px-6 border-t border-[#DECFC7]/50">
                <div className="max-w-[680px] mx-auto space-y-2.5">
                  {visitStep === "review" && activePet && !previewMode && (
                    <PetCareSharingSection visitReview petId={activePet.id} petName={activePet.name} savingVisit={isSaving} />
                  )}
                  {visitStep && medicalDraft && <fieldset disabled={isSaving} aria-label={tx("Visit conversation")} className="flex min-w-0 flex-wrap items-center gap-2">
                    {visitStep==="visitDate" && <>
                      <button type="button" className={visitAction} onClick={()=>answerVisit("Today")}>{tx("Today")}</button>
                      <button type="button" className={visitAction} onClick={()=>answerVisit("Yesterday")}>{tx("Yesterday")}</button>
                      <input aria-label={tx("Choose visit date")} type="date" max={careToday()}
                        className="min-h-10 min-w-0 max-w-full rounded-xl border border-[#CFE0D0] bg-white px-2 text-xs"
                        onChange={e=>{if(e.target.value && isCareDate(e.target.value)) answerVisit(e.target.value)}}/>
                    </>}
                    {visitStep==="documents" && <>
                      <label className={visitAction}>{tx("Add clinic documents")}
                        <input className="sr-only" type="file" multiple aria-label={tx("Add clinic documents")} onClick={cancelVoice} accept="application/pdf,image/jpeg,image/png,image/webp"
                          onChange={e=>{handleMedicalDocsSelected(e.target.files);e.target.value=""}}/>
                      </label>
                      <button type="button" className={visitAction} onClick={()=>answerVisit("",true)}>{medicalFiles.length?tx("Continue"):tx("No documents")}</button>
                    </>}
                    {visitStep==="review" && <button type="button" className="min-h-11 rounded-full bg-[#315B42] px-4 text-sm font-bold text-white" onClick={()=>void saveMedicalToBackend()}>
                      {isSaving?tx("Saving…"):tx("Save visit")}</button>}
                    {visitStep!=="visitDate" && <button type="button" className={visitAction}
                      onClick={()=>navigateVisit(visitSteps[visitSteps.indexOf(visitStep)-1])}>{tx("Back")}</button>}
                    {visitStep!=="visitDate" && visitStep!=="reason" && visitStep!=="documents" && visitStep!=="review" &&
                      <button type="button" className={visitAction} onClick={()=>answerVisit("",true)}>{visitStep==="extra"?tx("Nothing else"):tx("Skip")}</button>}
                    {visitStep!=="review" && visitStep!=="visitDate" && medicalDraft.reason && <button className={visitAction} type="button" onClick={()=>navigateVisit("review")}>{tx("Review now")}</button>}
                    {visitStep==="review" && <button type="button" className={visitAction} onClick={()=>navigateVisit("visitDate")}>{tx("Edit answers")}</button>}
                    {visitStep!=="documents" && visitStep!=="review" && !!medicalDraft[visitStep] && visitStep!=="visitDate" &&
                      <button type="button" className={visitAction} onClick={()=>answerVisit(medicalDraft[visitStep]||"")}>{tx("Keep answer")}</button>}
                    {visitStep==="documents" && medicalFiles.length>0 && <div className="flex max-h-24 w-full flex-wrap gap-1 overflow-y-auto">{medicalLabels.map((label,i)=><button key={i} type="button" className={visitAction+" max-w-full break-all"} onClick={()=>setMedicalFiles(files=>files.filter((_,n)=>n!==i))}>{tx("Remove") + " "}{label}</button>)}</div>}
                  </fieldset>}
                  {!visitStep && quickReplies.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {quickReplies.map((qr) => (
                        <button
                          key={qr.id}
                          type="button"
                          onClick={() => { cancelVoice(); qr.onSelect(); }}
                          className="cmp-chip-reply max-w-full [overflow-wrap:anywhere] px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                        >
                          {tx(qr.label)}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* COLLAPSIBLE CAPTURED RECORD TRAY */}
                  {!visitStep && !receiptConsentOpen && totalCapturedCount > 0 && (
                    <div className="rounded-2xl bg-white border border-[#D4E2C3] shadow-xs overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setTrayExpanded((prev) => !prev)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#F1F6EB]/75 hover:bg-[#F1F6EB] transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full bg-[#587538] shrink-0" />
                          <span className="text-xs font-semibold text-[#352D2A] truncate">
                            {tx("Captured for") + " "}{petName}: {capturedParts.join(" · ")}
                          </span>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full shrink-0 font-semibold ${
                              !hasAnySavable
                                ? "bg-[#587538] text-white"
                                : "bg-white text-[#587538] border border-[#D4E2C3]"
                            }`}
                          >
                            {!hasAnySavable ? tx("Saved ✓") : tx("Unsaved")}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#587538] shrink-0">
                          <span>{trayExpanded ? tx("Hide") : hasAnySavable ? tx("Review & save") : tx("View")}</span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${trayExpanded ? "rotate-180" : ""}`}
                            aria-hidden="true"
                          />
                        </div>
                      </button>

                      {trayExpanded && (
                        <div className="p-3.5 border-t border-[#E6EEDB] space-y-3 bg-white">
                          <div className="space-y-2">
                            {dailyFieldRows.map((row) => (
                              <div
                                key={row.key}
                                className={`flex items-start justify-between gap-2 p-2 rounded-xl bg-white border ${
                                  row.isAlert ? "border-[#E9CFA5]" : "border-[#E5EFE0]"
                                }`}
                              >
                                <div className="min-w-0">
                                  <span
                                    className={`text-[11px] font-bold uppercase tracking-wider ${
                                      row.isAlert ? "text-[#9A630F]" : "text-[#587538]"
                                    }`}
                                  >
                                    {tx(row.label)}
                                  </span>
                                  <div className="text-xs text-[#352D2A] mt-0.5">{row.text}</div>
                                </div>
                                {!dailySavedInSession && (
                                  <button
                                    type="button"
                                    onClick={() => removeCapturedField(row.key)}
                                    className="text-[#9D8B83] hover:text-[#352D2A] text-xs px-1 cursor-pointer"
                                    aria-label={tx("Remove {0}", row.label)}
                                  >
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            ))}

                            {spendingDraft && (
                              <div className="p-2.5 rounded-xl bg-[#FFF7EE] border border-[#F0D4B8] space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#DE6A07]">
                                    {tx("Expense Draft")}
                                  </span>
                                  {!spendingSaved && (
                                    <button
                                      type="button"
                                      onClick={() => removeCapturedField("spending")}
                                      className="text-[#9D8B83] hover:text-[#352D2A] cursor-pointer"
                                      aria-label={tx("Remove expense draft")}
                                    >
                                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                                {receiptFile && (
                                  <div className="space-y-2 text-xs">
                                    <p className="break-all text-[#58715D]">{receiptFile.name}</p>
                                    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                                      <input aria-label={tx("Receipt merchant")} placeholder={tx("Merchant (optional)")} maxLength={160}
                                        className="min-h-10 w-full min-w-0 rounded-lg border border-[#D8E8D9] bg-white px-2"
                                        disabled={isSaving} value={spendingDraft.merchant}
                                        onChange={e => setSpendingDraft({ ...spendingDraft, merchant: e.target.value })} />
                                      <input aria-label={tx("Receipt items")} placeholder={tx("What did you buy?")} maxLength={1000}
                                        className="min-h-10 w-full min-w-0 rounded-lg border border-[#D8E8D9] bg-white px-2"
                                        disabled={isSaving} value={spendingDraft.description}
                                        onChange={e => setSpendingDraft({ ...spendingDraft, description: e.target.value })} />
                                    </div>
                                    {!spendingDraft.spendDate && <p>{tx("Choose the purchase date shown on the receipt.")}</p>}
                                    {spendingDraft.receiptCurrency === null && !spendingDraft.amount &&
                                      <p>{tx("I couldn’t confirm the currency. Enter the final total in CAD.")}</p>}
                                  </div>
                                )}
                                {spendingDraft.receiptCurrency && spendingDraft.receiptCurrency !== "CAD" && (
                                  <p className="text-[11px] text-[#9A630F]">
                                    {tx("Receipt appears to be") + " "}{spendingDraft.receiptSourceAmount ?? ""}{" "}
                                    {spendingDraft.receiptCurrency}{tx(". Confirm the CAD amount below.")}
                                  </p>
                                )}
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    aria-label={tx("Expense amount in CAD")} placeholder={tx("CAD amount")}
                                    disabled={spendingSaved || isSaving}
                                    value={spendingDraft.amount}
                                    onChange={(e) =>
                                      setSpendingDraft((prev) => (prev ? { ...prev, amount: e.target.value } : prev))
                                    }
                                    className="rounded-lg border border-[#DECFC7] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                                  />
                                  <select
                                    disabled={spendingSaved || isSaving}
                                    value={spendingDraft.category}
                                    onChange={(e) =>
                                      setSpendingDraft((prev) =>
                                        prev ? { ...prev, category: e.target.value as PetSpendingCategory } : prev,
                                      )
                                    }
                                    className="rounded-lg border border-[#DECFC7] bg-white px-2 py-1.5 text-xs text-[#352D2A]"
                                  >
                                    {spendingCategories.map((c) => (
                                      <option key={c.value} value={c.value}>
                                        {tx(c.label)}
                                      </option>
                                    ))}
                                  </select>
                               </div>
                               <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                 <input type="date" aria-label={tx("Purchase date")} max={localDateString()}
                                   className="min-h-10 w-full min-w-0 rounded-lg border border-[#D8E8D9] bg-white px-2 text-xs"
                                   disabled={spendingSaved || isSaving} value={spendingDraft.spendDate}
                                   onChange={e => setSpendingDraft({ ...spendingDraft, spendDate: e.target.value })} />
                                 <select aria-label={tx("Purchase for")} disabled={spendingSaved || isSaving}
                                   className="min-h-10 w-full min-w-0 rounded-lg border border-[#D8E8D9] bg-white px-2 text-xs"
                                   value={spendingDraft.petId ?? ""}
                                   onChange={e => setSpendingDraft({ ...spendingDraft, petId: Number(e.target.value) || null })}>
                                   <option value="">{tx("Household / multiple pets")}</option>
                                   {pets.map(pet => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
                                 </select>
                                </div>
                              </div>
                            )}

                            {medicalDraft && (
                              <div className="flex items-start justify-between gap-2 p-2 rounded-xl bg-[#FFFBEB] border border-[#F3D78B]">
                                <div className="min-w-0">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A630F]">
                                    {tx("Medical Visit Draft")}
                                  </span>
                                  <div className="text-xs text-[#352D2A] mt-0.5">
                                    {medicalDraft.reason || tx("Add reason in Record drawer")}
                                  </div>
                                </div>
                                {!medicalSaved && (
                                  <button
                                    type="button"
                                    onClick={() => removeCapturedField("medical")}
                                    className="text-[#9D8B83] hover:text-[#352D2A] cursor-pointer"
                                    aria-label={tx("Remove medical draft")}
                                  >
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setDrawerOpen(true)}
                              className="text-xs font-medium text-[#8B6357] hover:text-[#352D2A] cursor-pointer"
                            >
                              {tx("Open full record & history →")}
                            </button>
                            <div className="flex flex-wrap gap-2">
                              {hasSavableDaily && (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void saveDailyToBackend()}
                                  className="px-4 py-1.5 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                                >
                                  {isSaving ? tx("Saving…") : tx("Save to {0}’s record", petName)}
                                </button>
                              )}
                              {hasSavableSpend && (
                                <button
                                  type="button"
                                  disabled={isSaving || isReadingReceipt || receiptConsentOpen}
                                  onClick={() => void saveSpendingToBackend()}
                                  className="px-4 py-1.5 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                                >
                                  {isSaving ? tx("Saving…") : tx("Save expense")}
                                </button>
                              )}
                              {hasSavableMedical && !hasSavableDaily && !hasSavableSpend && (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void saveMedicalToBackend()}
                                  className="px-4 py-1.5 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                                >
                                  {isSaving ? tx("Saving…") : tx("Save medical visit")}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {composerElement}

                  <p className="text-center text-[11px] text-[#9D8B83] pt-0.5">
                    {chatConsentAccepted && <>
                      <button type="button" onClick={turnOffAi} className="font-semibold text-[#47602C] underline cursor-pointer">
                        {tx("Turn off AI replies")}
                      </button>{" · "}
                    </>}
                    {tx("Tap Save to add a record ·")}{" "}
                    <button
                      type="button"
                      onClick={() => resetConversation()}
                      className="underline hover:text-[#587538] cursor-pointer"
                    >
                      {tx("New chat")}
                    </button>
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* COLLAPSIBLE RECORD & ON-DEMAND DRAWER (Full-screen on mobile; side panel on lg+) */}
          {drawerOpen && activePet && (
            <aside className="fixed inset-0 h-[100dvh] w-full pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-0 lg:static lg:inset-auto lg:h-auto lg:w-[350px] bg-white lg:border-l border-[#DECFC7] z-50 lg:z-30 flex flex-col shrink-0">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#EFE5DF] flex items-center justify-between gap-2 shrink-0 bg-[#FAF7F4]/90 lg:bg-white">
                <div>
                  <h2 className="cmp-brand-font text-sm font-bold text-[#352D2A]">{activePet.name}{tx("’s Record")}</h2>
                  <p className="text-xs text-[#8B6357] mt-0.5">{tx("Captured from chat · More folded below")}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {started && (
                    <button
                      type="button"
                      onClick={() => resetConversation()}
                      className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#DECFC7] text-xs font-medium text-[#8B6357] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>{tx("New")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex items-center gap-1 px-2.5 lg:px-0 lg:w-8 h-8 rounded-full bg-white lg:bg-transparent border border-[#DECFC7] lg:border-0 hover:bg-[#FAF7F4] text-[#8B6357] justify-center text-xs font-semibold cursor-pointer"
                    aria-label={tx("Close record drawer")}
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    <span className="lg:hidden">{tx("Close")}</span>
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
                {/* 1. Daily Check-in Card */}
                <section className="rounded-2xl bg-[#FAF7F4] border border-[#E5D9D2] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#352D2A]">{tx("Daily Check-in")}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        dailySavedInSession || (!earlier && todayCheckIn === "saved" && dailyCount === 0)
                          ? "bg-[#587538] text-white font-semibold"
                          : dailyCount > 0
                            ? "bg-[#F1F6EB] border border-[#D4E2C3] text-[#587538] font-semibold"
                            : "bg-white border border-[#DECFC7] text-[#8B6357]"
                      }`}
                    >
                      {dailySavedInSession || (!earlier && todayCheckIn === "saved" && dailyCount === 0)
                        ? tx("Saved ✓")
                        : dailyCount > 0
                          ? tx("Unsaved draft")
                          : tx("Not logged")}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-[#7B665D]">
                    <label htmlFor="cmp-record-date" className="font-medium">
                      {tx("Date")}
                    </label>
                    <input
                      id="cmp-record-date"
                      type="date"
                      max={careToday()}
                      value={recordDate}
                      disabled={dailySavedInSession || isSaving}
                      onChange={(e) => {
                        if (isCareDate(e.target.value)) setDailyTarget({ date: e.target.value, explicit: true });
                      }}
                      className="rounded-lg border border-[#DECFC7] bg-white px-2 py-1 text-xs text-[#352D2A] disabled:opacity-60"
                    />
                  </div>

                  {dailyFieldRows.length > 0 ? (
                    <div className="space-y-2">
                      {dailyFieldRows.map((row) => (
                        <div
                          key={row.key}
                          className={`flex items-start justify-between gap-2 p-2 rounded-xl bg-white border ${
                            row.isAlert ? "border-[#E9CFA5]" : "border-[#E5EFE0]"
                          }`}
                        >
                          <div className="min-w-0">
                            <span
                              className={`text-[11px] font-bold uppercase tracking-wider ${
                                row.isAlert ? "text-[#9A630F]" : "text-[#587538]"
                              }`}
                            >
                              {tx(row.label)}
                            </span>
                            <div className="text-xs text-[#352D2A] mt-0.5">{row.text}</div>
                          </div>
                          {!dailySavedInSession && (
                            <button
                              type="button"
                              onClick={() => removeCapturedField(row.key)}
                              className="text-[#9D8B83] hover:text-[#352D2A] cursor-pointer"
                              aria-label={tx("Remove {0}", row.label)}
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : todayLog && !earlier ? (
                    <div className="rounded-xl bg-white border border-[#E5EFE0] p-2.5 text-xs text-[#546741] space-y-1">
                      <div>
                        <strong>{tx("Appetite:")}</strong> {todayLog.appetite_status === "unrecorded" ? tx("Not recorded") : todayLog.appetite_status}
                        {todayLog.appetite_details ? ` — ${todayLog.appetite_details}` : ""}
                      </div>
                      <div>
                        <strong>{tx("Stool:")}</strong> {todayLog.stool_status === "unrecorded" ? tx("Not recorded") : todayLog.stool_status}
                        {todayLog.stool_details ? ` — ${todayLog.stool_details}` : ""}
                      </div>
                      <div>
                        <strong>{tx("Mood:")}</strong> {todayLog.mood_status === "unrecorded" ? tx("Not recorded") : todayLog.mood_status}
                        {todayLog.mood_details ? ` — ${todayLog.mood_details}` : ""}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#7B665D] leading-relaxed">
                      {tx("Nothing captured yet. Chat freely or tap") + " "}<strong>{tx("Start today’s check-in")}</strong>{" " + tx("— key details appear here automatically.")}
                    </p>
                  )}

                  {hasSavableDaily && saveError && <p role="alert" className="text-xs text-[#9B4E35]">{tx(saveError)}</p>}
                  {hasSavableDaily && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void saveDailyToBackend()}
                      className="w-full py-2 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {isSaving ? tx("Saving…") : tx("Save to {0}’s record", activePet.name)}
                    </button>
                  )}
                </section>

                {/* 2. Spending Draft Card (On demand) */}
                {spendingDraft && (
                  <section className="rounded-2xl bg-[#FFF7EE] border border-[#F0D4B8] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#352D2A]">{tx("Captured Expense")}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white text-[#DE6A07] border border-[#F0D4B8] font-medium">
                        {spendingSaved ? tx("Saved ✓") : tx("Draft")}
                      </span>
                    </div>
                    <div className="space-y-2 text-xs">
                      <input
                        placeholder={tx("Merchant (optional)")}
                        disabled={spendingSaved || isSaving}
                        value={spendingDraft.merchant}
                        onChange={(e) =>
                          setSpendingDraft((prev) => (prev ? { ...prev, merchant: e.target.value } : prev))
                        }
                        className="w-full rounded-lg border border-[#DECFC7] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                      />
                      <input
                        placeholder={tx("Item or description")}
                        disabled={spendingSaved || isSaving}
                        value={spendingDraft.description}
                        onChange={(e) =>
                          setSpendingDraft((prev) => (prev ? { ...prev, description: e.target.value } : prev))
                        }
                        className="w-full rounded-lg border border-[#DECFC7] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          placeholder={tx("Total CAD")}
                          disabled={spendingSaved || isSaving}
                          value={spendingDraft.amount}
                          onChange={(e) =>
                            setSpendingDraft((prev) => (prev ? { ...prev, amount: e.target.value } : prev))
                          }
                          className="rounded-lg border border-[#DECFC7] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                        />
                        <input
                          type="date"
                          max={localDateString()}
                          disabled={spendingSaved || isSaving}
                          value={spendingDraft.spendDate}
                          onChange={(e) =>
                            setSpendingDraft((prev) => (prev ? { ...prev, spendDate: e.target.value } : prev))
                          }
                          className="rounded-lg border border-[#DECFC7] bg-white px-2 py-1.5 text-xs text-[#352D2A]"
                        />
                      </div>
                      <select
                        disabled={spendingSaved || isSaving}
                        value={spendingDraft.category}
                        onChange={(e) =>
                          setSpendingDraft((prev) =>
                            prev ? { ...prev, category: e.target.value as PetSpendingCategory } : prev,
                          )
                        }
                        className="w-full rounded-lg border border-[#DECFC7] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                      >
                        {spendingCategories.map((c) => (
                          <option key={c.value} value={c.value}>
                            {tx(c.label)}
                          </option>
                        ))}
                      </select>
                      {receiptFile && (
                        <p className="text-[11px] text-[#7B665D] flex items-center gap-1">
                          <Paperclip className="w-3 h-3" aria-hidden="true" />
                          <span className="min-w-0 break-all">{receiptFile.name}</span>
                        </p>
                      )}
                    </div>
                    {!spendingSaved && (
                      <button
                        type="button"
                        disabled={isSaving || isReadingReceipt || receiptConsentOpen}
                        onClick={() => void saveSpendingToBackend()}
                        className="w-full py-2 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {isSaving ? tx("Saving…") : tx("Save spending record")}
                      </button>
                    )}
                  </section>
                )}

                {/* Guided drafts stay in the conversation. */}
                {medicalDraft && !visitStep && (
                  <section className="rounded-2xl bg-[#FFFBEB] border border-[#F3D78B] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#6E470B]">{tx("Medical Visit Note")}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white border border-[#F3D78B] text-[#9A630F] font-semibold">
                        {medicalSaved ? tx("Saved ✓") : tx("Draft")}
                      </span>
                    </div>
                    <div className="space-y-2 text-xs">
                      <input
                        placeholder={tx("Reason for visit (required)")}
                        disabled={medicalSaved}
                        value={medicalDraft.reason}
                        onChange={(e) =>
                          setMedicalDraft((prev) => (prev ? { ...prev, reason: e.target.value } : prev))
                        }
                        className="w-full rounded-lg border border-[#F3D78B] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                      />
                      <input
                        placeholder={tx("Clinic name (optional)")}
                        disabled={medicalSaved}
                        value={medicalDraft.clinic}
                        onChange={(e) =>
                          setMedicalDraft((prev) => (prev ? { ...prev, clinic: e.target.value } : prev))
                        }
                        className="w-full rounded-lg border border-[#F3D78B] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                      />
                      <textarea
                        rows={2}
                        placeholder={tx("Clinic findings / treatment (optional)")}
                        disabled={medicalSaved}
                        value={medicalDraft.findings}
                        onChange={(e) =>
                          setMedicalDraft((prev) => (prev ? { ...prev, findings: e.target.value } : prev))
                        }
                        className="w-full rounded-lg border border-[#F3D78B] bg-white px-2.5 py-1.5 text-xs text-[#352D2A]"
                      />
                      {medicalFiles.length > 0 && (
                        <p className="text-[11px] text-[#7C5A21] flex items-center gap-1">
                          <Paperclip className="w-3 h-3" aria-hidden="true" />
                          <span>{medicalLabels.join(" · ")}</span>
                        </p>
                      )}
                    </div>
                    <p className="text-[11px] text-[#9A630F] leading-4">
                      {tx("Clinic diagnoses and instructions remain attributed to the clinic source documents.")}
                    </p>
                    {!medicalSaved && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void saveMedicalToBackend()}
                        className="w-full py-2 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {isSaving ? tx("Saving…") : tx("Save medical visit summary")}
                      </button>
                    )}
                  </section>
                )}

                {/* 4. Folded Accordions (All Secondary Features On Demand) */}
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#8B6357] px-1">
                    {tx("More for") + " "}{activePet.name}
                  </p>

                  {/* Care History */}
                  <details
                    open={historyOpen}
                    onToggle={(e) => setHistoryOpen((e.currentTarget as HTMLDetailsElement).open)}
                    className="group rounded-2xl border border-[#E5D9D2] bg-white overflow-hidden"
                  >
                    <summary className="px-3.5 py-2.5 text-xs font-semibold text-[#352D2A] flex items-center justify-between cursor-pointer list-none hover:bg-[#FAF7F4]">
                      <span className="flex items-center gap-2">
                        <span>🗓️</span>
                        <span>{tx("Care History & Profiles")}</span>
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#8B6357] group-open:rotate-180 transition-transform" />
                    </summary>
                    <div className="px-3.5 pb-3 pt-2 border-t border-[#F3EAE4] space-y-2 text-xs">
                      <Link
                        to={historyLink}
                        className="flex items-center justify-between py-1 font-semibold text-[#587538] hover:underline"
                      >
                        <span>{tx("Open Care History")}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                      <Link
                        to="/account/pets"
                        className="flex items-center justify-between py-1 font-medium text-[#8B6357] hover:text-[#352D2A]"
                      >
                        <span>{tx("Manage Pet Profiles")}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </details>

                  {/* Spending & Supplies */}
                  <details className="group rounded-2xl border border-[#E5D9D2] bg-white overflow-hidden">
                    <summary className="px-3.5 py-2.5 text-xs font-semibold text-[#352D2A] flex items-center justify-between cursor-pointer list-none hover:bg-[#FAF7F4]">
                      <span className="flex items-center gap-2">
                        <span>🧾</span>
                        <span>{tx("Spending & Supplies")}</span>
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#8B6357] group-open:rotate-180 transition-transform" />
                    </summary>
                    <div className="px-3.5 pb-3 pt-2 border-t border-[#F3EAE4] space-y-2 text-xs">
                      {lowSupplyItems.length > 0 && (
                        <div className="rounded-xl bg-[#FFFDF6] border border-[#E7DDBE] p-2.5 text-[#74664C]">
                          <p className="font-semibold text-[#5D4A2E]">{tx("Supplies running low")}</p>
                          {lowSupplyItems.slice(0, 3).map(item => (
                            <Link key={item.id} to={supplyLink(item, activePetId)}
                              className="mt-1 flex min-h-10 items-center justify-between gap-2 font-semibold underline">
                              <span className="break-all">{item.name} · {item.quantity} {item.unit} · {item.pet_name || tx("Household")}</span>
                              <ArrowRight className="size-4 shrink-0" aria-hidden />
                            </Link>
                          ))}
                        </div>
                      )}
                      <Link
                        to="/account/supplies"
                        className="flex items-center justify-between py-1 font-medium text-[#587538] hover:underline"
                      >
                        <span>{tx("Food & care supplies")}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                      <Link
                        to="/account/expenses"
                        className="flex items-center justify-between py-1 font-medium text-[#8B6357] hover:text-[#352D2A]"
                      >
                        <span>{tx("All pet expenses")}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </details>

                  {/* Grooming */}
                  <details className="group rounded-2xl border border-[#E5D9D2] bg-white overflow-hidden">
                    <summary className="px-3.5 py-2.5 text-xs font-semibold text-[#352D2A] flex items-center justify-between cursor-pointer list-none hover:bg-[#FAF7F4]">
                      <span className="flex items-center gap-2">
                        <span>✂️</span>
                        <span>{tx("Grooming & Coat Care")}</span>
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#8B6357] group-open:rotate-180 transition-transform" />
                    </summary>
                    <div className="px-3.5 pb-3 pt-2 border-t border-[#F3EAE4] space-y-2 text-xs text-[#6B5B53]">
                      {daysSinceGrooming !== null && (
                        <p>
                          {tx("Last recorded grooming:") + " "}<strong>{daysSinceGrooming}{" " + tx("days ago")}</strong>
                          {groomingDue ? (" " + tx("(may be due soon)")) : ""}.
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(previewMode ? "/booking" : quoteLink)}
                        className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-full bg-[#DE6A07] hover:bg-[#C75D05] text-white font-semibold text-xs cursor-pointer"
                      >
                        <span>{tx("Book At-Your-Door Grooming")}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        {!previewMode && <Link to={salonBookingLink} className="font-semibold text-[#356845]">{tx("Book a salon or studio")} →</Link>}
                        <Link to={storeCodeLink} className="font-semibold text-[#8B6357] hover:text-[#352D2A]">
                          {tx("I’m at a salon now →")}
                        </Link>
                        <Link
                          to={groomingHistoryLink}
                          className="font-semibold text-[#587538] hover:underline"
                        >
                          {tx("Past summaries →")}
                        </Link>
                      </div>
                    </div>
                  </details>

                  {/* Updates & Reminders */}
                  <details ref={updatesPanel} className="group rounded-2xl border border-[#E5D9D2] bg-white overflow-hidden">
                    <summary className="px-3.5 py-2.5 text-xs font-semibold text-[#352D2A] flex items-center justify-between cursor-pointer list-none hover:bg-[#FAF7F4]">
                      <span className="flex items-center gap-2">
                        <span>🔔</span>
                        <span>{tx("Updates & Reminders")}</span>
                        {alertCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#FFF5EB] text-[#DE6A07] text-[10px] font-bold">
                            {alertCount}
                          </span>
                        )}
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#8B6357] group-open:rotate-180 transition-transform" />
                    </summary>
                    <div className="px-3.5 pb-3 pt-2 border-t border-[#F3EAE4] space-y-2 text-xs">
                      {todayHasChangeNotice && todayLog && (
                        <div className="p-2.5 rounded-xl bg-[#FFFCF5] border border-[#E9DFC9] text-[#74664C] space-y-1">
                          <div className="font-semibold text-[#5D4A2E]">{tx("Noticed a change today")}</div>
                          {todayLog.appetite_status === "changed" && (
                            <p>{tx("Appetite:") + " "}{todayLog.appetite_details || tx("Changed")}</p>
                          )}
                          {todayLog.stool_status === "changed" && <p>{tx("Stool:") + " "}{todayLog.stool_details || tx("Changed")}</p>}
                          {todayLog.mood_status === "different" && (
                            <p>{tx("Mood:") + " "}{todayLog.mood_details || tx("Different")}</p>
                          )}
                        </div>
                      )}
                      {calendarAlerts.map(item => (
                        <Link key={item.kind + "-" + (item.vet_index ?? item.due)}
                          className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-[#F1F6EB] p-2.5 text-[#546741]"
                          to={"/account/reports?reminders=1&pet_id=" + activePet.id}>
                          <span className="min-w-0 break-words">
                            <span className="font-semibold">{tx(item.label)} · {careDateLabel(item.due)}</span>
                            {item.kind === "grooming_due" && <span className="mt-1 block">{item.note}</span>}
                          </span>
                          <ArrowRight className="size-4 shrink-0" aria-hidden />
                        </Link>
                      ))}
                      {lowSupplyItems.length > 0 && (
                        <Link className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-[#FFFDF6] p-2.5 font-semibold text-[#74664C]"
                          to={lowSupplyItems.length === 1 ? supplyLink(lowSupplyItems[0], activePet.id) : "/account/supplies"}>
                          <span className="min-w-0 break-words">
                            {lowSupplyItems.length === 1 ? (tx("Running low ·") + " ") + lowSupplyItems[0].name
                              : lowSupplyItems.length + (" " + tx("supplies running low"))}
                          </span>
                          <ArrowRight className="size-4 shrink-0" aria-hidden />
                        </Link>
                      )}
                      <Link
                        to="/account/notifications"
                        className="flex items-center justify-between py-1 font-semibold text-[#587538] hover:underline"
                      >
                        <span>{tx("Open all updates & reminders")}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </details>

                  {/* Local Offers */}
                  {!previewMode && (
                    <details className="group rounded-2xl border border-[#E5D9D2] bg-white overflow-hidden">
                      <summary className="px-3.5 py-2.5 text-xs font-semibold text-[#352D2A] flex items-center justify-between cursor-pointer list-none hover:bg-[#FAF7F4]">
                        <span className="flex items-center gap-2">
                          <span>🎁</span>
                          <span>{tx("Local Offers for") + " "}{activePet.name}</span>
                        </span>
                        <ChevronDown className="w-4 h-4 text-[#8B6357] group-open:rotate-180 transition-transform" />
                      </summary>
                      <div className="px-3.5 pb-3 pt-2 border-t border-[#F3EAE4] space-y-2 text-xs">
                        {picks.notice && <div role="status" className="text-[#315B42]">
                          {picks.notice === "save" ? <>{tx("Link saved to") + " "}<Link className="underline" to="/account/offers?view=coupons">{tx("My Coupons")}</Link>.</>
                            : picks.notice === "hide" ? tx("Hidden from your recommendations.")
                            : tx("Couldn’t update your picks. Please try again.")}
                        </div>}
                        {picks.failed ? (
                          <p role="alert">{tx("Couldn’t load local picks.") + " "}<button type="button" onClick={picks.refresh} className="font-semibold underline">{tx("Try again")}</button></p>
                        ) : picks.cards.length ? picks.cards.map(card => {
                          if ("offer" in card) return <CompanionOfferCard key={card.key} offer={card.offer} petId={activePet.id} enabled={!reviewDay} />;
                          const { listing } = card;
                          const event = listing.kind === "activity";
                          const date = event ? listing.starts_at : listing.visible_until ?? listing.ends_at;
                          return <article key={card.key} className="rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] p-3 text-[#315B42] [overflow-wrap:anywhere]">
                            <p className="text-[11px] font-semibold">{event ? tx("Local activity") : tx("Shopping deal")} · {listing.source_name}</p>
                            <h3 className="my-1 font-bold">{listing.title}</h3>
                            {listing.value_label && <p>{listing.value_label}</p>}
                            {date && <p className="mt-1 text-[11px]">{event ? tx("Starts") : tx("Check price by")}{" "}
                              <time dateTime={date}>{new Date(date).toLocaleString("en-CA", {
                                month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                                timeZone: "America/Vancouver", timeZoneName: "short",
                              })}</time>
                            </p>}
                            <a href={listing.action_url} target="_blank" rel="noopener noreferrer"
                              className="inline-block py-2 font-bold underline underline-offset-2">
                              {event ? tx("View event") : tx("View deal")}{" " + tx("at") + " "}{listing.source_name}
                            </a>
                            <div className="flex flex-wrap gap-x-3 font-semibold">
                              <button type="button" disabled={picks.busy} className="rounded-lg bg-[#EAF4EA] p-2" onClick={() => void picks.respond(card.key, "save")}>{tx("Save to My Coupons")}</button>
                              <button type="button" disabled={picks.busy} className="py-2" onClick={() => void picks.respond(card.key, "hide")}>{tx("Not interested")}</button>
                            </div>
                          </article>;
                        }) : (
                          <p className="text-[#7B665D]">
                            {picks.loading
                              ? tx("Looking for local matches…")
                              : tx("No new picks for this pet right now.")}
                          </p>
                        )}
                        <Link
                          to={`/account/offers?view=discover&pet_id=${activePet.id}`}
                          className="flex items-center justify-between pt-1 font-semibold text-[#587538] hover:underline"
                        >
                          <span>{tx("See all local offers")}</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </details>
                  )}

                  {/* Care Focus Preferences (Real backend save) */}
                  <details className="group rounded-2xl border border-[#E5D9D2] bg-white overflow-hidden">
                    <summary className="px-3.5 py-2.5 text-xs font-semibold text-[#352D2A] flex items-center justify-between cursor-pointer list-none hover:bg-[#FAF7F4]">
                      <span className="flex items-center gap-2">
                        <span>⚙️</span>
                        <span>{tx("Care Focus Settings")}</span>
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#8B6357] group-open:rotate-180 transition-transform" />
                    </summary>
                    <div className="px-3.5 pb-3 pt-2 border-t border-[#F3EAE4] space-y-2.5 text-xs">
                      <p className="text-[#7B665D]">
                        {tx("Saved per pet · never used for offers or sent with free-form AI chat.")}
                      </p>
                      {focus.error && <p role="alert" className="text-[#9B4E35]">{tx(focus.error)}</p>}
                      {focus.retry && (
                        <button type="button" onClick={focus.retry} className="font-semibold text-[#45632C] underline py-2">
                          {tx("Retry loading")}
                        </button>
                      )}
                      {focus.conflict && (
                        <section role="alert" className="space-y-2 rounded-xl bg-[#F1F6EB] p-3 text-[#315B42]">
                          <p className="font-semibold">{tx("Care focus changed since you opened it.")}</p>
                          <p>{tx("Saved for") + " "}{activePet.name}</p>
                          <p>{careGoalOptions.filter(goal => focus.conflict?.goal_keys.includes(goal.id))
                            .map(goal => goal.label).join(", ") || tx("No focus areas")}</p>
                          <p className="whitespace-pre-wrap break-words">{focus.conflict.notes || tx("No note")}</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className="font-semibold underline py-2" onClick={focus.useSaved}>{tx("Use saved version")}</button>
                            <button type="button" className="font-semibold underline py-2" onClick={focus.keepDraft}>{tx("Keep editing my draft")}</button>
                          </div>
                          <p className="font-semibold">{tx("Your draft")}</p>
                        </section>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {careGoalOptions.map((goal) => {
                          const selected = focus.keys.includes(goal.id);
                          return (
                            <button
                              key={goal.id}
                              type="button"
                              disabled={focus.locked}
                              aria-pressed={selected}
                              onClick={() => focus.toggle(goal.id)}
                              className={`px-2.5 py-1 rounded-full border cursor-pointer disabled:opacity-60 ${
                                selected
                                  ? "border-[#94B46E] bg-[#F1F6EB] text-[#587538] font-semibold"
                                  : "border-[#DECFC7] bg-white text-[#7B665D]"
                              }`}
                            >
                              {selected ? "✓ " : "+ "}
                              {tx(goal.label)}
                            </button>
                          );
                        })}
                      </div>
                      <textarea
                        rows={2}
                        maxLength={600}
                        disabled={focus.locked}
                        aria-label={tx("Care focus note")}
                        value={focus.notes}
                        onChange={(e) => focus.edit(e.target.value)}
                        placeholder={tx("Optional focus note (e.g. steadier walking routine)…")}
                        className="w-full rounded-xl border border-[#DECFC7] bg-[#FAF7F4] px-2.5 py-1.5 text-xs text-[#352D2A]"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#587538]" role="status">
                          {focus.loading ? tx("Loading…") : tx(focus.notice)}
                        </span>
                        {!previewMode && (
                          <button
                            type="button"
                            disabled={focus.locked || !focus.changed}
                            onClick={focus.save}
                            className="px-3.5 py-1.5 rounded-full bg-[#587538] hover:bg-[#47602C] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                          >
                            {focus.saving ? tx("Saving…") : tx("Save focus")}
                          </button>
                        )}
                      </div>
                    </div>
                  </details>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
