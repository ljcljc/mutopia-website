import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Building2, Store } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LoginModal } from "@/components/auth/LoginModal";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { useAuthStore } from "@/components/auth/authStore";
import { createOrUpdatePartnerProfile, getMyPartnerProfile, getStoreVisit } from "@/lib/api";

const partnerTypes = ["salon", "veterinary", "daycare", "boarding", "training", "pet_retail", "activity", "other_service"] as const;
type SettablePartnerType = typeof partnerTypes[number];
const partnerTypeLabels: Record<SettablePartnerType, string> = {
  salon: "In-store grooming salon",
  veterinary: "Veterinary clinic",
  daycare: "Daycare",
  boarding: "Boarding",
  training: "Training",
  pet_retail: "Pet retail",
  activity: "Pet activities & events",
  other_service: "Other pet service",
};

export default function PartnerSetup() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedType = searchParams.get("partner_type") as SettablePartnerType | null;
  const partnerType: SettablePartnerType = requestedType && partnerTypes.includes(requestedType) ? requestedType : "salon";
  const isSalon = partnerType === "salon";
  const partnerInviteCode = searchParams.get("partner_invite_code")?.trim().toUpperCase() || "";
  const ownerInviteCode = searchParams.get("owner_invite_code")?.trim().toUpperCase() || "";
  const storeVisitClaimToken = searchParams.get("store_visit_claim_token")?.trim() || "";
  const storeVisitToken = searchParams.get("store_visit_token")?.trim() || "";
  const userInfo = useAuthStore((state) => state.userInfo);
  const linking = Boolean(storeVisitToken || storeVisitClaimToken);
  const [reportId, setReportId] = useState<number>();
  const waitingForReport = Boolean(storeVisitToken && !reportId);
  const [businessName, setBusinessName] = useState("");
  const [contactEmail, setContactEmail] = useState(userInfo?.email ?? "");
  const [address, setAddress] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!userInfo?.id) return;
    setLoadingProfile(true);
    void getMyPartnerProfile()
      .then((profile) => {
        if (profile.partner_type === partnerType) {
          setBusinessName(profile.business_name);
          setContactEmail(profile.contact_email);
          setAddress(profile.address);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoadingProfile(false));
  }, [userInfo?.id, partnerType]);

  useEffect(() => {
    if (!storeVisitToken) return;
    let active = true;
    void getStoreVisit(storeVisitToken)
      .then((visit) => {
        if (!active) return;
        if (visit.status !== "submitted") {
          setError("Finish the grooming report before linking it to your salon.");
          return;
        }
        setReportId(visit.id);
        setBusinessName((current) => current || visit.store_name || "");
        setContactEmail((current) => current || visit.store_email || userInfo?.email || "");
        setAddress((current) => current || visit.store_address || "");
      })
      .catch(() => {
        if (active) setError("This report link is unavailable. Check the original link or use the salon invitation email.");
      });
    return () => { active = false; };
  }, [storeVisitToken, userInfo?.email]);

  const savePartnerProfile = async () => {
    if (!useAuthStore.getState().userInfo?.id) { setLoginOpen(true); return; }
    if (!businessName.trim()) {
      setError("Enter your business name to continue.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setError("Enter a valid contact email, for example salon@example.com.");
      return;
    }
    setSaving(true); setError("");
    try {
      const saved = await createOrUpdatePartnerProfile({
        partner_type: partnerType,
        business_name: businessName.trim(),
        contact_email: contactEmail.trim(),
        address: address.trim(),
        ...(partnerInviteCode ? { partner_invite_code: partnerInviteCode } : {}),
        ...(ownerInviteCode ? { owner_invite_code: ownerInviteCode } : {}),
        ...(storeVisitToken ? { store_visit_token: storeVisitToken } : {}),
        ...(storeVisitClaimToken ? { store_visit_claim_token: storeVisitClaimToken } : {}),
      });
      const id = saved.linked_visit_id ?? reportId;
      const destination = id ? `/partner/workspace?tab=visits&visit_id=${id}` : "/partner/workspace?tab=visits";
      navigate(linking ? destination : "/partner/workspace", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not save the partner account.");
    } finally { setSaving(false); }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (waitingForReport || saving || loadingProfile) return;
    if (!userInfo?.id) { setLoginOpen(true); return; }
    await savePartnerProfile();
  };

  return (
    <div className="pet-care-theme min-h-full w-full">
      <AccountContentContainer className="mx-auto w-full max-w-4xl px-5 py-8 sm:px-6 sm:py-12">
        <header className="mb-6 max-w-2xl"><p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[.13em] text-[#4E8060]"><Building2 className="size-4" /> {partnerTypeLabels[partnerType]} partner setup</p><h1 className="font-comfortaa text-2xl font-bold text-[#315B42] sm:text-3xl">Set up your {isSalon ? "salon" : "partner"} workspace</h1><p className="mt-3 text-sm leading-6 text-[#66796A]">{linking ? "Register with your salon email or sign in. If you already have a salon workspace, your saved business details will stay the same." : "Use your existing Mutopia login. Your pet-parent account stays available, and your partner workspace adds local offers and Boost Credits."}</p></header>
        <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-2xl border border-[#D8E8D9] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3 rounded-xl bg-[#F7FBF7] p-4 text-sm leading-6 text-[#58715D]"><Store className="mt-1 size-5 shrink-0 text-[#4F8060]" /><p>{storeVisitToken || storeVisitClaimToken ? "Your submitted grooming report will be linked to this salon workspace. You can view the pet profile, service record and salon offers from the same partner dashboard." : isSalon ? "Salon reports you have completed can be linked to this account. You can then keep grooming visit records and publish offers for nearby pet families." : "Publish local services, products, or activities for nearby pet families and earn Boost Credits when customers use your offers."}</p></div>
          {error && <p role="alert" className="rounded-lg bg-[#FFF5F1] px-3 py-2 text-sm text-[#9B4E35]">{error}</p>}
          {storeVisitClaimToken && !userInfo?.id && (
            <button type="button" className="text-sm font-bold text-[#315B42] underline" onClick={() => setLoginOpen(true)}>
              Already have a salon workspace? Sign in to use your saved details
            </button>
          )}
          <label className="block text-sm font-semibold text-[#45634D]">Business name *<input required maxLength={160} value={businessName} onChange={(event) => setBusinessName(event.target.value)} className="mt-1.5 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 font-normal" /></label>
          <label className="block text-sm font-semibold text-[#45634D]">Contact email *<input required type="email" maxLength={254} value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} className="mt-1.5 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 font-normal" /><span className="mt-1 block text-xs font-normal text-[#829184]">Use a valid email address for partner account notices.</span></label>
          <label className="block text-sm font-semibold text-[#45634D]">Address or service area<input maxLength={255} value={address} onChange={(event) => setAddress(event.target.value)} className="mt-1.5 block w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 font-normal" /></label>
          {partnerInviteCode && <p className="rounded-lg bg-[#F1F8F1] px-3 py-2 text-xs text-[#58715D]">Partner invitation code {partnerInviteCode} will be attached to this new partner account.</p>}
          {ownerInviteCode && <p className="rounded-lg bg-[#F1F8F1] px-3 py-2 text-xs text-[#58715D]">Pet-parent invitation code {ownerInviteCode} will be credited after a customer uses your first offer.</p>}
          {!userInfo?.id && <p className="text-xs text-[#718174]">{linking ? "Use the email for the account that will manage this salon." : "Sign in or register to open your partner workspace."}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2"><Link to={storeVisitToken ? `/grooming/check-in/complete?token=${encodeURIComponent(storeVisitToken)}` : "/partner/join"} className="text-sm font-semibold text-[#66796A]">{storeVisitToken ? "Back to grooming report" : "Back"}</Link><button type="submit" disabled={saving || loadingProfile || waitingForReport} className="inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{waitingForReport ? (error ? "Report unavailable" : "Loading salon details…") : saving ? "Saving…" : !userInfo?.id ? "Register or sign in" : linking ? "Link report to salon" : "Save partner workspace"}<ArrowRight className="size-4" /></button></div>
        </form>
      </AccountContentContainer>
      <LoginModal open={loginOpen} onOpenChange={setLoginOpen} onSuccess={() => { setLoginOpen(false); if (!storeVisitClaimToken || businessName.trim()) void savePartnerProfile(); }}><span /></LoginModal>
    </div>
  );
}
