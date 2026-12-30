import { useSiteText, uiText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { BrownOutlineButton, OrangeButton } from "@/components/common";
import { LoginModal } from "@/components/auth/LoginModal";
import { useAuthStore } from "@/components/auth/authStore";
import { Spinner } from "@/components/common/Spinner";
import { claimStoreVisitAsPartner, getMyPartnerProfile, getStoreVisit, updateStoreVisit, type StoreVisitOut } from "@/lib/api";
import { isVisitAccessDenied, salonNeedsReview } from "@/lib/salonReport";
import { HttpError } from "@/lib/http";
import { useSalonDraftAccess } from "@/hooks/useSalonDraftAccess";

export default function StoreCheckIn() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";
  return <SalonEntry key={token} token={token} />;
}

function SalonEntry({ token }: { token: string }) {
  const tx = useSiteText();
  const navigate = useNavigate();
  const userInfo = useAuthStore((state) => state.userInfo);
  const [visit, setVisit] = useState<StoreVisitOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [storeAddress, setStoreAddress] = useState("");
  const [storeEmail, setStoreEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMessage, setLoginMessage] = useState("");
  const [checkingPartner, setCheckingPartner] = useState(false);
  const edited = useRef<Partial<Pick<StoreVisitOut, "store_name" | "store_email" | "store_address">>>({});
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [conflict, setConflict] = useState("");
  const reviewOnly = useRef(false);
  const [linkAttempt, setLinkAttempt] = useState(0);
  const mounted = useRef(false);
  const userId = userInfo?.id;
  useSalonDraftAccess(token, visit);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let current = true;
    setLoading(true);
    getStoreVisit(token).then((result) => {
      if (!current) return;
      if (result.status !== "draft") {
        navigate(`/grooming/check-in/complete?token=${encodeURIComponent(token)}`, { replace: true });
        return;
      }
      setVisit(result);
      setStoreName(result.store_name || "");
      setStoreAddress(result.store_address || "");
      setStoreEmail(result.store_email || "");
    }).catch((error) => {
      if (!current) return;
      if (isVisitAccessDenied(error)) {
        navigate("/grooming/check-in", { replace: true });
        return;
      }
      setVisit(null);
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [navigate, token, loadAttempt]);

  // The login modal updates the auth store before its delayed success callback.
  // Use one trigger for both returning and newly signed-in salon accounts.
  useEffect(() => {
    setLoginMessage("");
    if (!userId || !visit || !token || visit.partner_claimed || reviewOnly.current || conflict) {
      setCheckingPartner(false);
      return;
    }
    let current = true;
    setCheckingPartner(true);
    const controller = new AbortController();
    const stillHere = () => current && userId === useAuthStore.getState().userInfo?.id;
    const linkSalon = async () => {
      try {
        const profile = await getMyPartnerProfile(controller.signal);
        if (!stillHere()) return;
        if (profile.partner_type !== "salon") {
          setLoginMessage(uiText("This account is not set up as a salon. You can still complete the report below."));
          return;
        }
        if (!profile.id || !profile.business_name?.trim() || !profile.contact_email?.trim()) {
          setLoginMessage(uiText("We couldn’t confirm the salon details. You can still complete this report below."));
          return;
        }
        if (salonNeedsReview(visit, profile) || salonNeedsReview(edited.current, profile)) {
          setLoginMessage(uiText("The salon details differ from the signed-in workspace. Continue below without linking. You can review the salon after submitting."));
          return;
        }
        const result = await claimStoreVisitAsPartner(token);
        if (!stillHere()) return;
        if (!result?.ok || result.partner?.id !== profile.id) {
          setLoginMessage(uiText("We couldn’t confirm the salon link. Check the account before continuing."));
          return;
        }
        navigate(`/grooming/check-in/inspection?token=${encodeURIComponent(token)}`, { replace: true });
      } catch (error) {
        if (!current) return;
        if (error instanceof HttpError && error.status === 404) {
          setLoginMessage(uiText("No salon profile was linked. You can finish the report and connect your salon afterward."));
        } else {
          setLoginMessage(error instanceof Error ? error.message : uiText("Could not link your salon. You can still finish the report below."));
        }
      } finally {
        if (current) setCheckingPartner(false);
      }
    };
    void linkSalon();
    return () => { current = false; controller.abort(); };
  }, [navigate, token, visit, userId, linkAttempt, conflict]);

  // Re-reading after a conflict must not silently claim the newly loaded visit.
  const reviewSaved = async () => {
    if (!token || !visit || saving) return;
    setSaving(true);
    try {
      const latest = await getStoreVisit(token);
      if (!mounted.current) return;
      if (latest.id !== visit.id || latest.pet_id !== visit.pet_id) throw new Error("Visit changed");
      if (latest.status === "submitted") {
        navigate(`/grooming/check-in/complete?token=${encodeURIComponent(token)}`, { replace: true });
        return;
      }
      if (latest.status !== "draft") throw new Error("Unavailable");
      reviewOnly.current = true;
      edited.current = {};
      setVisit(latest);
      setStoreName(latest.store_name || "");
      setStoreAddress(latest.store_address || "");
      setStoreEmail(latest.store_email || "");
      setEmailError("");
      setConflict("");
    } catch (error) {
      if (mounted.current && isVisitAccessDenied(error)) {
        navigate("/grooming/check-in", { replace: true });
        return;
      }
      if (mounted.current) setConflict("We couldn’t reload the saved details. Your entries are still here. Check your connection or ask the owner for a new QR code.");
    } finally {
      if (mounted.current) setSaving(false);
    }
  };

  const continueToReport = async () => {
    if (!token || !visit || saving || checkingPartner || conflict) return;
    if (!storeName.trim()) {
      toast.error(tx("Enter the salon name to continue."));
      return;
    }
    if (!storeEmail.trim()) {
      setEmailError(tx("Enter the salon’s contact email to continue."));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(storeEmail.trim())) {
      setEmailError("Enter a valid email address, for example salon@example.com.");
      return;
    }
    setEmailError("");
    setSaving(true);
    try {
      await updateStoreVisit(token, {
        ...(visit.draft_version ? { expected_draft_version: visit.draft_version } : {}),
        store_name: storeName.trim(),
        store_address: storeAddress.trim(),
        store_email: storeEmail.trim(),
      });
      if (mounted.current) navigate(`/grooming/check-in/inspection?token=${encodeURIComponent(token)}`);
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof HttpError && [404, 409, 410].includes(error.status)) {
        setConflict(error.status === 409
          ? "This visit changed on another device. Reviewing the saved details will replace your entries."
          : "This visit may be finished or expired. Review the saved details before continuing.");
      } else if (error instanceof HttpError && error.status === 400 && /email/i.test(error.message)) {
        setEmailError("Enter a valid email address, for example salon@example.com.");
      } else {
        toast.error(error instanceof Error ? error.message : tx("Could not save the salon information. Please try again."));
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex min-h-[60vh] items-center justify-center"><Spinner /></div>;
  }

  if (!token || !visit) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <h2 className="font-comfortaa text-[22px] font-bold text-[#4a3c2a]">{tx("This visit link is unavailable")}</h2>
        <p className="max-w-[380px] text-[14px] text-[#64748B]">
          {token ? tx("Check your connection and try again. If the link has expired, ask the owner for a new QR code.") : tx("Ask the pet owner to create a new store visit QR code.")}
        </p>
        {token && (
          <button type="button" onClick={() => setLoadAttempt((n) => n + 1)}
            className="min-h-11 rounded-xl bg-[#315B42] px-5 text-sm font-bold text-white">
            {tx("Try again")}
          </button>
        )}
      </div>
    );
  }

  if (visit.partner_claimed) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-5 text-center text-[#315B42] [overflow-wrap:anywhere]">
        <h2 className="font-comfortaa text-xl font-bold">{tx("{0}’s report is already linked", visit.pet_name)}</h2>
        <p className="text-sm leading-6">{tx("This visit belongs to") + " "}<strong>{visit.store_name}</strong>{tx(". If this isn’t your salon, ask the pet owner for a new QR code.")}</p>
        <OrangeButton onClick={() => navigate(`/grooming/check-in/inspection?token=${encodeURIComponent(token)}`)}>{tx("Continue to grooming check")}</OrangeButton>
        <BrownOutlineButton onClick={() => navigate("/")}>{tx("Cancel")}</BrownOutlineButton>
      </main>
    );
  }

  return (
    <div className="flex min-h-[60vh] flex-col items-center gap-5 px-4 py-10">
      <div className="flex w-full max-w-[440px] flex-col items-center gap-2 text-center [overflow-wrap:anywhere]">
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#6A9B6D]">{tx("In-store grooming")}</p>
        <h2 className="font-comfortaa text-[22px] font-bold text-[#4a3c2a]">{tx("Start {0}’s report", visit.pet_name)}</h2>
        <p className="text-[14px] text-[#64748B]">
          {tx("No account is needed. If the details match your signed-in salon, we’ll link the visit automatically. You can also connect a salon after submitting.")}
        </p>
      </div>

      <div className="w-full max-w-[420px] rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] p-4 text-center">
        <p className="text-sm font-semibold text-[#315B42]">{tx("Already have a Mutopia salon account?")}</p>
        <p className="mt-1 text-xs leading-5 text-[#718174]">{tx("Sign in to link this visit to your salon and skip entering your business details.")}</p>
        {userInfo?.id ? (
          <button type="button" disabled={checkingPartner || saving || Boolean(conflict)} onClick={() => { reviewOnly.current = false; setLinkAttempt((n) => n + 1); }} className="mt-3 rounded-lg border border-[#BDD4C0] bg-white px-4 py-2 text-sm font-semibold text-[#3F7652] disabled:opacity-60">
            {checkingPartner ? tx("Checking account…") : tx("Continue with my salon account")}
          </button>
        ) : (
          <LoginModal open={loginOpen} onOpenChange={setLoginOpen}>
            <button type="button" disabled={saving || Boolean(conflict)} className="mt-3 rounded-lg border border-[#BDD4C0] bg-white px-4 py-2 text-sm font-semibold text-[#3F7652]">{tx("Sign in to salon account")}</button>
          </LoginModal>
        )}
        {loginMessage && <p role="status" className="mt-3 text-left text-xs leading-5 text-[#8A6257]">{loginMessage}</p>}
      </div>

      <div className="w-full max-w-[420px] rounded-[16px] border border-[#E5E7EB] bg-white p-5 shadow-sm">
        <label className="mb-4 block text-[13px] font-medium text-[#4a3c2a]">
          {tx("Salon name") + " "}<span className="text-[#DC2626]">*</span>
          <input
            autoComplete="organization"
            disabled={checkingPartner || saving || Boolean(conflict)}
            value={storeName}
            onChange={(event) => { edited.current.store_name = event.target.value; setStoreName(event.target.value); }}
            placeholder={tx("e.g. Happy Paws Grooming")}
            className="mt-2 w-full rounded-[10px] border border-[rgba(0,0,0,0.12)] px-4 py-3 text-[15px] outline-none focus:border-[#82AA7B]"
          />
        </label>
        <label className="mb-4 block text-[13px] font-medium text-[#4a3c2a]">
          {tx("Address") + " "}<span className="font-normal text-[#94A3B8]">{tx("(optional)")}</span>
          <input
            autoComplete="street-address"
            disabled={checkingPartner || saving || Boolean(conflict)}
            value={storeAddress}
            onChange={(event) => { edited.current.store_address = event.target.value; setStoreAddress(event.target.value); }}
            placeholder={tx("Salon address")}
            className="mt-2 w-full rounded-[10px] border border-[rgba(0,0,0,0.12)] px-4 py-3 text-[15px] outline-none focus:border-[#82AA7B]"
          />
        </label>
        <label className="block text-[13px] font-medium text-[#4a3c2a]">
          {tx("Contact email") + " "}<span className="text-[#DC2626]">*</span>
          <input
            type="email"
            autoComplete="email"
            required
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "store-email-error" : undefined}
            disabled={checkingPartner || saving || Boolean(conflict)}
            value={storeEmail}
            onChange={(event) => { edited.current.store_email = event.target.value; setStoreEmail(event.target.value); setEmailError(""); }}
            placeholder="salon@example.com"
            className="mt-2 w-full rounded-[10px] border border-[rgba(0,0,0,0.12)] px-4 py-3 text-[15px] outline-none focus:border-[#82AA7B]"
          />
          {emailError && <p id="store-email-error" role="alert" className="mt-2 text-xs font-medium text-[#B42318]">{emailError}</p>}
        </label>
      </div>

      {conflict && <div role="alert" className="w-full max-w-[420px] rounded-xl bg-[#FFF5F1] p-4 text-sm leading-6 text-[#803D2A]">
        <p>{conflict}</p>
        <button type="button" disabled={saving} onClick={() => void reviewSaved()}
          className="mt-3 min-h-11 rounded-lg bg-[#315B42] px-4 py-2 font-bold text-white disabled:opacity-60">
          {saving ? tx("Checking visit…") : tx("Review saved details")}
        </button>
      </div>}

      <div className="flex w-full max-w-[420px] flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <BrownOutlineButton onClick={() => navigate("/")}>{tx("Cancel")}</BrownOutlineButton>
        <OrangeButton className="px-4" disabled={checkingPartner || saving || Boolean(conflict)} onClick={() => void continueToReport()} loading={saving}>{tx("Continue to grooming check")}</OrangeButton>
      </div>
    </div>
  );
}
