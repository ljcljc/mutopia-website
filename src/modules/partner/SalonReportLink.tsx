import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Store } from "lucide-react";
import { LoginModal } from "@/components/auth/LoginModal";
import { useAuthStore } from "@/components/auth/authStore";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import {
  checkSalonReportLink, createOrUpdatePartnerProfile, getMyPartnerProfile, getStoreVisit,
  type MeOut, type PartnerProfileOut, type StoreVisitOut,
} from "@/lib/api";
import { salonNeedsReview } from "@/lib/salonReport";
import { HttpError } from "@/lib/http";

type Account = Pick<MeOut, "id" | "email">;
type Details = Pick<PartnerProfileOut, "business_name" | "contact_email" | "address">;
type Review = {
  mode: "review";
  visit: StoreVisitOut | null;
  salon: PartnerProfileOut | null;
};
type Step = { mode: "checking" | "guest" } | Review
  | { mode: "blocked" | "retry"; message: string };

const primary = "min-h-11 rounded-lg bg-[#3F7652] px-4 py-3 text-sm font-bold text-white disabled:opacity-60";
const input = "mt-1.5 block w-full rounded-lg border border-[#D8E8D9] bg-white px-3 py-2.5 font-normal";
const invalid = "Open the original report link or the invitation email to connect a single grooming report.";
const expired = "This link may be expired or already used. Check your salon workspace or ask the person who completed the report for help.";

function NewSalonFields({ details }: { details: Details }) {
  const tx = useSiteText();
  return <div className="space-y-4 text-sm font-semibold text-[#45634D]">
    <label className="block">{tx("Business name *")}
      <input className={input} name="business_name" required maxLength={160} defaultValue={details.business_name} />
    </label>
    <label className="block">{tx("Contact email *")}
      <input className={input} name="contact_email" required type="email" maxLength={254} defaultValue={details.contact_email} />
    </label>
    <label className="block">{tx("Address or service area")}
      <input className={input} name="address" maxLength={255} defaultValue={details.address} />
    </label>
  </div>;
}

// The parent remounts this flow for every new link or account. Authentication
// only opens the review step. The signed-in salon must confirm the association.
export default function SalonReportLink({ account, params }: { account: Account | null; params: URLSearchParams }) {
  const tx = useSiteText();
  const navigate = useNavigate();
  const qr = params.get("store_visit_token")?.trim() ?? "";
  const invitation = params.get("store_visit_claim_token")?.trim() ?? "";
  const valid = params.getAll("store_visit_token").length + params.getAll("store_visit_claim_token").length === 1
    && !!(qr || invitation) && params.getAll("partner_type").every(type => type === "salon");
  const [step, setStep] = useState<Step>({ mode: "checking" });
  const [loginOpen, setLoginOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [canCheck, setCanCheck] = useState(false);
  const [checkingLink, setCheckingLink] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");
  const inFlight = useRef(false);
  const active = useRef(false);
  const userId = account?.id;

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    const { signal } = controller;
    const check = async (): Promise<Step> => {
      if (!valid) return { mode: "blocked", message: invalid };
      // Email invitations are single-use. Only the confirmed POST can redeem one.
      const visit = qr ? await getStoreVisit(qr, signal) : null;
      if (visit && visit.status !== "submitted") {
        return { mode: "blocked", message: "Finish the grooming check before linking the report." };
      }
      if (visit?.partner_claimed) {
        return { mode: "blocked", message: "This visit is already linked. Sign in to the linked salon workspace to see it." };
      }
      if (!userId || signal.aborted) return { mode: "guest" };
      const salon = await getMyPartnerProfile(signal).catch((reason: unknown) => {
        if (reason instanceof HttpError && reason.status === 404) return null;
        throw reason;
      });
      if (salon && salon.partner_type !== "salon") {
        return { mode: "blocked", message: "This account is set up for another service. Sign in with the account that manages the grooming salon." };
      }
      return { mode: "review", salon, visit };
    };
    void check().then(next => {
      if (!signal.aborted) setStep(next);
    }).catch(reason => {
      if (signal.aborted) return;
      setStep(reason instanceof HttpError && [404, 410].includes(reason.status)
        ? { mode: "blocked", message: expired }
        : { mode: "retry", message: "We couldn’t check the salon and report. Check your connection and try again." });
    });
    return () => {
      active.current = false;
      controller.abort();
    };
  }, [attempt, qr, userId, valid]);

  const sameAccount = () => active.current && userId && userId === useAuthStore.getState().userInfo?.id;

  const checkLink = async () => {
    if (!valid || inFlight.current || !sameAccount()) return;
    inFlight.current = true;
    setCheckingLink(true);
    setCheckMessage("");
    try {
      const result = await checkSalonReportLink(qr ? { store_visit_token: qr } : { store_visit_claim_token: invitation });
      if (!sameAccount()) return;
      const id = result.linked_visit_id;
      if (id && Number.isSafeInteger(id) && id > 0 &&
          !(step.mode === "review" && step.visit && step.visit.id !== id)) {
        navigate(`/partner/workspace?tab=visits&visit_id=${id}`, { replace: true });
      } else {
        setCheckMessage(tx("No matching report confirmed for this salon. Check your workspace and the original link."));
      }
    } catch {
      if (sameAccount()) setCheckMessage(tx("Couldn’t check the status. Try again when you’re connected."));
    } finally {
      inFlight.current = false;
      if (active.current) setCheckingLink(false);
    }
  };

  const confirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step.mode !== "review" || inFlight.current || !sameAccount()) return;
    const data = new FormData(event.currentTarget);
    const field = (key: keyof Details) => (step.salon?.[key] ?? String(data.get(key) ?? "")).trim();
    const businessName = field("business_name");
    const contactEmail = field("contact_email");
    if (!businessName) return setError(tx("Enter your salon name."));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      return setError("Enter a valid contact email, for example salon@example.com.");
    }
    const partnerCode = params.get("partner_invite_code")?.trim().toUpperCase();
    const ownerCode = params.get("owner_invite_code")?.trim().toUpperCase();
    inFlight.current = true;
    setSaving(true);
    setCanCheck(false);
    setCheckMessage("");
    setError("");
    try {
      const result = await createOrUpdatePartnerProfile({
        partner_type: "salon",
        business_name: businessName,
        contact_email: contactEmail,
        address: field("address"),
        ...(partnerCode ? { partner_invite_code: partnerCode } : {}),
        ...(ownerCode ? { owner_invite_code: ownerCode } : {}),
        ...(qr ? { store_visit_token: qr } : { store_visit_claim_token: invitation }),
      });
      if (!sameAccount()) return;
      const id = result.linked_visit_id;
      if (!id || !Number.isSafeInteger(id) || id < 1 || (step.visit && step.visit.id !== id)) {
        setCanCheck(true);
        setStep({ mode: "blocked", message: "We couldn’t verify this report. Check your salon workspace before trying again." });
        return;
      }
      navigate(`/partner/workspace?tab=visits&visit_id=${id}`, { replace: true });
    } catch (reason) {
      if (!sameAccount()) return;
      setCanCheck(!(reason instanceof HttpError && reason.status === 400));
      if (reason instanceof HttpError && [404, 409, 410].includes(reason.status)) {
        setStep({ mode: "blocked", message: reason.status === 409
          ? "This report or account is already linked. Check the salon workspace before trying again." : expired });
      } else {
        setError(reason instanceof HttpError && reason.status === 400
          ? reason.message : tx("We couldn’t confirm the link. Check your salon workspace before trying again."));
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return <div className="pet-care-theme min-h-full w-full">
    <AccountContentContainer className="mx-auto w-full max-w-2xl px-5 py-8 sm:py-12">
      <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4E8060]"><Store className="size-4" />{" " + tx("In-store grooming")}</p>
      <h1 className="font-comfortaa text-2xl font-bold text-[#315B42]">{tx("Keep this report for your salon")}</h1>
      <p className="mt-3 text-sm leading-6 text-[#58715D]">{tx("Save this visit with the pet’s profile for future appointments. Your salon can also reach local pet families and promote services and products.")}</p>
      <section className="my-5 space-y-4 break-words [overflow-wrap:anywhere] rounded-2xl border border-[#D8E8D9] bg-white p-5 text-sm leading-6 text-[#45634D] shadow-sm">
        {step.mode === "checking" && <p role="status">{tx("Checking salon details…")}</p>}
        {step.mode === "guest" && <>
          <p>{tx("Use the Mutopia account that manages your salon, or create one. You’ll review the salon before linking the report.")}</p>
          <button type="button" className={primary} onClick={() => setLoginOpen(true)}>{tx("Register or sign in")}</button>
          <LoginModal open={loginOpen} onOpenChange={setLoginOpen} onSuccess={() => setLoginOpen(false)}><span /></LoginModal>
        </>}
        {(step.mode === "blocked" || step.mode === "retry") && <p role="alert">{step.message}</p>}
        {step.mode === "retry" && <button className={primary} type="button" onClick={() => {
          setStep({ mode: "checking" });
          setAttempt(value => value + 1);
        }}>{tx("Try again")}</button>}
        {step.mode === "review" && <form className="space-y-4" onSubmit={event => void confirm(event)} noValidate>
          <p>{tx("Signed in as") + " "}<strong>{account?.email}</strong></p>
          {step.visit && <p>{tx("Grooming report for") + " "}<strong>{step.visit.pet_name}</strong>{" " + tx("at") + " "}{step.visit.store_name}</p>}
          {step.visit && step.salon && salonNeedsReview(step.visit, step.salon) && (
            <div role="alert" className="space-y-1 rounded-xl bg-[#FFF5F1] p-4 text-[#803D2A] [overflow-wrap:anywhere]">
              <p className="font-bold">{tx("The report and workspace details differ.")}</p>
              {step.visit.store_email && <p>{step.visit.store_email}</p>}
              {step.visit.store_address && <p>{step.visit.store_address}</p>}
              <p>{tx("Only link this report if the workspace below is the salon that provided the service. Otherwise, go back and email the salon owner.")}</p>
            </div>
          )}
          {step.salon ? <div className="space-y-1 rounded-xl bg-[#F7FBF7] p-4">
            <h2 className="text-lg font-bold text-[#315B42]">{step.salon.business_name}</h2>
            <p>{step.salon.contact_email}</p>
            {step.salon.address && <p>{step.salon.address}</p>}
            <p>{tx("Your saved business details will stay the same.")}</p>
          </div> : <>
            <h2 className="font-bold">{tx("Confirm your new salon details")}</h2>
            <NewSalonFields details={{
              business_name: step.visit?.store_name ?? "",
              contact_email: step.visit?.store_email || account?.email || "",
              address: step.visit?.store_address ?? "",
            }} />
          </>}
          {error && <p role="alert" className="text-[#9B4E35]">{tx(error)}</p>}
          <button type="submit" className={primary} disabled={saving || checkingLink}>{saving ? tx("Linking…") : tx("Link report to salon")}</button>
        </form>}
        {valid && userId && canCheck && <div className="space-y-2">
          <p>{tx("Check whether this report was saved without submitting it again.")}</p>
          <button type="button" className={primary} disabled={saving || checkingLink} onClick={() => void checkLink()}>
            {checkingLink ? tx("Checking link…") : tx("Check link status")}
          </button>
          {checkMessage && <p role="status">{checkMessage}</p>}
        </div>}
        {((valid && step.mode === "blocked") || error) && <Link className="font-bold underline" to="/partner/workspace?tab=visits">{tx("Open salon workspace")}</Link>}
      </section>
      <Link className="text-sm font-semibold text-[#45634D]" to={valid && qr ? `/grooming/check-in/complete?token=${encodeURIComponent(qr)}` : "/partner/join"}>
        {valid && qr ? tx("Back to grooming report") : tx("Back to partners")}
      </Link>
    </AccountContentContainer>
  </div>;
}
