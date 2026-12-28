import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Building2, Store } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LoginModal } from "@/components/auth/LoginModal";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { useAuthStore } from "@/components/auth/authStore";
import {
  createOrUpdatePartnerProfile,
  getMyPartnerProfile,
  type MeOut,
  type PartnerProfileOut,
} from "@/lib/api";
import { HttpError } from "@/lib/http";
import SalonReportLink from "./SalonReportLink";

const partnerTypes = [
  "salon",
  "veterinary",
  "daycare",
  "boarding",
  "training",
  "pet_retail",
  "activity",
  "other_service",
] as const;
type SettablePartnerType = (typeof partnerTypes)[number];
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
  const [searchParams] = useSearchParams();
  const userInfo = useAuthStore((state) => state.userInfo);
  if (searchParams.has("store_visit_token") || searchParams.has("store_visit_claim_token")) {
    return (
      <SalonReportLink
        key={JSON.stringify([userInfo?.id, searchParams.toString()])}
        account={userInfo}
        params={searchParams}
      />
    );
  }
  return (
    <PartnerProfileEditor
      key={JSON.stringify([userInfo?.id, searchParams.toString()])}
      account={userInfo}
      params={searchParams}
    />
  );
}

type Account = Pick<MeOut, "id" | "email">;
type Details = Pick<PartnerProfileOut, "business_name" | "contact_email" | "address">;
type Profile = PartnerProfileOut | null;
const action =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60";

async function readProfile(signal: AbortSignal): Promise<Profile> {
  try {
    const profile = await getMyPartnerProfile(signal);
    if (
      !Number.isSafeInteger(profile?.id) ||
      profile.id < 1 ||
      !profile.partner_type ||
      (profile.revision !== undefined && (typeof profile.revision !== "string" || !profile.revision.trim())) ||
      [profile.business_name, profile.contact_email, profile.address].some(
        (field) => typeof field !== "string",
      )
    ) {
      throw new Error("Incomplete partner profile");
    }
    return profile;
  } catch (reason) {
    if (reason instanceof HttpError && reason.status === 404) return null;
    throw reason;
  }
}

function matches(profile: Profile, details: Details) {
  return (
    profile?.business_name === details.business_name &&
    profile.contact_email === details.contact_email &&
    profile.address === details.address
  );
}

function unchanged(before: Profile, now: Profile) {
  if (!before || !now) return before === now;
  return before.id === now.id && before.revision === now.revision
    && before.partner_type === now.partner_type && matches(now, before);
}

function PartnerProfileEditor({ account, params }: { account: Account | null; params: URLSearchParams }) {
  const tx = useSiteText();
  const navigate = useNavigate();
  const requestedType = params.get("partner_type") as SettablePartnerType | null;
  const partnerType = requestedType && partnerTypes.includes(requestedType) ? requestedType : "salon";
  const isSalon = partnerType === "salon";
  const [configureServices, setConfigureServices] = useState(false);
  const userId = account?.id;
  const [profile, setProfile] = useState<Profile>();
  const [attempt, setAttempt] = useState(0);
  const [lookupFailed, setLookupFailed] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const defaultEmail = useRef(account?.email ?? "");
  const [address, setAddress] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const session = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const partnerInviteCode = profile === null ? params.get("partner_invite_code")?.trim().toUpperCase() : "";
  const ownerInviteCode = profile === null ? params.get("owner_invite_code")?.trim().toUpperCase() : "";

  // A signed-in visitor is either editing one known profile or creating
  // a new one after a confirmed 404. A timeout must never open a blank form.
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    session.current = controller;
    void readProfile(controller.signal)
      .then((current) => {
        if (controller.signal.aborted) return;
        setBusinessName(current?.business_name ?? "");
        setContactEmail(current?.contact_email ?? defaultEmail.current);
        setAddress(current?.address ?? "");
        setProfile(current);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookupFailed(true);
      });
    return () => controller.abort();
  }, [userId, attempt]);

  const reload = () => {
    setLookupFailed(false);
    setError("");
    setConflict(false);
    setProfile(undefined);
    setAttempt((n) => n + 1);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const signal = session.current?.signal;
    const currentAccount = () => !signal?.aborted && userId === useAuthStore.getState().userInfo?.id;
    if (
      !userId ||
      !signal ||
      !currentAccount() ||
      inFlight.current ||
      profile === undefined ||
      conflict ||
      (profile && profile.partner_type !== partnerType)
    )
      return;
    const details = {
      business_name: businessName.trim(),
      contact_email: contactEmail.trim(),
      address: address.trim(),
    };
    if (!details.business_name) return setError(tx("Enter your business name to continue."));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.contact_email)) {
      return setError("Enter a valid contact email, for example salon@example.com.");
    }
    const confirmed = (saved: Profile) =>
      saved?.partner_type === partnerType &&
      Number.isSafeInteger(saved.id) &&
      saved.id > 0 &&
      (!profile || saved.id === profile.id) &&
      matches(saved, details);
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const latest = await readProfile(signal);
      if (!currentAccount()) return;
      if (!unchanged(profile, latest)) {
        setConflict(true);
        return;
      }
      let result: Profile;
      try {
        result = await createOrUpdatePartnerProfile({
          partner_type: partnerType,
          // A null version means "create only". Older profiles may not include a version.
          ...(profile === null ? { revision: null } : profile.revision ? { revision: profile.revision } : {}),
          ...details,
          ...(partnerInviteCode ? { partner_invite_code: partnerInviteCode } : {}),
          ...(ownerInviteCode ? { owner_invite_code: ownerInviteCode } : {}),
        });
      } catch (reason) {
        if (!currentAccount()) return;
        if (reason instanceof HttpError && reason.status === 400) return setError(reason.message);
        if (reason instanceof HttpError && reason.status === 409) return setConflict(true);
        // A dropped reply may hide a successful save. Check once, never replay the POST.
        result = await readProfile(signal).catch(() => null);
      }
      if (!currentAccount()) return;
      if (confirmed(result)) navigate(isSalon && configureServices ? "/grooming/requests?tab=rates" : "/partner/workspace", { replace: true });
      else setError(tx("We couldn’t confirm your changes. Check your workspace before trying again."));
    } catch {
      if (currentAccount())
        setError(tx("We couldn’t check your latest profile. Your edits are still here. Try saving again."));
    } finally {
      inFlight.current = false;
      if (currentAccount()) setSaving(false);
    }
  };
  return (
    <div className="pet-care-theme min-h-full w-full">
      <AccountContentContainer className="mx-auto w-full max-w-4xl px-5 py-8 sm:px-6 sm:py-12">
        <header className="mb-6 max-w-2xl">
          <p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[.13em] text-[#4E8060]">
            <Building2 className="size-4" /> {tx(partnerTypeLabels[partnerType])}{" " + tx("partner setup")}
          </p>
          <h1 className="font-comfortaa text-2xl font-bold text-[#315B42] sm:text-3xl">
            {profile ? tx("Edit") : tx("Set up")}{" " + tx("your") + " "}{isSalon ? tx("salon") : tx("partner")}{" " + tx("workspace")}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[#66796A]">
            {tx("Use your existing Mutopia login. Your pet-parent account stays available, and your partner workspace adds local offers and Boost Credits.")}
          </p>
        </header>
        <section className="space-y-4 break-words [overflow-wrap:anywhere] rounded-2xl border border-[#D8E8D9] bg-white p-5 text-sm leading-6 text-[#45634D] shadow-sm sm:p-6">
          {!userId ? (
            <>
              <p>
                {tx("Sign in with the account that manages your business, or create one. You’ll review your details before saving.")}
              </p>
              <button type="button" className={action} onClick={() => setLoginOpen(true)}>
                {tx("Register or sign in")}
              </button>
              <LoginModal open={loginOpen} onOpenChange={setLoginOpen} onSuccess={() => setLoginOpen(false)}>
                <span />
              </LoginModal>
            </>
          ) : lookupFailed ? (
            <>
              <p role="alert">
                {tx("We couldn’t check your existing workspace. Check your connection and try again.")}
              </p>
              <button type="button" className={action} onClick={reload}>
                {tx("Try again")}
              </button>
            </>
          ) : profile === undefined ? (
            <p role="status">{tx("Checking your business profile…")}</p>
          ) : profile && profile.partner_type !== partnerType ? (
            <>
              <p role="alert">
                {tx("This account already manages another service. Open that workspace or sign in with a different account.")}
              </p>
              <Link className={action} to="/partner/workspace">
                {tx("Open partner workspace")}
              </Link>
            </>
          ) : (
            <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl bg-[#F7FBF7] p-4 text-sm leading-6 text-[#58715D]">
                <Store className="mt-1 size-5 shrink-0 text-[#4F8060]" />
                <p>
                  {isSalon
                    ? tx("Salon reports you have completed can be linked to this account. You can then keep grooming visit records and publish offers for nearby pet families.")
                    : tx("Publish local services, products, or activities for nearby pet families and earn Boost Credits when customers use your offers.")}
                </p>
              </div>
              {error && (
                <p role="alert" className="rounded-lg bg-[#FFF5F1] px-3 py-2 text-sm text-[#9B4E35]">
                  {tx(error)}
                </p>
              )}
              <fieldset className="min-w-0 space-y-4" disabled={saving || conflict}>
                <label className="block text-sm font-semibold text-[#45634D]">
                  {tx("Business name *")}
                  <input
                    required
                    maxLength={160}
                    value={businessName}
                    onChange={(event) => setBusinessName(event.target.value)}
                    className="mt-1.5 block min-w-0 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 font-normal"
                  />
                </label>
                <label className="block text-sm font-semibold text-[#45634D]">
                  {tx("Contact email *")}
                  <input
                    required
                    type="email"
                    maxLength={254}
                    value={contactEmail}
                    onChange={(event) => setContactEmail(event.target.value)}
                    className="mt-1.5 block min-w-0 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 font-normal"
                  />
                  <span className="mt-1 block text-xs font-normal text-[#829184]">
                    {tx("Use a valid email address for partner account notices.")}
                  </span>
                </label>
                <label className="block text-sm font-semibold text-[#45634D]">
                  {tx("Address or service area")}
                  <input
                    maxLength={255}
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    className="mt-1.5 block min-w-0 w-full rounded-lg border border-[#D8E8D9] px-3 py-2.5 font-normal"
                  />
                </label>
                {isSalon && <label className="flex gap-2 items-start text-sm text-[#356845]"><input type="checkbox" checked={configureServices} onChange={e=>setConfigureServices(e.target.checked)}/>{tx("Set up salon or studio appointments after saving. You can also add approved at-your-door services.")}</label>}
                {partnerInviteCode && (
                  <p className="rounded-lg bg-[#F1F8F1] px-3 py-2 text-xs text-[#58715D]">
                    {tx("Partner invitation code") + " "}{partnerInviteCode}{" " + tx("will be attached to this new partner account.")}
                  </p>
                )}
                {ownerInviteCode && (
                  <p className="rounded-lg bg-[#F1F8F1] px-3 py-2 text-xs text-[#58715D]">
                    {tx("Pet-parent invitation code") + " "}{ownerInviteCode}{" " + tx("will be credited after a customer uses your first offer.")}
                  </p>
                )}
              </fieldset>
              {conflict ? (
                <div role="alert" className="space-y-3 rounded-lg bg-[#FFF5F1] p-4 text-[#803D2A]">
                  <p>
                    {tx("Your business profile changed since you opened this page. Your edits are still visible. Loading the latest profile will replace them.")}
                  </p>
                  <button type="button" className={action} onClick={reload}>
                    {tx("Load latest profile")}
                  </button>
                </div>
              ) : (
                <button type="submit" className={action} disabled={saving}>
                  {saving ? tx("Saving…") : tx("Save partner workspace")}
                  <ArrowRight className="size-4" aria-hidden />
                </button>
              )}
              {error && (
                <Link className="block font-bold underline" to="/partner/workspace">
                  {tx("Open partner workspace")}
                </Link>
              )}
            </form>
          )}
        </section>
        <Link to="/partner/join" className="mt-4 inline-block text-sm font-semibold text-[#66796A]">
          {tx("Back to partners")}
        </Link>
      </AccountContentContainer>
    </div>
  );
}
