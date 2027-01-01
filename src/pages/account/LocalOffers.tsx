import { siteLocale, useSiteText } from "@/i18n/language";
import { useOfferReach } from "./useOfferReach";
import OfferPromotionLabel from "./OfferPromotionLabel";
import { ChooseAvailablePet, usePetRoute } from "./usePetRoute";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, BadgePercent, Check, CheckCircle2, Clock3, Gift, MapPin, PawPrint, Search, ShieldCheck, Sparkles, Store, X } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuthStore } from "@/components/auth/authStore";
import { useAccountStore } from "@/components/account/accountStore";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { readPreviewPartnerOffers } from "@/lib/previewPartnerOffers";
import { buildImageUrl, claimLocalOffer, getDiscoveryFeed, getMyOfferClaims, getMyPoints, setOfferFeedback, type OfferAction, type OfferInterests, type LocalOfferOut, type PartnerOfferClaimOut, type PetOut, type PublicDiscoveryListingOut } from "@/lib/api";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { pageChanged, WalletPages } from "./ownerRecordPages";
import CouponWallet from "./CouponWallet";
import { listingExpiryGuard, useBeforeCutoff, useCurrentListings } from "./useCurrentListings";
import { OfferInterestsPanel } from "./OfferInterests";

// A response can be lost after the wallet has been charged. Only show a
// definitive failure for a known rejection, and never retry a claim here.
const claimRejections = new Map<string, string>([
  ["The offer changed. Refresh and review the new terms before claiming.", "This offer changed. Review the updated terms before claiming. No points were deducted."],
  ["This offer has reached its claim limit.", "All coupons have been claimed. No points were deducted."],
  ["This offer is not available.", "This offer is no longer available. No points were deducted."],
  ["This offer has already been redeemed.", "You’ve already used this coupon."],
  ["Not enough Paw Points to redeem this offer.", "You don’t have enough Paw Points for this coupon."],
  ["This offer does not match your saved pet details or account area.", "This coupon doesn’t match the current pet or area. No points were deducted."],
  ["You cannot claim your own offer.", "You can’t claim your own shop’s coupon."],
  ["Pet not found.", "This pet is no longer available. Choose another pet."],
]);

function describeClaimError(error: unknown) {
  const knownStatus = error instanceof Error && "status" in error &&
    (error.status === 400 || error.status === 404 || error.status === 409);
  const reason = knownStatus ? claimRejections.get(error.message) : undefined;
  return {
    message: reason ?? "We couldn’t confirm your claim. Check My Coupons before trying again.",
    checkWallet: !reason,
  };
}

type OfferCategory = "all" | "services" | "products" | "events";
type OfferView = "picks" | "discover" | "coupons";
type LocalOffer = { id: string; promoted?: boolean; sponsored?: boolean; backendId?: number; updatedAt?: string; imageUrl?: string; claimLimit?: number | null; remainingClaims?: number | null; title: string; partner: string; category: Exclude<OfferCategory, "all">; discount: string; pointsCost?: number | null; audience: "dogs" | "cats" | "all"; region: string; expiry?: string; endsAt?: string | null; details: string };

const storeSales = [
  { name: "Korna Pet", url: "https://kornapet.com/pages/current-deals" },
  { name: "Pet Food 'N More", url: "https://www.petfoodnmore.com/sale/sale-items/" },
];

const categories: { id: OfferCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "services", label: "Services" },
  { id: "products", label: "Products" },
  { id: "events", label: "Activities" },
];


const sampleOffers: LocalOffer[] = [
  { id: "grooming", title: "10% off a first grooming visit", partner: "Cedar Paws Studio", category: "services", discount: "10% off", audience: "dogs", region: "Vancouver", expiry: "Dec 31, 2026", details: "Valid for one in-store grooming visit in Vancouver. Show this saved coupon before the service. One use per household." },
  { id: "treats", title: "$5 off selected treats", partner: "Local Pet Pantry", category: "products", discount: "$5 off", audience: "dogs", region: "Burnaby", expiry: "Jan 15, 2027", details: "Valid on selected dog treats while supplies last. One coupon per household." },
  { id: "cat-cafe", title: "$5 off a cat enrichment session", partner: "Whisker & Willow", category: "events", discount: "$5 off · 100 points", pointsCost: 100, audience: "cats", region: "North Vancouver", expiry: "Jan 22, 2027", details: "A small-group enrichment session for cats and their people. Redeem 100 Paw Points for $5 off, then reserve directly with the partner and show your coupon." },
  { id: "walk", title: "Complimentary first group walk", partner: "Trail Tails Club", category: "services", discount: "First walk free", audience: "all", region: "Metro Vancouver", expiry: "Feb 1, 2027", details: "Meet local pet families on an instructor-led walk. The partner will confirm the route and suitability before the event." },
];

const initialSavedIds = ["treats"];
const previewPets: PetOut[] = [{ id: -1, name: "Mochi", pet_type: "Dog", breed: "Cavapoo" }];

function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function readableDate(date: string) {
  if (date.includes("T")) {
    return new Date(date).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric", timeZone: "America/Vancouver" });
  }
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

function getSessionOffers(): LocalOffer[] {
  const today = localDateString();
  return readPreviewPartnerOffers()
    .filter((offer) => offer.status === "Live" && offer.startsOn <= today && offer.endsOn >= today)
    .map((offer): LocalOffer => {
      const audience = offer.audience.toLowerCase();
      return {
        id: `partner-${offer.id}`,
        title: offer.title,
        partner: offer.businessName,
        category: offer.kind === "Product" ? "products" : offer.kind === "Event" ? "events" : "services",
        discount: offer.discount,
        pointsCost: offer.pointsCost ?? null,
        audience: audience.includes("cat") ? "cats" : audience.includes("dog") ? "dogs" : "all",
        region: offer.region,
        expiry: readableDate(offer.endsOn),
        details: [offer.description, offer.terms].filter(Boolean).join(" "),
      };
    });
}

// Search only the owner's eligible results, never hidden or expired cards.
function searchText(text: string) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe");
}

function matchesPet(offer: LocalOffer, petType?: string) {
  if (offer.audience === "all" || !petType) return true;
  const normalized = petType.toLowerCase();
  return offer.audience === "dogs" ? normalized.includes("dog") : normalized.includes("cat");
}

function ReachTrackedOffer({ offer, petId, enabled, children, onSponsored }: {
  onSponsored: (id: number, revision: string) => void;
  offer: LocalOffer; petId?: number; enabled: boolean; children: ReactNode;
}) {
  const { imageUrl } = offer;
  const elementRef = useOfferReach(offer.backendId, petId, enabled, offer.updatedAt, offer.promoted, onSponsored);
  return <article ref={elementRef} className="rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5">{imageUrl && <img src={imageUrl} alt="" className="mb-3 aspect-[16/7] w-full rounded-xl object-cover" />}{children}</article>;
}

function sameCouponRevision(current: LocalOffer | null, requested: LocalOffer | null) {
  return !!current && !!requested && current.id === requested.id &&
    current.updatedAt === requested.updatedAt && current.pointsCost === requested.pointsCost;
}

function couponCutoff(offer: LocalOffer) {
  return offer.endsAt == null ? Infinity : Date.parse(offer.endsAt);
}

function mapServerOffer(offer: LocalOfferOut): LocalOffer {
  const category = ["food", "supplies"].includes(offer.category) ? "products" : ["activity"].includes(offer.category) ? "events" : "services";
  const audience = offer.pet_types.length !== 1 ? "all" : offer.pet_types[0] === "dog" ? "dogs" : offer.pet_types[0] === "cat" ? "cats" : "all";
  const audienceDetails = [
    offer.pet_breeds.length ? `For: ${offer.pet_breeds.join(", ")}.` : "",
    offer.pet_sizes.length ? `Size: ${offer.pet_sizes.join(", ")}.` : "",
    offer.pet_life_stages.length ? `Age: ${offer.pet_life_stages.join(", ")}.` : "",
  ].filter(Boolean).join(" ");
  const details = [offer.description, audienceDetails, offer.minimum_spend ? `Minimum spend: $${offer.minimum_spend} CAD.` : ""].filter(Boolean).join(" ");
  return { id: `server-${offer.id}`, backendId: offer.id, promoted: offer.promoted, sponsored: offer.sponsored, updatedAt: offer.updated_at, imageUrl: offer.image_url ? buildImageUrl(offer.image_url) : undefined, claimLimit: offer.claim_limit, remainingClaims: offer.remaining_claims, title: offer.title, partner: offer.partner_name, category, discount: offer.discount_label, pointsCost: offer.points_cost || null, audience, region: offer.region || "Metro Vancouver", endsAt: offer.ends_at, details };
}

function publicListingDate(date: string | null, kind: PublicDiscoveryListingOut["kind"]) {
  if (!date) return kind === "activity" ? "Date to be confirmed" : "Current offer";
  return new Date(date).toLocaleString(siteLocale(), {
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    timeZone: "America/Vancouver", timeZoneName: "short",
  });
}

function DealValue({ listing }: { listing: PublicDiscoveryListingOut }) {
  const tx = useSiteText();
  const pair = listing.kind === "deal" && listing.value_label.match(/^CA\$(\d{1,6}\.\d{2}) · was CA\$(\d{1,6}\.\d{2})$/);
  if (pair) {
    const cents = (value: string) => Number(value.replace(".", ""));
    const discount = cents(pair[2]) - cents(pair[1]);
    if (discount > 0 && cents(pair[1]) > 0) {
      return <div className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-1 text-right tabular-nums">
        <strong className="text-lg leading-6 text-[#235137]">{tx("CA$")}{pair[1]}</strong>
        <span className="text-xs text-[#66796A]"><span className="sr-only">{tx("Regular price") + " "}</span><s>{tx("CA$")}{pair[2]}</s></span>
        <span className="rounded-full bg-[#EAF4EA] px-2.5 py-1 text-xs font-bold text-[#315B42]">{tx("Save CA$")}{(discount / 100).toFixed(2)}</span>
      </div>;
    }
  }
  return <span className="rounded-full bg-[#F1F8F1] px-2.5 py-1 text-[10px] font-bold text-[#416B4A]">
    {listing.kind === "activity" ? tx("Activity") : listing.value_label || tx("Public deal")}
  </span>;
}

function ListingDates({ listing }: { listing: PublicDiscoveryListingOut }) {
  const tx = useSiteText();
  const event = listing.kind === "activity";
  const verified = !event && Number.isFinite(Date.parse(listing.verified_at));
  return <div className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-[#58715D]">
    <Clock3 aria-hidden className="mt-0.5 size-3.5 shrink-0" />
    <div>
      {verified && <p>{tx("Price checked") + " "}<time dateTime={listing.verified_at}>{publicListingDate(listing.verified_at, listing.kind)}</time></p>}
      <p>{event ? tx("Starts") : listing.source_name === "DealCanuck" ? tx("Price check valid until") : tx("Deal ends")}{" "}
        {publicListingDate(event ? listing.starts_at : listing.ends_at, listing.kind)}</p>
    </div>
  </div>;
}

export default function LocalOffers({ previewMode = false }: { previewMode?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const account = useAuthStore(state => state.userInfo?.id);
  const { pets, fetchPets } = useAccountStore();
  const visiblePets = previewMode ? previewPets : pets;
  const requested = searchParams.get("view");
  const view: OfferView = requested === "discover" || requested === "coupons" ? requested : "picks";
  const category = view === "discover"
    ? categories.find(item => item.id === searchParams.get("category"))?.id ?? "all"
    : "all";
  function selectView(next: OfferView, filter: OfferCategory = "all") {
    const params = new URLSearchParams(searchParams);
    if (next === "picks") params.delete("view");
    else params.set("view", next);
    if (next === "discover" && filter !== "all") params.set("category", filter);
    else params.delete("category");
    setSearchParams(params, { replace: true });
  }
  const cycle = searchParams.get("cycle") || undefined;
  const { activePet, choosePet, unavailable } = usePetRoute(visiblePets);
  useEffect(() => { if (!previewMode) void fetchPets(); }, [fetchPets, previewMode]);
  const household = view === "coupons" || (view === "picks" && !!cycle);
  if (!household && unavailable && visiblePets.length) {
    return <ChooseAvailablePet pets={visiblePets} choosePet={choosePet} />;
  }
  return <PetOffers key={String(account) + ":" + (activePet?.id ?? "none")}
    activePet={household ? null : activePet} visiblePets={visiblePets} choosePet={choosePet}
    previewMode={previewMode} cycle={cycle} view={view} setView={selectView} category={category} />;
}

function PetOffers({ activePet, visiblePets, choosePet, previewMode, cycle, view, setView, category }: {
  activePet: PetOut | null;
  visiblePets: PetOut[];
  choosePet: (id: number) => void;
  previewMode: boolean;
  cycle?: string;
  view: OfferView;
  setView: (view: OfferView, category?: OfferCategory) => void;
  category: OfferCategory;
}) {
  const tx = useSiteText();
  const activePetId = activePet?.id;
  const [refresh, setRefresh] = useState(0);
  const [lastHidden, setLastHidden] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<OfferInterests>();
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [expandedCoupon, setExpandedCoupon] = useState<string | null>(null);
  const [openedOffer, setSelectedOffer] = useState<LocalOffer | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>(previewMode ? initialSavedIds : []);
  const [redeemedIds, setRedeemedIds] = useState<string[]>([]);
  const [samplePointsBalance, setSamplePointsBalance] = useState(previewMode ? 120 : 0);
  const [serverOffers, setServerOffers] = useState<LocalOffer[]>([]);
  const onSponsored = useCallback((id: number, revision: string) => {
    // A receipt can arrive after the owner opens details or the feed refreshes.
    const mark = (offer: LocalOffer) =>
      offer.backendId === id && offer.updatedAt === revision && offer.promoted && !offer.sponsored
        ? { ...offer, sponsored: true } : offer;
    setServerOffers(current => current.map(mark));
    // Pending claims display the original terms. Update only that snapshot's badge.
    setSelectedOffer(current => current ? mark(current) : null);
  }, []);
  const [publicListings, setPublicListings] = useState<PublicDiscoveryListingOut[]>([]);
  const [serverClaims, setServerClaims] = useState<PartnerOfferClaimOut[]>([]);
  const walletPages = useRef(new WalletPages());
  const [walletUpdated, setWalletUpdated] = useState(false);
  const [walletPage, setWalletPage] = useState(0);
  const [moreClaims, setMoreClaims] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState("");
  const [pendingClaim, setPendingClaim] = useState<LocalOffer | null>(null);
  const claimBusy = pendingClaim !== null;
  const claimingOpenCoupon = sameCouponRevision(openedOffer, pendingClaim);
  const [claimIssue, setClaimIssue] = useState<(ReturnType<typeof describeClaimError> & { title: string }) | null>(null);
  const [walletVersion, setWalletVersion] = useState(0);
  const walletSequence = useRef(0);
  const [confirmedRefresh, setConfirmedRefresh] = useState(0);
  const refreshWallet = useCallback(() => {
    const next = ++walletSequence.current;
    setWalletVersion(next);
    return next;
  }, []);
  const walletOpen = view === "coupons" && !previewMode;
  const [loadingServerData, setLoadingServerData] = useState(false);
  const [serverError, setServerError] = useState("");

  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [dealOrder, setDealOrder] = useState<"checked" | "ending">("checked");
  const terms = searchText(search).split(/\s+/).filter(Boolean);
  const matchesSearch = (...fields: (string | undefined)[]) => {
    if (!terms.length) return true;
    const text = searchText(fields.join(" "));
    return terms.every(term => text.includes(term));
  };
  const [notice, setNotice] = useState("");
  const [confirmingRedemption, setConfirmingRedemption] = useState(false);
  const feedPetId = view === "coupons" || (cycle && view === "picks") ? undefined : activePet?.id;
  const selectedCycle = view === "picks" ? cycle : undefined;

  // A discovery-feed failure must not block the customer at checkout.
  useEffect(() => {
    if (previewMode) return;
    let read = 0;
    let away = document.hidden;
    let pending = false;
    const loadWallet = async () => {
      if (document.hidden || pending || (walletOpen && away)) return;
      const request = ++read;
      pending = true;
      setWalletBusy(true);
      try {
        const page = walletOpen ? walletPage : 0;
        const data = page > 0 && walletPages.current.version
          ? await getMyOfferClaims(page * 100, walletPages.current.version)
          : await getMyOfferClaims(page * 100);
        if (request !== read) return;
        const balance = data.balance ?? (await getMyPoints()).balance;
        if (request !== read) return;
        walletPages.current.accept(page, data);
        // Only the completed read of this page may unlock a code. The prior
        // snapshot may predate a redemption on the partner's device.
        setServerClaims(data.items);
        setConfirmedRefresh(walletVersion);
        setMoreClaims(!!data.has_more);
        if (!walletPage || !walletOpen) {
          setSavedIds(data.items.filter(c => c.status !== "expired").map(c => "server-" + c.offer_id));
          setRedeemedIds(data.items.filter(c => c.status === "redeemed").map(c => "server-" + c.offer_id));
        }
        setSamplePointsBalance(balance);
        setWalletError("");
      } catch (error) {
        if (request === read) {
          setServerClaims([]);
          setMoreClaims(false);
          if (walletOpen && walletPage > 0 && pageChanged(error)) {
            setWalletError("");
            setWalletUpdated(true);
            setWalletPage(0);
            return;
          }
          setWalletError("Could not check your coupons or points. Refresh to try again.");
        }
      } finally {
        if (request === read) {
          pending = false;
          setWalletBusy(false);
        }
      }
    };
    // A checkout on another device may have used the coupon. Discard reads
    // begun before leaving, including failures and a delayed points lookup.
    const leave = () => {
      away = true;
      // Hide the code and pause its 15-second poll until the return read.
      setWalletBusy(true);
      ++read;
      pending = false;
    };
    const resume = () => {
      if (document.hidden) return leave();
      if (!away) return;
      away = false;
      void loadWallet();
    };
    const offline = () => {
      leave();
      setServerClaims([]);
      setMoreClaims(false);
      setWalletBusy(false);
      setWalletError("Could not check your coupons or points. Refresh to try again.");
    };
    const reconnect = () => {
      // The app may have opened while offline, before any offline event.
      leave();
      resume();
    };
    void loadWallet();
    const timer = window.setInterval(loadWallet, 5 * 60 * 1000);
    const onVisibility = walletOpen ? resume : loadWallet;
    document.addEventListener("visibilitychange", onVisibility);
    if (walletOpen) {
      window.addEventListener("pagehide", leave);
      window.addEventListener("pageshow", resume);
      window.addEventListener("blur", leave);
      window.addEventListener("focus", resume);
      window.addEventListener("offline", offline);
      window.addEventListener("online", reconnect);
    }
    return () => {
      ++read;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", resume);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", reconnect);
    };
  }, [previewMode, walletOpen, walletPage, walletVersion]);

  useEffect(() => {
    if (previewMode) return;
    // Clear the feed on a scope change, not when rechecking an unrelated claim.
    setServerOffers([]);
    setPublicListings([]);
    setSelectedOffer(null);
    setConfirmingRedemption(false);
  }, [feedPetId, selectedCycle, previewMode]);

  useEffect(() => {
    if (previewMode) return;
    let active = true;
    let pending = false;
    const load = async () => {
      if (pending || document.hidden) return;
      pending = true;
      setLoadingServerData(true);
      try {
        const feed = await getDiscoveryFeed(feedPetId, selectedCycle);
        if (!active) return;
        setServerError("");
        const incoming = feed.offers.map(mapServerOffer);
        setServerOffers(previous => {
          // The feed has no per-view receipt. Keep a confirmed badge only
          // while the same offer revision is still promoted for this owner.
          const paid = new Map(previous.filter(item => item.sponsored).map(item => [item.id, item.updatedAt]));
          return incoming.map(item => item.promoted && item.sponsored === undefined &&
            item.updatedAt && paid.get(item.id) === item.updatedAt ? { ...item, sponsored: true } : item);
        });
        setPublicListings(feed.listings);
        setPreferences(feed.preferences);
        setSkippedIds(feed.preferences.hidden_keys);
        setPicks(feed.picks);
      } catch {
        if (!active) return;
        setServerOffers([]);
        setPublicListings([]);
        setPreferences(undefined);
        setSkippedIds([]);
        setPicks([]);
        setSelectedOffer(null);
        setServerError("Couldn’t refresh local offers.");
      } finally {
        pending = false;
        if (active) setLoadingServerData(false);
      }
    };
    void load();
    const timer = window.setInterval(load, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [feedPetId, selectedCycle, previewMode, refresh]);

  const currentCoupons = useBeforeCutoff(serverOffers, couponCutoff);
  const previewOffers = useMemo(() => previewMode ? [...getSessionOffers(), ...sampleOffers] : [], [previewMode]);
  const offers = previewMode ? previewOffers : currentCoupons;
  const pickIds = previewMode ? offers.slice(0, 3).map(offer => offer.id) : picks;
  // Recheck open details when returning from another app or device.
  // Never carry confirmation over to a new price or set of terms.
  const refreshed = openedOffer && currentCoupons.find(offer => offer.id === openedOffer.id);
  const invalidOffer = !openedOffer || previewMode || claimingOpenCoupon ? null
    : !refreshed || skippedIds.includes(openedOffer.id) ? "This offer is no longer available. No points were deducted."
    : !sameCouponRevision(refreshed, openedOffer)
      ? "This offer changed. Review the updated terms before claiming. No points were deducted."
    : refreshed.remainingClaims === 0 ? "All coupons have been claimed. No points were deducted."
    : null;
  const selectedOffer = invalidOffer ? null : previewMode || claimingOpenCoupon ? openedOffer : refreshed;
  useEffect(() => {
    if (!invalidOffer || !openedOffer) return;
    setSelectedOffer(null);
    setConfirmingRedemption(false);
    setClaimIssue({ title: openedOffer.title, message: invalidOffer, checkWallet: false });
  }, [invalidOffer, openedOffer]);

  const visibleOffers = (walletOpen ? [] : offers).filter(offer => {
    if (view === "coupons") return !previewMode || savedIds.includes(offer.id);
    if (skippedIds.includes(offer.id)) return false;
    if (view === "picks") return pickIds.includes(offer.id) && !savedIds.includes(offer.id);
    return (category === "all" || offer.category === category)
      && matchesSearch(offer.title, offer.partner, offer.region, offer.details, offer.discount);
  });
  const visiblePublicListings = useCurrentListings(publicListings).filter(listing => {
    const key = "public-" + listing.id;
    if (view === "coupons") return preferences?.saved_keys.includes(key);
    if (skippedIds.includes(key)) return false;
    if (view === "picks") return pickIds.includes(key);
    const section = listing.kind === "activity" ? "events" : ["food", "supplies"].includes(listing.category) ? "products" : "services";
    return (category === "all" || category === section)
      && matchesSearch(listing.title, listing.source_name, listing.description, listing.region_label, listing.value_label, ...listing.pet_breeds);
  });

  const claimCoupon = async (offer: LocalOffer) => {
    if (claimBusy || !offer.backendId) return;
    // A suspended mobile tab may accept a tap before its timer has run.
    if (!(couponCutoff(offer) > Date.now())) {
      setSelectedOffer(null);
      setConfirmingRedemption(false);
      setClaimIssue({ title: offer.title, message: "This offer is no longer available. No points were deducted.", checkWallet: false });
      return;
    }
    setPendingClaim(offer);
    setClaimIssue(null);
    setServerError("");
    setNotice("");
    setLastHidden("");
    try {
      const claim = await claimLocalOffer(offer.backendId, feedPetId, offer.pointsCost ?? 0, offer.updatedAt);
      setServerClaims(current => [claim, ...current.filter(item => item.id !== claim.id)]);
      setSavedIds(current => current.includes(offer.id) ? current : [...current, offer.id]);
      setNotice(tx("{0} saved. Open My Coupons to show your code at checkout.", claim.offer_title));
      refreshWallet();
    } catch (err) {
      const issue = describeClaimError(err);
      setClaimIssue({ ...issue, title: offer.title });
      // Refresh the listing as well as the balance. A changed price or
      // condition must be reviewed in a newly opened dialog.
      if (!issue.checkWallet) {
        setServerOffers(current => current.filter(item => !sameCouponRevision(item, offer)));
        setRefresh(version => version + 1);
      }
      refreshWallet();
    } finally {
      setPendingClaim(null);
      // Closing a pending claim allows browsing a different coupon immediately.
      setSelectedOffer(current => sameCouponRevision(current, offer) ? null : current);
      setConfirmingRedemption(false);
    }
  };
  const saveOffer = async (offer: LocalOffer) => {
    if (!previewMode) return claimCoupon(offer);
    setSavedIds((current) => current.includes(offer.id) ? current : [...current, offer.id]);
    setSkippedIds((current) => current.filter((id) => id !== offer.id));
    setNotice(tx("{0} added to your sample coupon wallet.", offer.title));
    setSelectedOffer(null);
  };
  async function feedback(key: string, action: OfferAction) {
    if (feedbackBusy) return;
    setFeedbackBusy(true);
    try {
      if (previewMode) {
        setSkippedIds(prev => action === "hide" ? [...prev, key] : action === "restore_all" ? [] : prev.filter(k => k !== key));
      } else {
        const result = await setOfferFeedback(key, action);
        setPreferences(result);
        setSkippedIds(result.hidden_keys);
        setRefresh(value => value + 1);
      }
      setLastHidden(action === "hide" ? key : "");
      setNotice(action === "hide" ? tx("We won’t recommend this again.") : action === "save" ? tx("Link saved in My Coupons.") : action === "remove" ? tx("Saved link removed.") : tx("Offers restored."));
    } catch (err) { setServerError(err instanceof Error ? err.message : "Could not save your choice."); }
    finally { setFeedbackBusy(false); }
  }
  const removeCoupon = (offer: LocalOffer) => {
    setSavedIds((current) => current.filter((id) => id !== offer.id));
    setNotice(tx("{0} removed from your sample coupon wallet.", offer.title));
  };
  const offerTrigger = useRef<HTMLElement | null>(null);
  const closeOffer = () => {
    setSelectedOffer(null);
    setConfirmingRedemption(false);
  };
  const openOfferDetails = (offer: LocalOffer) => {
    setClaimIssue(null);
    offerTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirmingRedemption(false);
    setSelectedOffer(offer);
  };
  const redeemOffer = async (offer: LocalOffer) => {
    const cost = offer.pointsCost ?? 0;
    if (cost <= 0 || redeemedIds.includes(offer.id)) return;
    if (!previewMode) return claimCoupon(offer);
    if (samplePointsBalance < cost) {
      setNotice(tx("You need {0} more Paw Points to redeem this sample offer.", cost - samplePointsBalance));
      setSelectedOffer(null);
      setConfirmingRedemption(false);
      return;
    }
    setSamplePointsBalance((balance) => balance - cost);
    setRedeemedIds((current) => current.includes(offer.id) ? current : [...current, offer.id]);
    setSavedIds((current) => current.includes(offer.id) ? current : [...current, offer.id]);
    setNotice(tx("{0} redeemed for {1} sample Paw Points and added to your coupon wallet.", offer.title, cost));
    setSelectedOffer(null);
    setConfirmingRedemption(false);
  };

  const viewLabels: { id: OfferView; label: string; icon: typeof MapPin }[] = [
    { id: "picks", label: "For You", icon: Sparkles },
    { id: "coupons", label: "My Coupons", icon: Gift },
    { id: "discover", label: "Browse All", icon: MapPin },
  ];
  const publicDeals = visiblePublicListings.filter((listing) => listing.kind === "deal");
  const publicActivities = visiblePublicListings.filter((listing) => listing.kind === "activity");
  if (view === "discover") {
    // These are filtered copies. Keep personalized picks and saved links in server order.
    publicDeals.sort((a, b) => dealOrder === "ending"
      ? Date.parse(a.ends_at ?? "") - Date.parse(b.ends_at ?? "")
      : Date.parse(b.verified_at) - Date.parse(a.verified_at));
    publicActivities.sort((a, b) => Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? ""));
  }
  const renderPublicListingCards = (items: PublicDiscoveryListingOut[]) => items.map((listing) => <article
    key={`public-${listing.id}`}
    {...listingExpiryGuard(listing, () => {
      setPublicListings(items => items.filter(item => item !== listing));
      setLastHidden("");
      setNotice("This listing is no longer current. Please choose another one.");
    })}
    className="min-w-0 rounded-xl border border-[#D8E8D9] bg-white p-4 shadow-sm [overflow-wrap:anywhere]">
    <div className="flex items-center justify-between gap-2">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#EAF4EA] text-[#4F8060]">
        <BadgePercent className="size-4" aria-hidden />
      </span>
      <DealValue listing={listing} />
    </div>
    <h3 className="mt-3 font-comfortaa text-sm font-bold text-[#315B42]">{listing.title}</h3><p className="mt-1 text-xs text-[#66796A]">{listing.source_name} · {listing.region_label || (listing.scope === "canada_wide" ? tx("Canada-wide / online") : tx("Metro Vancouver"))}</p>
    <ListingDates listing={listing} />
    {listing.description && <p className="mt-2 line-clamp-3 text-xs leading-5 text-[#66796A]">{listing.description}</p>}
    {(listing.pet_breeds.length > 0 || listing.pet_sizes.length > 0) && <p className="mt-2 text-[10px] text-[#718174]">{[listing.pet_breeds.length ? `For ${listing.pet_breeds.join(", ")}` : "", listing.pet_sizes.length ? `${listing.pet_sizes.join(", ")} pets` : ""].filter(Boolean).join(" · ")}</p>}
    <a href={listing.action_url} aria-label={tx("{0} at {1} · {2}", listing.kind === "activity" ? tx("View event") : tx("View deal"), listing.source_name, listing.title)} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652] hover:bg-[#F7FBF7]">{tx("{0} at {1}", listing.kind === "activity" ? tx("View event") : tx("View deal"), listing.source_name)} <ArrowUpRight className="size-3.5" /></a>
    <p className="mt-2 text-[11px] text-[#58715D]">{listing.kind === "activity" ? tx("Source checked") + " " + publicListingDate(listing.verified_at, listing.kind) + " " + tx("· External link") : tx("External website")}</p>
    <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-[#416B4A]">
      <button disabled={feedbackBusy} onClick={() => void feedback("public-" + listing.id, preferences?.saved_keys.includes("public-" + listing.id) ? "remove" : "save")} className="rounded-lg bg-[#EAF4EA] px-3 py-2">{preferences?.saved_keys.includes("public-" + listing.id) ? tx("Remove saved link") : tx("Save to My Coupons")}</button>
      {view !== "coupons" && <button disabled={feedbackBusy} onClick={() => void feedback("public-" + listing.id, "hide")}>{tx("Not interested")}</button>}
    </div>
  </article>);

  return (
    <div className="pet-care-theme min-h-full w-full">
      <AccountContentContainer className="px-5 pb-8 pt-6 sm:px-6 sm:pb-10">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[0.13em] text-[#4E8060]"><MapPin className="size-4" aria-hidden="true" />{" " + tx("Local pet community")}</p>
            <h1 className="font-comfortaa text-2xl font-bold text-[#315B42] sm:text-[30px]">{tx("Local offers & coupons")}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#66796A]">{tx("Discover nearby offers that suit your pet, then keep the coupons you want in your wallet.")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2"><span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#D8E8D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#58715D]"><Sparkles className="size-3.5" aria-hidden="true" /> {previewMode ? tx("Owner preview · session only") : tx("Connected offers")}</span>{previewMode && <Link to="/partner/preview" className="inline-flex items-center gap-1 rounded-lg border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-bold text-[#3F7652]">{tx("Back to salon") + " "}<ArrowRight className="size-3.5" /></Link>}</div>
        </div>

        {previewMode && <p className="mb-4 rounded-lg border border-dashed border-[#D8E8D9] bg-white px-3 py-2 text-xs leading-5 text-[#718174]">{tx("Live promotions created in the salon preview appear here for this browser session only. They are not published to Mutopia.")}</p>}

        {walletError && <p role="alert" className="mb-3 text-sm text-[#9B402F]">{tx(walletError)} <button className="underline" onClick={refreshWallet}>{tx("Retry")}</button></p>}
        {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-[#D8E8D9] bg-[#F1F8F1] px-4 py-3 text-sm text-[#416B4A]"><Check className="size-4 shrink-0" />{tx(notice)}{lastHidden && <button disabled={feedbackBusy} className="underline" onClick={() => void feedback(lastHidden, "undo")}>{tx("Undo")}</button>}</p>}
        {pendingClaim && !selectedOffer && (
          <p role="status" className="mb-3 break-words text-sm text-[#416B4A]">{pendingClaim.title} · {tx("Saving…")}</p>
        )}
        {claimIssue && !previewMode && (
          <div role="alert" className="mb-4 rounded-lg bg-[#FFF5F1] px-4 py-3 text-sm text-[#9B4E35]">
            {claimIssue.title} · {tx(claimIssue.message)}
            {claimIssue.checkWallet && (
              <button type="button" className="ml-2 min-h-11 font-semibold underline" onClick={() => {
                setClaimIssue(null);
                setWalletUpdated(false);
                setWalletPage(0);
                setView("coupons");
              }}>{tx("My Coupons")}</button>
            )}
          </div>
        )}
        {serverError && !previewMode && <p role="alert" className="mb-4 rounded-lg bg-[#FFF5F1] px-4 py-3 text-sm text-[#9B4E35]">{tx(serverError)}{" "}
          <button type="button" disabled={loadingServerData} className="font-semibold underline"
            onClick={() => setRefresh(n => n + 1)}>{tx("Reload offers")}</button>
        </p>}

        {view !== "coupons" && !selectedCycle && <section className="mb-5 grid gap-3 rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:grid-cols-[1fr_auto] sm:items-center sm:p-5">
          <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-full bg-[#EAF4EA] text-[#4F8060]"><PawPrint className="size-5" /></span><div><p className="text-xs font-semibold uppercase tracking-wide text-[#718174]">{tx("Personalized for")}</p><p className="mt-1 font-comfortaa text-sm font-bold text-[#315B42]">{activePet?.name ?? tx("Your household")}</p></div></div>
          {visiblePets.length > 1 && <label className="text-sm font-semibold text-[#58715D]">{tx("Change pet")}<select value={activePetId ?? ""} onChange={(event) => choosePet(Number(event.target.value))} className="ml-2 rounded-lg border border-[#D8E8D9] bg-white px-3 py-2 font-normal">{visiblePets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}</select></label>}
          <div className="flex items-center gap-2 text-xs text-[#66796A] sm:justify-end"><MapPin className="size-4 text-[#4F8060]" />{previewMode ? <>{tx("Metro Vancouver") + " "}<span className="text-[#829184]">{tx("· sample area")}</span></> : tx("Matched to your saved pet and account area")}</div>
        </section>}

        <section className="mb-5 flex flex-col gap-3 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-white text-[#4F8060]"><Gift className="size-4" /></span><div><p className="text-xs font-bold text-[#315B42]">{tx("Paw Points")}{previewMode ? (" " + tx("· sample preview")) : ""}</p><p className="mt-1 text-[10px] leading-4 text-[#718174]">{previewMode ? tx("Sample balance for trying point-redemption offers.") : tx("Your connected rewards balance for selected partner offers.")}</p></div></div>
          <p className="font-comfortaa text-lg font-bold text-[#315B42]">{walletError ? "—" : walletBusy && !previewMode ? tx("Updating…") : samplePointsBalance} <span className="text-xs font-semibold">{tx("points")}</span></p>
        </section>

        <nav className="mb-5 grid grid-cols-3 gap-1 border-b border-[#E3ECE3] pb-2" aria-label={tx("Offers and coupon wallet")}>
          {viewLabels.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => { setView(id); setClaimIssue(null); setWalletUpdated(false); setWalletPage(0); setNotice(""); setSearch(""); setExpandedCoupon(null); }} aria-pressed={view === id} className={`rounded-lg px-1 py-2.5 text-xs font-semibold sm:px-4 sm:text-sm ${view === id ? "bg-[#EAF4EA] text-[#3F7652]" : "text-[#66796A] hover:bg-[#F7FBF7]"}`}><Icon className="mr-2 hidden size-4 sm:inline" />{tx(label)}</button>)}
        </nav>
        {view === "picks" && <div className="mb-5">
          <h2 className="font-comfortaa text-lg font-bold text-[#315B42]">{cycle ? tx("Your two-week picks") : tx("Picked by Pet Companion")}</h2>
          <p className="my-2 text-xs leading-5 text-[#58715D]">{tx("Based on your interests, pet profiles and area. We keep medical notes private.")}</p>
          {preferences && <OfferInterestsPanel initial={preferences} onSaved={value => { setPreferences(value); setRefresh(n => n+1); }} />}
          {!!skippedIds.length && <button className="ml-3 text-xs text-[#416B4A] underline" disabled={feedbackBusy} onClick={() => void feedback("", "restore_all")}>{tx("Restore hidden offers (")}{skippedIds.length})</button>}
        </div>}
        {view === "discover" && <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#58715D]"><p>{tx("Partner Coupons · Shopping Deals · Local Activities")}</p><button disabled={loadingServerData} className="font-bold underline" onClick={() => setRefresh(n => n+1)}>{tx("Refresh offers")}</button></div>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <nav className="flex flex-wrap gap-1.5" aria-label={tx("Filter local offers")}>{categories.map((item) => <button key={item.id} type="button" onClick={() => setView("discover", item.id)} aria-pressed={category === item.id} className={`min-h-11 shrink-0 rounded-full border px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${category === item.id ? "border-[#91B69A] bg-[#EAF4EA] text-[#315B42]" : "border-[#D8E8D9] bg-white text-[#66796A] hover:border-[#91B69A]"}`}>{tx(item.label)}</button>)}</nav>
            <div className="relative min-w-0 sm:w-64 sm:shrink-0">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7A9080]" />
              <input value={search} onChange={event => setSearch(event.target.value)}
                aria-label={tx("Search offers")} placeholder={tx("Search offers")}
                className="min-h-11 w-full rounded-lg border border-[#D8E8D9] py-2 pl-9 pr-11 text-base outline-none focus:border-[#4F8060] sm:text-sm" />
              {search && <button type="button" aria-label={tx("Clear search")} onClick={() => setSearch("")}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-[#416B4A]"><X className="size-4" /></button>}
            </div>
          </div>
          <div className="mb-4 flex items-start gap-2 rounded-xl bg-[#F7FBF7] p-3 text-xs leading-5 text-[#66796A]"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#4F8060]" />{tx("Offers use basic details such as pet type and area. Private health records and medical notes are not used for marketing recommendations.")}</div>
        </>}

        {view === "coupons" && <div className="mb-4 text-sm text-[#315B42]">{tx("Your household’s claimed coupons and saved links. Only partner coupons have a code to show in store.")}</div>}



        {walletOpen && walletUpdated && !walletBusy && !walletError && (
          <p role="status" className="mb-3 rounded-xl bg-[#F1F8F1] p-3 text-sm text-[#315B42]">
            {tx("Your wallet changed. We refreshed your points and returned to the first page.")}
          </p>
        )}
        {walletOpen && !walletError && <CouponWallet key={walletPage} claims={serverClaims} loading={walletBusy}
          page={walletPage} hasMore={moreClaims} onPage={page => { setWalletUpdated(false); setServerClaims([]); setWalletPage(page); }}
          onRefresh={refreshWallet} confirmedRefresh={confirmedRefresh} />}
        {visibleOffers.length > 0 && <h2 className="mb-3 font-comfortaa text-lg font-bold text-[#315B42]">{view === "coupons" ? tx("Claimed coupons") : tx("Partner Coupons")}</h2>}
        {visibleOffers.length > 0 ? <div className="grid gap-3 md:grid-cols-2">{visibleOffers.map((offer) => {
          const saved = savedIds.includes(offer.id);
          const petMatch = matchesPet(offer, activePet?.pet_type);
          return <ReachTrackedOffer onSponsored={onSponsored} key={offer.id} offer={offer} petId={feedPetId} enabled={!previewMode && view !== "coupons" && !selectedOffer}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex size-10 items-center justify-center rounded-full bg-[#EAF4EA] text-[#4F8060]"><BadgePercent className="size-5" /></span>
              <OfferPromotionLabel promoted={offer.promoted} sponsored={offer.sponsored} />
              <span className="rounded-full bg-[#F1F8F1] px-2.5 py-1 text-[10px] font-bold text-[#416B4A]">{offer.discount}</span>
            </div>
            <h3 className="mt-3 font-comfortaa text-sm font-bold text-[#315B42]">{offer.title}</h3><p className="mt-1 text-xs text-[#66796A]">{offer.partner} · {offer.region}</p>
            <p className="mt-3 flex items-center gap-1 text-[11px] text-[#718174]"><Clock3 className="size-3.5" />{offer.endsAt
              ? <time dateTime={offer.endsAt}>{tx("Expires {0}", publicListingDate(offer.endsAt, "deal"))}</time>
              : offer.expiry ? tx("Expires {0}", offer.expiry) : tx("No expiry set")} · {offer.audience === "all" ? tx("All pets") : offer.audience}</p>
            {offer.claimLimit != null && <p className="mt-2 text-[11px] font-semibold text-[#8A671D]">{tx("Limited offer ·") + " "}{offer.remainingClaims ?? 0}{" " + tx("of") + " "}{offer.claimLimit}{" " + tx("left")}</p>}
            {offer.pointsCost ? <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#FFF6E5] px-2.5 py-1 text-[10px] font-bold text-[#8A671D]"><Gift className="size-3" />{" " + tx("Claim for") + " "}{offer.pointsCost}{" " + tx("Paw Points")}</p> : null}
            {view === "discover" && <p className={`mt-2 text-[10px] font-semibold ${petMatch ? "text-[#4F8060]" : "text-[#8A6B48]"}`}>{activePet ? petMatch ? tx("Good fit for {0}", activePet.name) : tx("Not matched to {0} · browse anyway", activePet.name) : tx("Add a pet profile for personalized matching")}</p>}
            {view === "coupons" ? <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => setExpandedCoupon(expandedCoupon === offer.id ? null : offer.id)} className="rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652]">{expandedCoupon === offer.id ? tx("Hide details") : tx("How to use")}</button>{previewMode && !redeemedIds.includes(offer.id) && <button type="button" onClick={() => removeCoupon(offer)} className="rounded-lg px-3 py-2 text-xs font-semibold text-[#718174]">{tx("Remove coupon")}</button>}{redeemedIds.includes(offer.id) && <span className="inline-flex items-center gap-1 rounded-lg bg-[#F1F8F1] px-3 py-2 text-xs font-semibold text-[#416B4A]"><Check className="size-3.5" />{" " + tx("Points used")}</span>}</div> : <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => openOfferDetails(offer)} className="rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652]">{tx("View details")}</button>{offer.pointsCost ? <button type="button" disabled={claimBusy || saved || offer.remainingClaims === 0} onClick={() => openOfferDetails(offer)} className="rounded-lg bg-[#3F7652] px-3 py-2 text-xs font-bold text-white disabled:bg-[#EAF4EA] disabled:text-[#416B4A]">{redeemedIds.includes(offer.id) && !previewMode ? tx("Used") : saved ? tx("In your wallet") : tx("Claim · {0} pts", offer.pointsCost)}</button> : <button type="button" disabled={claimBusy || saved || offer.remainingClaims === 0} onClick={() => void saveOffer(offer)} className="rounded-lg bg-[#3F7652] px-3 py-2 text-xs font-bold text-white disabled:bg-[#EAF4EA] disabled:text-[#416B4A]">{redeemedIds.includes(offer.id) && !previewMode ? tx("Used") : saved ? tx("Saved to wallet") : tx("Save coupon")}</button>}<button type="button" disabled={feedbackBusy} onClick={() => void feedback(offer.id, "hide")} className="rounded-lg px-3 py-2 text-xs font-semibold text-[#718174]">{tx("Not interested")}</button></div>}
            {expandedCoupon === offer.id && <div className="mt-3 rounded-lg bg-[#F7FBF7] p-3 text-xs leading-5 text-[#607265]"><CheckCircle2 className="mr-1 inline size-3.5 text-[#4F8060]" />{offer.details}</div>}
          </ReachTrackedOffer>;
        })}</div> : walletOpen || loadingServerData || !!serverError || visiblePublicListings.length > 0 ? null : <section className="rounded-2xl border border-dashed border-[#CFE0D0] bg-white px-5 py-12 text-center shadow-sm"><span className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#EAF4EA] text-[#4F8060]"><Search className="size-6" /></span><h2 className="mt-4 font-comfortaa text-lg font-bold text-[#315B42]">{view === "coupons" ? tx("Your wallet is ready for a coupon") : view === "picks" ? tx("No new picks right now") : tx("No matching local offers or activities")}</h2><p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[#66796A]">{view === "coupons" ? tx("Find a coupon or save a link from Browse All.") : view === "picks" ? tx("Choose interests or browse all available offers.") : tx("Try another category or search term. Current partner offers and recently verified public listings will appear here when available.")}</p>{view !== "discover" && <button type="button" onClick={() => setView("discover")} className="mt-4 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white">{tx("Browse All")}</button>}{!activePet && <Link to="/account/pets/new" className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#CFE0D0] px-4 py-2.5 text-sm font-bold text-[#3F7652]">{tx("Add a pet profile") + " "}<ArrowRight className="size-4" /></Link>}</section>}

        {visiblePublicListings.length > 0 && <section className="my-6 rounded-2xl border border-[#E4EADF] bg-[#F9FBF7] p-4 sm:p-5">
          <div className="mb-4"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718174]">{tx("From public sources")}</p><h2 className="mt-1 font-comfortaa text-lg font-bold text-[#315B42]">{view === "coupons" ? tx("Saved links") : tx("Deals & activities")}</h2><p className="mt-1 text-xs leading-5 text-[#66796A]">{tx("These links open on other websites. Check the source for current availability and terms.")}</p></div>
          {publicDeals.length > 0 && <div className={publicActivities.length > 0 ? "mb-5" : ""}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-comfortaa text-sm font-bold text-[#416B4A]">{tx("Shopping Deals")}</h3>
              {view === "discover" && publicDeals.length > 1 && (
                <select aria-label={tx("Sort shopping deals")} value={dealOrder}
                  onChange={event => setDealOrder(event.target.value === "ending" ? "ending" : "checked")}
                  className="min-h-11 max-w-full rounded-lg border border-[#CFE0D0] bg-white px-2 text-base text-[#315B42] sm:text-sm">
                  <option value="checked">{tx("Recently checked")}</option>
                  <option value="ending">{tx("Ending soonest")}</option>
                </select>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-2">{renderPublicListingCards(publicDeals)}</div>
          </div>}
          {publicActivities.length > 0 && <div><h3 className="mb-3 font-comfortaa text-sm font-bold text-[#416B4A]">{tx("Local Activities")}</h3><div className="grid gap-3 md:grid-cols-2">{renderPublicListingCards(publicActivities)}</div>{view === "discover" && <div className="mt-3 flex flex-wrap gap-2"><a href="https://www.meetup.com/find/ca--vancouver/dogs/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-bold text-[#3F7652] hover:bg-[#F7FBF7]">{tx("Browse more on Meetup") + " "}<ArrowUpRight className="size-3.5" /></a><a href="https://www.eventbrite.ca/d/canada--vancouver/dog-events/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-bold text-[#3F7652] hover:bg-[#F7FBF7]">{tx("Browse more on Eventbrite") + " "}<ArrowUpRight className="size-3.5" /></a></div>}</div>}
        </section>}

        {view === "discover" && (category === "all" || category === "products") && !search.trim() && (
          <section className="my-6 rounded-2xl border border-[#E4EADF] bg-white p-4 sm:p-5">
            <h2 className="font-comfortaa text-base font-bold text-[#315B42]">{tx("More local store sales")}</h2>
            <p className="mt-1 text-sm text-[#58715D]">{tx("Check each store’s website for prices, stock and delivery.")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {storeSales.map(store => <a key={store.url} href={store.url} rel="noopener noreferrer" target="_blank"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#CFE0D0] px-3 text-sm font-semibold text-[#315B42] hover:bg-[#F7FBF7]">
                {store.name}<ArrowUpRight aria-hidden="true" className="size-4" />
              </a>)}
            </div>
          </section>
        )}

        <div className="mt-5 flex flex-wrap justify-center gap-3"><Link to="/account/companion" className="inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#315F42]">{tx("Open Pet Companion") + " "}<ArrowRight className="size-4" aria-hidden="true" /></Link><Link to="/grooming" className="inline-flex items-center gap-2 rounded-lg border border-[#CFE0D0] bg-white px-4 py-2.5 text-sm font-bold text-[#3F7652] hover:bg-[#F7FBF7]"><Store className="size-4" aria-hidden="true" />{" " + tx("Browse grooming")}</Link></div>
      </AccountContentContainer>

      {selectedOffer && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) closeOffer();
          }}
        >
          <DialogContent
            showCloseButton={false}
            overlayClassName="z-[60] bg-[#183322]/35"
            className="pet-care-theme top-auto bottom-0 z-[61] block max-h-[90dvh] w-full max-w-lg translate-y-0 overflow-y-auto overscroll-contain rounded-t-2xl rounded-b-none border-0 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] [overflow-wrap:anywhere] sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-6"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              offerTrigger.current?.focus({ preventScroll: true });
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#4E8060]">
                  {selectedOffer.partner} · {selectedOffer.region}
                </p>
                <OfferPromotionLabel promoted={selectedOffer.promoted} sponsored={selectedOffer.sponsored} />
                <DialogTitle className="mt-2 font-comfortaa text-lg font-bold text-[#315B42]">
                  {selectedOffer.title}
                </DialogTitle>
              </div>
              <button
                type="button"
                onClick={closeOffer}
                aria-label={tx("Close offer details")}
                className="rounded-full p-2 text-[#718174] hover:bg-[#F1F8F1]"
              >
                <X className="size-5" />
              </button>
            </div>
            <DialogDescription className="mt-4 text-sm leading-6 text-[#66796A]">{selectedOffer.details}</DialogDescription>
            {selectedOffer.endsAt && <time dateTime={selectedOffer.endsAt} className="mt-2 block text-xs font-semibold text-[#416B4A]">
              {tx("Expires {0}", publicListingDate(selectedOffer.endsAt, "deal"))}
            </time>}
            {selectedOffer.pointsCost ? (
              <p className="mt-3 rounded-lg bg-[#FFF6E5] p-3 text-xs leading-5 text-[#765A24]">
                {tx("This coupon costs") + " "}<strong>{selectedOffer.pointsCost}{" " + tx("Paw Points")}</strong>{tx(". Your")}{" "}
                {previewMode ? tx("preview") : tx("current")}{" " + tx("balance is") + " "}{samplePointsBalance}{" " + tx("points.")}
              </p>
            ) : null}
            <p className="mt-3 rounded-lg bg-[#F7FBF7] p-3 text-xs leading-5 text-[#66796A]">
              {previewMode
                ? tx("Sample offer only. Saving or redeeming it here does not contact the partner or reserve a service.")
                : tx("Check the offer terms and expiry before claiming. At checkout, the partner applies the discount manually and marks your coupon code as used in their Mutopia workspace.")}
            </p>
            {pendingClaim && (
              <p role="status" className="mt-3 break-words text-sm font-semibold text-[#416B4A]">{pendingClaim.title} · {tx("Saving…")}</p>
            )}
            {confirmingRedemption && (
              <div className="mt-3 rounded-lg border border-[#E7D8B6] bg-[#FFFCF5] p-3 text-xs leading-5 text-[#765A24]">
                {previewMode
                  ? tx("Confirm using {0} sample Paw Points for this coupon?", selectedOffer.pointsCost)
                  : tx("Confirm using {0} Paw Points? Points are deducted now. If unused, the coupon expires within 30 days or at the offer end date, whichever comes first. Your points are then returned.", selectedOffer.pointsCost)}
              </div>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={closeOffer}
                className="rounded-lg border border-[#CFE0D0] px-4 py-2.5 text-sm font-semibold text-[#58715D]"
              >
                {tx("Close")}
              </button>
              {selectedOffer.pointsCost ? (
                confirmingRedemption ? (
                  <>
                    {!claimingOpenCoupon && (
                      <button
                        type="button"
                        onClick={() => setConfirmingRedemption(false)}
                        className="rounded-lg border border-[#CFE0D0] px-4 py-2.5 text-sm font-semibold text-[#58715D]"
                      >
                        {tx("Not now")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => redeemOffer(selectedOffer)}
                      disabled={
                        claimBusy ||
                        savedIds.includes(selectedOffer.id) ||
                        selectedOffer.remainingClaims === 0 ||
                        samplePointsBalance < selectedOffer.pointsCost
                      }
                      className="rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {tx("Confirm claim")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingRedemption(true)}
                    disabled={
                      claimBusy ||
                      selectedOffer.remainingClaims === 0 ||
                      savedIds.includes(selectedOffer.id) ||
                      samplePointsBalance < selectedOffer.pointsCost
                    }
                    className="rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savedIds.includes(selectedOffer.id)
                      ? tx("Already in wallet")
                      : samplePointsBalance < selectedOffer.pointsCost
                        ? tx("Not enough Paw Points")
                        : tx("Claim · {0} points", selectedOffer.pointsCost)}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={claimBusy || savedIds.includes(selectedOffer.id) || selectedOffer.remainingClaims === 0}
                  onClick={() => saveOffer(selectedOffer)}
                  className="rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white"
                >
                  {tx("Save coupon")}
                </button>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
      <span className="sr-only">{tx("Selected category:") + " "}{tx(category)}</span>
    </div>
  );
}
