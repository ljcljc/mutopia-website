import { useSiteText, uiText } from "@/i18n/language";
import { usePartnerOffers } from "@/modules/partner/usePartnerOffers";
import BoostHistory from "@/modules/partner/BoostHistory";
import { OfferResults, PromotionSummary } from "@/modules/partner/PromotionResults";
import { useSalonRecords } from "./useSalonRecords";
import { SalonReport } from "./SalonReport";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Copy, Gift, Megaphone, PawPrint, Plus, Search, Store, Users, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuthStore } from "@/components/auth/authStore";
import { LoginModal } from "@/components/auth/LoginModal";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { changePartnerOfferStatus, createPartnerOffer, getMyPartnerProfile, getPartnerBoostBalance, getPartnerOffers, updatePartnerOffer, uploadPartnerOfferImage, type LocalOfferOut, type PartnerBoostBalanceOut, type PartnerOfferCreateIn, type PartnerProfileOut, type PartnerWorkspaceOut } from "@/lib/api";
import OfferAudienceFields from "@/modules/partner/OfferAudienceFields";
import PartnerBoostPurchasePanel from "@/modules/partner/PartnerBoostPurchasePanel";
import PartnerCouponCheckout from "./PartnerCouponCheckout";
import PartnerReferralProgress from "@/modules/partner/PartnerReferralProgress";

type Tab = "pets" | "visits" | "offers" | "credits";
const partnerTypeLabels: Record<PartnerProfileOut["partner_type"], string> = {
  salon: "In-store grooming salon",
  independent_groomer: "Independent at-your-door groomer",
  veterinary: "Veterinary clinic",
  daycare: "Daycare",
  boarding: "Boarding",
  training: "Training",
  pet_retail: "Pet retail",
  activity: "Pet activities & events",
  other_service: "Other pet service",
};
const defaultOfferCategory: Record<PartnerProfileOut["partner_type"], string> = {
  salon: "grooming",
  independent_groomer: "grooming",
  veterinary: "medical",
  daycare: "daycare_training",
  boarding: "daycare_training",
  training: "daycare_training",
  pet_retail: "food",
  activity: "activity",
  other_service: "service",
};
const tabItems: Array<{ id: Tab; title: string; short: string; icon: typeof PawPrint }> = [
  { id: "pets", title: "Pets & owners", short: "Pets", icon: PawPrint },
  { id: "visits", title: "Grooming records", short: "Visits", icon: Users },
  { id: "offers", title: "Promotions", short: "Promos", icon: Megaphone },
  { id: "credits", title: "Boost Credits", short: "Ad credits", icon: Gift },
];

function localDateTime(value: string) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function localDateTimeInput(value: string | null) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

type SharedCareNotesOut = NonNullable<PartnerWorkspaceOut["customers"][number]["pets"][number]["medical_history"]>;

function SharedCareNotes({ notes }: { notes: SharedCareNotesOut | null }) {
  const tx = useSiteText();
  if (!notes) return null;
  const medicationEntries = Object.entries(notes.current_medications);
  const hasProfileNotes = medicationEntries.length + notes.allergies.length + notes.conditions.length + notes.surgery_history.length > 0 || Boolean(notes.care_restrictions);
  return <section className="mt-3 rounded-lg border border-[#DCE9DC] bg-white p-3" aria-label={tx("Owner-shared care notes")}>
    <div className="flex items-center justify-between gap-2"><h4 className="text-[11px] font-bold uppercase tracking-wide text-[#416B4A]">{tx("Owner-shared care notes")}</h4><span className="text-[9px] font-semibold text-[#718174]">{tx("Owner-controlled access")}</span></div>
    {hasProfileNotes ? <div className="mt-2 space-y-2 text-[11px] leading-5 text-[#526B57]">
      {medicationEntries.map(([kind, value]) => <p key={kind}><strong>{kind === "oral" ? tx("Oral medication") : tx("Topical medication")}:</strong> {value}</p>)}
      {notes.allergies.length > 0 && <p><strong>{tx("Allergies:")}</strong> {notes.allergies.join(", ")}</p>}
      {notes.conditions.length > 0 && <p><strong>{tx("Known conditions:")}</strong> {notes.conditions.join(", ")}</p>}
      {notes.surgery_history.length > 0 && <p><strong>{tx("Surgery history:")}</strong> {notes.surgery_history.join(", ")}</p>}
      {notes.care_restrictions && <p><strong>{tx("Care restrictions:")}</strong> {notes.care_restrictions}</p>}
    </div> : <p className="mt-2 text-[11px] text-[#718174]">{tx("No current care profile notes were shared.")}</p>}
    {notes.medical_visits.length > 0 && <div className="mt-3 border-t border-[#E7EEE7] pt-2"><p className="mb-2 text-[10px] font-bold text-[#58715D]">{tx("Medical visit notes")}</p><div className="space-y-2">{notes.medical_visits.map((visit, index) => <div key={`${visit.visit_date}-${index}`} className="rounded-md bg-[#F7FBF7] p-2 text-[10px] leading-4 text-[#526B57]"><p className="font-semibold">{visit.visit_date} · {visit.reason}</p>{visit.observed_signs && <p className="mt-1"><strong>{tx("Observed:")}</strong> {visit.observed_signs}</p>}{visit.clinic_findings && <p><strong>{tx("Findings:")}</strong> {visit.clinic_findings}</p>}{visit.treatment && <p><strong>{tx("Treatment:")}</strong> {visit.treatment}</p>}{visit.follow_up && <p><strong>{tx("Follow-up:")}</strong> {visit.follow_up}</p>}</div>)}</div></div>}
    <p className="mt-2 text-[9px] leading-4 text-[#879488]">{tx("Medical attachments and the separate cost field are excluded. Contact the owner with questions.")}</p>
  </section>;
}

export default function PartnerWorkspace() {
  const tx = useSiteText();
  const account = useAuthStore((state) =>
    state.isResolvingUserInfo ? null : state.userInfo?.id || state.userInfo?.email
  );
  if (account === null) {
    return <p role="status" className="p-6 text-sm text-[#526B57]">{tx("Checking your sign-in…")}</p>;
  }
  if (!account) {
    return (
      <AccountContentContainer className="px-5 py-8 sm:px-6">
        <h1 className="font-comfortaa text-2xl font-bold text-[#315B42]">{tx("Partner workspace")}</h1>
        <p className="my-4 text-sm text-[#526B57]">{tx("Sign in with the account that manages your business.")}</p>
        <LoginModal>
          <button type="button" className="min-h-11 rounded-lg bg-[#3F7652] px-5 text-sm font-bold text-white">
            {tx("Sign in")}
          </button>
        </LoginModal>
      </AccountContentContainer>
    );
  }
  // A session can change without navigating. Discard the whole previous
  // workspace, including portal dialogs, drafts and outstanding reads.
  return <AccountWorkspace key={account} />;
}

function AccountWorkspace() {
  const tx = useSiteText();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const reportParam = Number(searchParams.get("visit_id"));
  const focusId = requestedTab === "visits" && Number.isSafeInteger(reportParam) && reportParam > 0 ? reportParam : undefined;
  const sectionStart = useRef<HTMLDivElement>(null);
  const showTab = (next: Tab) => {
    // On small screens the tab bar stays in view even at the end of a long form.
    // Move to the new section, keeping alerts below the sticky header visible.
    if (window.matchMedia?.("(max-width: 1023px)").matches) {
      sectionStart.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
    }
    setSearchParams({ tab: next }, { replace: true });
  };
  const [profile, setProfile] = useState<PartnerProfileOut | null>(null);
  const [boost, setBoost] = useState<PartnerBoostBalanceOut | null>(null);
  const [search, setSearch] = useState("");
  const searchField = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { offers, replaceOffers, setOffers, olderOffers, couponTools, refreshRedemptionMetrics } =
    usePartnerOffers(profile?.id, setBoost, setError);
  const [notice, setNotice] = useState("");
  const [offerTitle, setOfferTitle] = useState("");
  const [discount, setDiscount] = useState("");
  const [offerDescription, setOfferDescription] = useState("");
  const [offerRegion, setOfferRegion] = useState("Metro Vancouver");
  const [offerCategory, setOfferCategory] = useState("grooming");
  const [offerPetType, setOfferPetType] = useState("all");
  const [offerPetBreeds, setOfferPetBreeds] = useState<string[]>([]);
  const [offerPetSizes, setOfferPetSizes] = useState<string[]>([]);
  const [offerPetLifeStages, setOfferPetLifeStages] = useState<string[]>([]);
  const [offerPointsCost, setOfferPointsCost] = useState("0");
  const [offerMinimumSpend, setOfferMinimumSpend] = useState("");
  const [offerClaimLimit, setOfferClaimLimit] = useState("");
  // Keep the exact revision the form was opened from, even if the list refreshes.
  const [editingOffer, setEditingOffer] = useState<Pick<LocalOfferOut, "id" | "updated_at"> | null>(null);
  const [promoted, setPromoted] = useState(false);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const isSalonPartner = profile?.partner_type === "salon";
  const tab: Tab = requestedTab === "credits" || requestedTab === "offers"
    ? requestedTab
    : isSalonPartner ? (requestedTab === "visits" ? "visits" : "pets") : "offers";

  const [profileAttempt, setProfileAttempt] = useState(0);
  const [toolsAttempt, setToolsAttempt] = useState(0);
  const [toolsState, setToolsState] = useState<"loading" | "error" | "offers" | "credits">("loading");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getMyPartnerProfile().then(result => {
      if (!active) return;
      setProfile(result);
      setOfferCategory(defaultOfferCategory[result.partner_type]);
    }).catch(cause => {
      if (!active) return;
      setProfile(null);
      setError(cause instanceof Error ? cause.message : uiText("Could not load the partner workspace."));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [profileAttempt]);

  // A slow or unavailable marketing service must not block salon handoffs.
  useEffect(() => {
    setToolsState("loading");
    if (!profile || (tab !== "offers" && tab !== "credits")) return;
    let active = true;
    Promise.all([
      tab === "offers" ? getPartnerOffers() : null,
      getPartnerBoostBalance(),
    ]).then(([result, balance]) => {
      if (!active) return;
      if (result) replaceOffers(result);
      setBoost(balance);
      setToolsState(tab);
    }).catch(() => { if (active) setToolsState("error"); });
    return () => { active = false; };
  }, [profile, tab, toolsAttempt, replaceOffers]);

  const { workspace, sharing, reportRows, loadMoreReports, refreshRecords, loadingRecords, loadingMore, recordsError } =
    useSalonRecords(isSalonPartner ? profile.id : undefined, tab, search, focusId);

  const saveOffer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice("");
    setSaving(true);
    setError("");
    try {
      const payload: PartnerOfferCreateIn = {
        title: offerTitle.trim(),
        description: offerDescription.trim(),
        category: offerCategory,
        discount_label: discount.trim(),
        points_cost: Math.max(0, Math.floor(Number(offerPointsCost) || 0)),
        minimum_spend: offerMinimumSpend.trim() ? Number(offerMinimumSpend) : null,
        region: offerRegion.trim(),
        pet_types: offerPetType === "all" ? [] : [offerPetType],
        pet_breeds: offerPetBreeds,
        pet_sizes: offerPetSizes,
        pet_life_stages: offerPetLifeStages,
        claim_limit: offerClaimLimit.trim() ? Math.floor(Number(offerClaimLimit)) : null,
        starts_at: localDateTime(startsAt),
        ends_at: localDateTime(endsAt),
        status: "live",
        promoted,
      };
      const offer = editingOffer ? await updatePartnerOffer(editingOffer, payload) : await createPartnerOffer(payload);
      setOffers((current) => editingOffer ? current.map((item) => item.id === offer.id ? offer : item) : [offer, ...current]);
      setOfferTitle(""); setDiscount(""); setOfferDescription(""); setOfferPointsCost("0"); setOfferMinimumSpend(""); setOfferPetType("all"); setOfferPetBreeds([]); setOfferPetSizes([]); setOfferPetLifeStages([]);
      setOfferClaimLimit("");
      setEditingOffer(null);
      setNotice(offer.status === "pending_review" ? tx("Offer submitted for review. It will appear in Local Offers after approval.") : editingOffer ? tx("Offer updated.") : tx("Your offer was saved."));
      const credits = await getPartnerBoostBalance();
      setBoost(credits);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : tx("Could not publish this offer."));
    } finally { setSaving(false); }
  };

  const editOffer = (offer: LocalOfferOut) => {
    setEditingOffer({ id: offer.id, updated_at: offer.updated_at });
    setOfferTitle(offer.title);
    setDiscount(offer.discount_label);
    setOfferDescription(offer.description);
    setOfferCategory(offer.category);
    setOfferRegion(offer.region);
    setOfferPetType(offer.pet_types.length === 1 ? offer.pet_types[0] : "all");
    setOfferPetBreeds(offer.pet_breeds);
    setOfferPetSizes(offer.pet_sizes);
    setOfferPetLifeStages(offer.pet_life_stages);
    setOfferPointsCost(String(offer.points_cost));
    setOfferMinimumSpend(offer.minimum_spend ?? "");
    setOfferClaimLimit(offer.claim_limit == null ? "" : String(offer.claim_limit));
    setPromoted(offer.promoted);
    setStartsAt(localDateTimeInput(offer.starts_at));
    setEndsAt(localDateTimeInput(offer.ends_at));
    setError("");
    setNotice(tx("Editing this offer. Changes to a live offer must be reviewed before they appear to customers."));
  };

  const cancelOfferEdit = () => {
    setEditingOffer(null);
    setOfferTitle(""); setDiscount(""); setOfferDescription(""); setOfferPointsCost("0"); setOfferMinimumSpend(""); setOfferClaimLimit("");
    setOfferRegion("Metro Vancouver"); setOfferCategory("grooming"); setOfferPetType("all"); setOfferPetBreeds([]); setOfferPetSizes([]); setOfferPetLifeStages([]);
    setStartsAt(""); setEndsAt(""); setPromoted(false); setNotice("");
  };

  const uploadOfferImage = async (offer: LocalOfferOut, input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setNotice("");
    setSaving(true); setError("");
    try {
      const updated = await uploadPartnerOfferImage(offer, file);
      setOffers((current) => current.map((offer) => offer.id === updated.id ? updated : offer));
      setNotice(updated.status === "pending_review" ? tx("Image updated; the offer was sent for review.") : tx("Offer image updated."));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : tx("Could not upload the offer image."));
    } finally { setSaving(false); }
  };

  const toggleOffer = async (offer: LocalOfferOut) => {
    setNotice("");
    setSaving(true); setError("");
    try {
      const nextStatus = offer.status === "live" ? "paused" : "live";
      const updated = await changePartnerOfferStatus(offer, nextStatus);
      setOffers((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(nextStatus === "paused" ? tx("Offer paused.") : updated.status === "pending_review" ? tx("Offer resubmitted for review.") : tx("Offer is live again."));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : tx("Could not update this offer."));
    } finally { setSaving(false); }
  };

  const copyInvite = async (target: "pet-parent" | "partner") => {
    if (!profile?.invite_code) return;
    const invitation = target === "partner"
      ? `${window.location.origin}/partner/join?partner_invite_code=${encodeURIComponent(profile.invite_code)}`
      : `${window.location.origin}/?partner_invite_code=${encodeURIComponent(profile.invite_code)}`;
    try {
      await navigator.clipboard.writeText(invitation);
      setNotice(target === "partner" ? tx("Partner invite link copied.") : tx("Pet-parent invite link copied."));
    } catch {
      setNotice(tx("Partner invite code: {0}", profile.invite_code));
    }
  };


  return (
    <div className="pet-care-theme min-h-full w-full [overflow-wrap:anywhere]">
      <AccountContentContainer className="px-5 pb-10 pt-6 sm:px-6">
        <header className="mb-3 flex flex-wrap items-start justify-between gap-3 lg:mb-6">
          <div><p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[.13em] text-[#4E8060]"><Store className="size-4" /> {profile ? tx(partnerTypeLabels[profile.partner_type]) : tx("Partner workspace")}</p><h1 className="font-comfortaa text-2xl font-bold text-[#315B42] sm:text-3xl">{profile?.business_name || tx("Your partner account")}</h1><p className="mt-2 text-sm leading-6 text-[#66796A]">{isSalonPartner ? tx("Pet profiles, grooming handoff records and local offers are managed in this salon workspace.") : tx("Publish local offers and use Partner Boost Credits to reach nearby pet families.")}</p>{isSalonPartner && <p className="mt-2 max-w-3xl text-xs leading-5 text-[#718174]">{tx("To record a visit, ask the pet parent to open their pet handoff QR and scan it with this device. Signed-in salon accounts link the report to this workspace automatically.")}</p>}</div>
          <div className="flex flex-wrap gap-2"><Link to="/account/dashboard" className="inline-flex items-center gap-2 rounded-lg border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-bold text-[#3F7652]">{tx("Pet-parent account")}</Link>{profile && profile.partner_type !== "independent_groomer" && <Link to={`/partner/setup?partner_type=${profile.partner_type}`} className="inline-flex items-center gap-2 rounded-lg border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-bold text-[#3F7652]">{tx("Edit business profile")}</Link>}</div>
        </header>
        {isSalonPartner && <nav className="mb-3 flex flex-wrap gap-x-4 text-sm font-bold text-[#356845] [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center">
          <Link to="/grooming/requests?tab=inbox">{tx("Appointment requests")}</Link>
          <Link to="/grooming/requests?tab=rates">{tx("Salon, studio & at-your-door settings")}</Link>
        </nav>}
        <div ref={sectionStart} />
        {notice && <p role="status" className="mb-4 rounded-lg bg-[#F1F8F1] px-4 py-3 text-sm text-[#416B4A]">{tx(notice)}</p>}
        {error && <div className="mb-4 rounded-lg bg-[#FFF5F1] px-4 py-3 text-sm text-[#9B4E35]"><p role="alert">{tx(error)}</p>{error.toLowerCase().includes("partner profile") && <Link to="/partner/join" className="mt-2 inline-flex font-bold text-[#3F7652]">{tx("Set up a partner account") + " "}<ArrowRight className="ml-1 size-4" /></Link>}</div>}
        {profile && (
          <nav
            className="fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t border-[#E3ECE3] bg-white px-1 pt-1 pb-[calc(4px+env(safe-area-inset-bottom))] shadow-[0_-4px_14px_#315B420D] lg:static lg:mb-5 lg:flex-wrap lg:gap-2 lg:border-t-0 lg:border-b lg:bg-transparent lg:px-0 lg:pt-0 lg:pb-2 lg:shadow-none"
            aria-label={tx("Partner workspace sections")}
          >
            {tabItems.filter(({ id }) => isSalonPartner || id === "offers" || id === "credits")
              .map(({ id, title, short, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => showTab(id)}
                  aria-label={tx(title)}
                  aria-pressed={tab === id}
                  className={`inline-flex min-h-14 min-w-0 flex-1 touch-manipulation flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-1 text-xs font-semibold lg:min-h-11 lg:flex-none lg:flex-row lg:gap-2 lg:px-3 lg:py-2.5 lg:text-sm ${tab === id ? "bg-[#EAF4EA] text-[#315B42]" : "text-[#526B57] hover:bg-[#F7FBF7]"}`}
                >
                  <Icon className="size-5 shrink-0 lg:size-4" aria-hidden="true" />
                  <span className="lg:hidden">{tx(short)}</span>
                  <span className="hidden lg:inline">{tx(title)}</span>
                </button>
              ))}
          </nav>
        )}
        {loading ? <p className="rounded-xl bg-white p-8 text-center text-sm text-[#718174]">{tx("Loading your workspace…")}</p> : <>
          {isSalonPartner && tab === "pets" && (
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <div className="min-w-0 max-w-md flex-1 basis-64">
                <label htmlFor="salon-record-search" className="mb-1.5 block text-sm font-semibold text-[#315B42]">
                  {tx("Search a pet, owner or email")}
                </label>
                <div className="relative">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7A9080]" />
                  <input
                    id="salon-record-search"
                    ref={searchField}
                    type="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
                    }}
                    placeholder={tx("Search")}
                    className="h-12 w-full rounded-lg border border-[#D8E8D9] bg-white pl-9 pr-12 text-base lg:text-sm [&::-webkit-search-cancel-button]:hidden"
                  />
                  {search && (
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 flex size-12 items-center justify-center rounded-lg text-[#315B42] hover:bg-[#EAF4EA]"
                      aria-label={tx("Clear search")}
                      onClick={() => {
                        setSearch("");
                        searchField.current?.focus();
                      }}
                    >
                      <X className="size-5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              <button type="button" disabled={loadingRecords} onClick={refreshRecords}
                className="min-h-12 rounded-lg border border-[#CFE0D0] bg-white px-3 text-sm font-bold text-[#315B42] disabled:opacity-60">
                {tx("Refresh records")}
              </button>
            </div>
          )}
          {isSalonPartner && (tab === "pets" || tab === "visits") && (
            loadingRecords ? <p role="status" className="py-5 text-sm text-[#526B57]">{tx("Loading salon records…")}</p>
              : recordsError && <div role="alert" className="mb-4 rounded-lg bg-[#FFF5F1] px-4 py-3 text-sm text-[#9B4E35]">
                {recordsError} <button type="button" className="font-bold underline" onClick={workspace ? loadMoreReports : refreshRecords}>
                  {tx("Retry records")}
                </button>
              </div>
          )}

          {isSalonPartner && tab === "pets" && workspace && sharing !== "ready" && (
            <p className="mb-4 rounded-lg bg-[#F1F8F1] px-4 py-3 text-sm text-[#416B4A]" role="status">
              {sharing === "checking" ? tx("Checking owner permissions…") : tx("We couldn’t verify sharing. Care notes are hidden. Refresh records when connected.")}
            </p>
          )}
          {isSalonPartner && tab === "pets" && workspace && <section className="space-y-4">
            {workspace.customers.length ? workspace.customers.map((customer) => <article key={customer.owner_id} className="rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 [overflow-wrap:anywhere]"><h2 className="font-comfortaa text-base font-bold text-[#315B42]">{customer.owner_name}</h2><p className="mt-1 text-xs text-[#718174]">{customer.owner_email}</p></div><span className="rounded-full bg-[#F1F8F1] px-3 py-1 text-[10px] font-bold text-[#58715D]">{customer.pets.length}{" " + tx("pets shared with your salon")}</span></div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">{customer.pets.map((pet) => <div key={pet.id} className="min-w-0 [overflow-wrap:anywhere] rounded-xl border border-[#E7EEE7] bg-[#FBFDFB] p-4">
                <div className="flex items-start justify-between gap-2"><h3 className="font-comfortaa text-sm font-bold text-[#315B42]">{pet.name}</h3><span className="text-[10px] text-[#718174]">{pet.breed || pet.pet_type}</span></div>
                <p className="mt-1 text-xs text-[#718174]">{pet.gender}{pet.birthday ? (" " + tx("· Born {0}", pet.birthday)) : ""}{pet.weight_value ? ` · ${pet.weight_value} ${pet.weight_unit}` : ""}</p>
                <p className="mt-3 text-xs font-semibold text-[#45634D]">{pet.visits.length}{" " + tx("grooming") + " "}{pet.visits.length === 1 ? tx("record") : tx("records")}</p>
                {pet.visits.map((visit) => (
                  <button type="button" key={visit.id} className="mt-2 block text-left text-xs font-semibold leading-6 text-[#315B42] underline" onClick={() => {
                    setSearchParams({ tab: "visits", visit_id: String(visit.id) }, { replace: true });
                  }}>{tx("View") + " "}{visit.visit_date}{" " + tx("report ·") + " "}{visit.analysis_status === "succeeded" ? tx("AI summary ready") : tx("Report submitted")}</button>
                ))}
                {sharing === "ready" && <SharedCareNotes notes={pet.medical_history} />}
              </div>)}</div>
            </article>) : <div className="rounded-2xl border border-dashed border-[#CFE0D0] bg-white p-8 text-center"><PawPrint className="mx-auto size-7 text-[#6B9573]" /><h2 className="mt-3 font-comfortaa font-bold text-[#315B42]">{search.trim() ? tx("No matching pets or owners") : tx("No grooming customers yet")}</h2><p className="mt-2 text-sm text-[#718174]">{search.trim() ? tx("Try a different name or email.") : tx("Reports linked to your salon will create pet profiles here.")}</p></div>}
          </section>}

          {isSalonPartner && tab === "visits" && workspace && (
            <section className="space-y-3">
              {focusId && <button type="button" onClick={() => showTab("visits")} className="text-sm font-bold text-[#315B42] underline">{tx("All grooming records")}</button>}
              {reportRows.length ? reportRows.map(({ customer, pet, visit }) => (
                <SalonReport onRefresh={refreshRecords} key={visit.id} customer={customer} pet={pet} visit={visit} />
              )) : <p className="rounded-xl bg-white p-8 text-center text-sm text-[#526B57]">{focusId ? tx("This report is unavailable in this salon account.") : tx("Submitted grooming reports will appear here.")}</p>}
            </section>
          )}
          {isSalonPartner && (tab === "pets" || tab === "visits") && !focusId && !recordsError && workspace?.has_more && <div className="mt-4 flex justify-center"><button type="button" onClick={() => void loadMoreReports()} disabled={loadingMore} className="rounded-lg border border-[#CFE0D0] bg-white px-4 py-2.5 text-sm font-bold text-[#3F7652] disabled:opacity-60">{loadingMore ? tx("Loading…") : tx("Load more records ({0} remaining)", Math.max(0, workspace.total_reports - reportRows.length))}</button></div>}

          {!profile && <button type="button" className="text-sm font-bold text-[#315B42] underline"
            onClick={() => setProfileAttempt(value => value + 1)}>{tx("Retry workspace")}</button>}
          {profile && (tab === "offers" || tab === "credits") && toolsState !== tab && (
            toolsState === "error"
              ? <p role="alert" className="py-5 text-sm text-[#9B4E35]">
                  {tx("Couldn’t load") + " "}{tab === "offers" ? tx("promotions") : tx("credits")}.{" "}
                  <button type="button" className="font-semibold underline"
                    onClick={() => setToolsAttempt(value => value + 1)}>{tx("Retry")}</button>
                </p>
              : <p role="status" className="py-5 text-sm text-[#526B57]">{tx("Loading") + " "}{tab === "offers" ? tx("promotions") : tx("credits")}…</p>
          )}
          {profile && tab === "offers" && toolsState === tab && <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"><form onSubmit={(event) => void saveOffer(event)} className="space-y-3 rounded-2xl border border-[#D8E8D9] bg-white p-4 sm:p-5"><div><h2 className="font-comfortaa text-lg font-bold text-[#315B42]">{editingOffer ? tx("Edit local offer") : tx("Publish a local offer")}</h2><p className="mt-1 text-xs leading-5 text-[#718174]">{tx("Choose the service, item or pet type this offer suits. Health history is not used for targeting.")}</p></div><label className="block text-xs font-semibold text-[#58715D]">{tx("Offer title")}<input required maxLength={120} value={offerTitle} onChange={(event) => setOfferTitle(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-[#58715D]">{tx("Discount or offer")}<input required maxLength={80} value={discount} onChange={(event) => setDiscount(event.target.value)} placeholder={tx("$5 off or 10% off")} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label><label className="block text-xs font-semibold text-[#58715D]">{tx("Category")}<select value={offerCategory} onChange={(event) => setOfferCategory(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal"><option value="grooming">{tx("Grooming service")}</option><option value="medical">{tx("Veterinary & medical")}</option><option value="daycare_training">{tx("Daycare, boarding & training")}</option><option value="food">{tx("Food & treats")}</option><option value="supplies">{tx("Supplies")}</option><option value="activity">{tx("Event or activity")}</option><option value="service">{tx("Other service")}</option></select></label><div className="sm:col-span-2"><OfferAudienceFields petType={offerPetType} onPetTypeChange={(value) => { setOfferPetType(value); setOfferPetBreeds([]); if (value === "other") setOfferPetSizes([]); }} breeds={offerPetBreeds} onBreedsChange={setOfferPetBreeds} sizes={offerPetSizes} onSizesChange={setOfferPetSizes} lifeStages={offerPetLifeStages} onLifeStagesChange={setOfferPetLifeStages} /></div><label className="block text-xs font-semibold text-[#58715D]">{tx("Local area")}<input maxLength={120} value={offerRegion} onChange={(event) => setOfferRegion(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label><label className="block text-xs font-semibold text-[#58715D]">{tx("Paw Points to redeem")}<input type="number" min="0" step="1" value={offerPointsCost} onChange={(event) => setOfferPointsCost(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /><span className="mt-1 block font-normal leading-5 text-[#718174]">{tx("Set 0 for a free coupon; a positive number is deducted from the customer's Paw Points when claimed.")}</span></label></div><label className="block text-xs font-semibold text-[#58715D]">{tx("Claim limit (optional)")}<input type="number" min="1" max="1000000" value={offerClaimLimit} onChange={(event) => setOfferClaimLimit(event.target.value)} placeholder={tx("Unlimited")} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label><label className="block text-xs font-semibold text-[#58715D]">{tx("Minimum spend")}<input type="number" min="0" step="0.01" value={offerMinimumSpend} onChange={(event) => setOfferMinimumSpend(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label><label className="block text-xs font-semibold text-[#58715D]">{tx("Offer details")}<textarea rows={3} maxLength={4000} value={offerDescription} onChange={(event) => setOfferDescription(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-[#58715D]">{tx("Starts")}<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label><label className="block text-xs font-semibold text-[#58715D]">{tx("Ends")}<input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="mt-1 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 text-sm font-normal" /></label></div><label className="flex items-start gap-2 rounded-lg bg-[#F7FBF7] p-3 text-xs leading-5 text-[#526B57]"><input type="checkbox" checked={promoted} onChange={(event) => setPromoted(event.target.checked)} className="mt-0.5" />{tx("Promote this offer using Boost Credits (")}{boost?.balance ?? 0}{" " + tx("available)")}</label><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"><Plus className="size-4" />{saving ? tx("Saving…") : editingOffer ? tx("Save changes") : tx("Publish offer")}</button>{editingOffer && <button type="button" onClick={cancelOfferEdit} className="ml-2 rounded-lg border border-[#D8E8D9] px-4 py-2.5 text-sm font-bold text-[#58715D]">{tx("Cancel edit")}</button>}</form><div className="order-first space-y-3 lg:order-last"><PartnerCouponCheckout key={profile.id} {...couponTools} onRedeemed={refreshRedemptionMetrics} /><PromotionSummary offers={offers} />{offers.length ? offers.map((offer) => <article key={offer.id} className="rounded-xl border border-[#D8E8D9] bg-white p-4">{offer.image_url && <img src={offer.image_url} alt="" className="mb-3 aspect-[16/7] w-full rounded-lg object-cover" />}<div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-comfortaa text-sm font-bold text-[#315B42]">{offer.title}</h3><span className="rounded-full bg-[#F1F8F1] px-2 py-1 text-[10px] font-bold uppercase text-[#58715D]">{offer.status.replace("_", " ")}</span></div><p className="mt-1 text-xs font-semibold text-[#4E8060]">{offer.discount_label}{offer.points_cost ? (" " + tx("· {0} Paw Points", offer.points_cost)) : (" " + tx("· Free to save"))}</p><OfferResults metrics={offer.metrics} />{offer.claim_limit != null && <p className="mt-1 text-xs font-semibold text-[#58715D]">{tx("Claim limit:") + " "}{offer.claim_limit} · {offer.remaining_claims ?? 0}{" " + tx("left")}</p>}{offer.moderation_note && <p className="mt-1 max-w-md text-xs text-[#9B4E35]">{tx("Review note:") + " "}{offer.moderation_note}</p>}</div><button type="button" onClick={() => editOffer(offer)} className="rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652]">{tx("Edit")}</button><label className="inline-flex cursor-pointer items-center rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652]">{offer.image_url ? tx("Replace image") : tx("Upload image")}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={saving} onChange={(event) => void uploadOfferImage(offer, event.currentTarget)} className="sr-only" /></label><button type="button" onClick={() => void toggleOffer(offer)} disabled={saving || offer.status === "ended" || offer.status === "pending_review"} className="rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652] disabled:opacity-50">{offer.status === "pending_review" ? tx("Under review") : offer.status === "rejected" ? tx("Resubmit") : offer.status === "paused" ? tx("Resume") : offer.status === "live" ? tx("Pause") : tx("Submit for review")}</button></div></article>) : <p className="rounded-xl border border-dashed border-[#D8E8D9] bg-white p-6 text-center text-sm text-[#718174]">{tx("Your published offers will appear here.")}</p>}{olderOffers}</div></section>}

          {profile && tab === "credits" && toolsState === tab && <section className="grid gap-4 lg:grid-cols-2"><article className="space-y-4 rounded-2xl border border-[#D8E8D9] bg-white p-5"><div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4E8060]"><Gift className="size-4" />{" " + tx("Partner Boost Credits")}</p><p className="mt-3 font-comfortaa text-3xl font-bold text-[#315B42]">{boost?.balance ?? 0}</p><p className="mt-2 text-sm leading-6 text-[#66796A]">{tx("1 credit = one qualified, unique pet-parent account seeing a promoted offer. The same person and offer count once per 30 days.")}</p><div className="mt-4 rounded-xl bg-[#F7FBF7] p-3 text-xs leading-5 text-[#66796A]">{isSalonPartner ? tx("Grooming partners earn credits from verified service reports; all partner types can earn from referrals.") : tx("Earn 50 credits after a customer redeems your first offer, then 5 credits for each later verified redemption (up to 20 per month).")}</div><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void copyInvite("pet-parent")} className="inline-flex items-center gap-2 rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652]"><Copy className="size-4" />{tx("Invite a pet parent")}</button><button type="button" onClick={() => void copyInvite("partner")} className="inline-flex items-center gap-2 rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652]"><Copy className="size-4" />{tx("Invite a partner")}</button></div></div><PartnerBoostPurchasePanel balance={boost} onPaid={async () => setBoost(await getPartnerBoostBalance())} /><PartnerReferralProgress theme="green" /></article>{boost && profile && <BoostHistory first={boost} partnerId={profile.id} />}</section>}
        </>}
      </AccountContentContainer>
    </div>
  );
}
