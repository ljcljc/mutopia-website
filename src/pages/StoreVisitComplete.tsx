import { useSiteText, uiText } from "@/i18n/language";
import { SalonVisitNotes } from "@/components/common/SalonVisitNotes";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, Check, LoaderCircle, Megaphone, PawPrint, RefreshCw, Store, Users } from "lucide-react";
import { OrangeButton } from "@/components/common";
import { useAuthStore } from "@/components/auth/authStore";
import { HttpError } from "@/lib/http";
import { claimStoreVisitAsPartner, getMyPartnerProfile, getStoreVisit, retryStoreVisitAnalysis, sendStoreVisitPartnerInvite, type StoreVisitOut } from "@/lib/api";

import { completedSalonChecks, AREA_LABELS, salonNeedsReview } from "@/lib/salonReport";

function invitationNotice(error: unknown): string {
  if (!(error instanceof HttpError)) return "We couldn’t confirm this invitation. Check the report and the salon inbox before trying again.";
  const code = (error.data as { code?: string } | null)?.code;
  switch (error.status) {
    case 400:
      return "Check the salon email address. If it’s incorrect, contact support to correct the submitted report.";
    case 403:
    case 404:
    case 409:
    case 410:
      return "This invitation is no longer available. Check the latest report status.";
    case 429:
      if (code === "salon_invite_limit") return "This report has reached its limit of three email requests. Use the last confirmed link or contact support.";
      if (code === "salon_invite_cooldown") return "Wait one minute between invitations. Check the salon inbox before sending another link.";
      break;
    case 503:
      if (code === "salon_invite_unavailable") return "Email invitations are unavailable. You can still link a salon account on this page.";
      if (code === "salon_invite_unconfirmed") return "This new link is inactive. Use a previously confirmed link or try again later.";
      if (code === "salon_invite_rejected") return "The email service declined this invitation. Use a previously confirmed link or try again later.";
  }
  return "We couldn’t confirm this invitation. Check the report and the salon inbox before trying again.";
}

type ReceiptIdentity = Pick<StoreVisitOut, "id" | "pet_id" | "status" | "partner_claimed">;

function matchesReceipt(next: StoreVisitOut, token: string, previous: ReceiptIdentity | null) {
  if (!next || !Number.isSafeInteger(next.id) || next.id < 1 || !Number.isSafeInteger(next.pet_id) || next.pet_id < 1
    || (next.visit_token !== undefined && next.visit_token !== token)
    || (next.status !== "draft" && next.status !== "submitted") || typeof next.partner_claimed !== "boolean"
    || typeof next.store_email !== "string" || typeof next.store_name !== "string"
    || (next.store_address !== undefined && typeof next.store_address !== "string")) return false;
  // A reconnect must not switch pets or undo a completed handoff.
  return !previous || (next.id === previous.id && next.pet_id === previous.pet_id
    && (previous.status !== "submitted" || next.status === "submitted")
    && (!previous.partner_claimed || next.partner_claimed));
}

export default function StoreVisitComplete() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";
  return <VisitReceipt key={token} token={token} />;
}

function VisitReceipt({ token }: { token: string }) {
  const tx = useSiteText();
  const navigate = useNavigate();
  const userInfo = useAuthStore((state) => state.userInfo);
  const [visit, setVisit] = useState<StoreVisitOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const [partnerMessage, setPartnerMessage] = useState("");
  const [inviteSending, setInviteSending] = useState(false);
  const [inviteSent, setInviteSent] = useState(false);
  const inviteTarget = useRef({ email: "" });
  const [inviteError, setInviteError] = useState<{
    text: string;
    scope: "recipient" | "cooldown" | "limit";
  } | null>(null);
  const inviteLimitReached = inviteError?.scope === "limit";
  const [refreshing, setRefreshing] = useState(false);
  const [retryMessage, setRetryMessage] = useState("");
  const [expired, setExpired] = useState(false);
  const active = useRef(false);
  const identity = useRef<ReceiptIdentity | null>(null);
  const linkTarget = useRef<Pick<StoreVisitOut, "store_name" | "store_address" | "store_email"> | null>(null);
  const currentRead = useRef<AbortController | null>(null);

  // Only user actions can supersede a read. Timers, focus and online events
  // can arrive together, and an older response must never undo a claim.
  const refresh = useCallback(async (afterAction = false) => {
    if (!active.current || !token || (currentRead.current && !afterAction)) return;
    currentRead.current?.abort();
    const read = new AbortController();
    currentRead.current = read;
    setRefreshing(true);
    const invalidate = (expiredLink: boolean) => {
      linkTarget.current = null;
      inviteTarget.current = { email: "" };
      setVisit(null);
      setExpired(expiredLink);
      setError("");
      setPartnerMessage("");
      setRetryMessage("");
      setInviteSent(false);
      setInviteError(current => current?.scope === "recipient" ? null : current);
    };
    try {
      const latest = await getStoreVisit(token, read.signal);
      if (currentRead.current !== read) return;
      if (!matchesReceipt(latest, token, identity.current)) {
        invalidate(false);
        return;
      }
      const { id, pet_id, status, partner_claimed, store_name, store_address, store_email } = latest;
      identity.current = { id, pet_id, status, partner_claimed };
      const target = linkTarget.current;
      if (status !== "submitted" || partner_claimed) {
        linkTarget.current = null;
      } else if (!target || target.store_name !== store_name || target.store_address !== store_address || target.store_email !== store_email) {
        // Ignore an in-flight account lookup if its salon details have changed.
        linkTarget.current = { store_name, store_address, store_email };
        setPartnerMessage("");
      }
      const email = latest.store_email?.trim().toLowerCase() || "";
      if (inviteTarget.current.email !== email) {
        // Invalidate pending acknowledgements even if the address later changes back.
        inviteTarget.current = { email };
        setInviteSent(false);
        setInviteError(current => current?.scope === "recipient" ? null : current);
      }
      setVisit(latest);
      setError("");
      setExpired(false);
      if (latest.analysis_status !== "failed") setRetryMessage("");
    } catch (requestError) {
      if (currentRead.current !== read) return;
      if (requestError instanceof HttpError && [403, 404, 410].includes(requestError.status)) {
        invalidate(true);
      } else {
        setError(uiText("We couldn’t refresh this visit. You’re seeing the last saved report. Check your connection and try again."));
      }
    } finally {
      if (currentRead.current === read) {
        currentRead.current = null;
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    active.current = true;
    void refresh();
    return () => {
      active.current = false;
      currentRead.current?.abort();
      currentRead.current = null;
      linkTarget.current = null;
    };
  }, [refresh]);

  useEffect(() => {
    if (!token || expired) return;
    const resume = () => { if (!document.hidden) void refresh(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", restore);
    };
  }, [expired, refresh, token]);

  useEffect(() => {
    if (!visit || refreshing || document.hidden || !["pending", "running"].includes(visit.analysis_status)) return;
    const scheduled = visit.analysis_retry_at ? Date.parse(visit.analysis_retry_at) : NaN;
    const interval = Number.isFinite(scheduled) ? Math.max(2500, Math.min(30000, scheduled - Date.now())) : 2500;
    const timer = window.setTimeout(() => {
      if (!document.hidden) void refresh();
    }, error ? Math.max(12000, interval) : interval);
    return () => window.clearTimeout(timer);
  }, [error, refresh, refreshing, visit]);

  const retry = async () => {
    if (!token || retrying) return;
    setRetrying(true);
    setRetryMessage("");
    try {
      await retryStoreVisitAnalysis(token);
    } catch {
      setRetryMessage(tx("We couldn’t confirm the retry. Refresh the report to check its status before trying again."));
    } finally {
      // The server may have accepted the job even if its response was lost.
      await refresh(true);
      setRetrying(false);
    }
  };

  const beginPartnerSetup = async () => {
    const target = linkTarget.current;
    if (!token || connecting || inviteSending || !target) return;
    setConnecting(true);
    setPartnerMessage("");
    const reviewSalon = () => {
      const params = new URLSearchParams({ partner_type: "salon", store_visit_token: token });
      navigate(`/partner/setup?${params.toString()}`);
    };
    const stillHere = () => active.current && linkTarget.current === target && userInfo?.id === useAuthStore.getState().userInfo?.id;
    try {
      if (userInfo?.id) {
        const profile = await getMyPartnerProfile().catch((requestError: unknown) => {
          if (requestError instanceof HttpError && requestError.status === 404) return null;
          throw requestError;
        });
        if (!stillHere()) return;
        if (profile) {
          if (profile.partner_type !== "salon") {
            setPartnerMessage(tx("This account is registered for another service. Sign in with a salon account or email the salon owner."));
            return;
          }
          if (!profile.id || salonNeedsReview(target, profile)) {
            reviewSalon();
            return;
          }
          const result = await claimStoreVisitAsPartner(token);
          if (!stillHere()) return;
          if (!result?.ok || result.partner?.id !== profile.id) {
            setPartnerMessage(tx("We couldn’t confirm the link. Refresh the report to check its status."));
            await refresh(true);
            return;
          }
          linkTarget.current = null;
          if (identity.current) identity.current = { ...identity.current, partner_claimed: true };
          currentRead.current?.abort();
          currentRead.current = null;
          setRefreshing(false);
          setVisit(previous => previous && {
            ...previous, partner_claimed: true, store_name: result.partner.business_name,
          });
          return;
        }
      }
      reviewSalon();
    } catch {
      if (!stillHere()) return;
      setPartnerMessage(tx("We couldn’t confirm the salon account. Check that you’re signed in to the right salon and try again."));
      await refresh(true);
    } finally {
      setConnecting(false);
    }
  };

  const sendOwnerInvite = async () => {
    if (!token || connecting || inviteSending || inviteSent || inviteLimitReached || !linkTarget.current) return;
    const target = inviteTarget.current;
    if (target.email !== (visit?.store_email?.trim().toLowerCase() || "")) return;
    setInviteSending(true);
    setInviteError(null);
    try {
      const result = await sendStoreVisitPartnerInvite(token);
      if (target !== inviteTarget.current) return;
      const recipient = target.email;
      if (result?.sent === true && recipient && typeof result.email === "string" && result.email.trim().toLowerCase() === recipient) {
        setInviteSent(true);
      } else {
        setInviteError({ text: "We could not confirm delivery. Check the salon inbox before trying again.", scope: "recipient" });
      }
    } catch (requestError) {
      // Quotas belong to the report. Other failures describe only the attempted inbox.
      const code = requestError instanceof HttpError && requestError.status === 429
        ? (requestError.data as { code?: string } | null)?.code : undefined;
      const scope = code === "salon_invite_limit" ? "limit"
        : code === "salon_invite_cooldown" ? "cooldown" : "recipient";
      if (scope !== "recipient" || target === inviteTarget.current) {
        setInviteError({ text: invitationNotice(requestError), scope });
      }
      await refresh(true);
    } finally {
      setInviteSending(false);
    }
  };

  if (token && loading) {
    return <main role="status" className="mx-auto flex min-h-[55vh] items-center justify-center gap-2 text-[#315B42]">
      <LoaderCircle className="size-5 animate-spin" />{" " + tx("Checking the grooming report…")}
    </main>;
  }
  if (!visit || visit.status !== "submitted") {
    const draft = visit?.status === "draft";
    return (
      <main className="mx-auto flex min-h-[55vh] max-w-lg flex-col items-center justify-center gap-4 px-5 text-center">
        <AlertCircle className="size-8 text-[#81643B]" />
        <h1 className="font-comfortaa text-xl font-bold text-[#315B42]">{draft ? tx("Finish the grooming check") : tx("Report unavailable")}</h1>
        <p role="alert" className="text-sm leading-6 text-[#526B57]">
          {expired ? tx("This QR link is no longer available. The pet owner can check Care History for a submitted report.") :
            draft ? tx("This visit is still a draft. Continue the check to submit the report.") :
            tx("We couldn’t verify this report. Check the QR link or ask the pet owner to check Care History.")}
        </p>
        {draft ? <Link to={`/grooming/check-in?token=${encodeURIComponent(token)}`} className="font-bold text-[#315B42]">{tx("Continue grooming check")}</Link>
          : token && !expired && <button type="button" onClick={() => { setLoading(true); void refresh(); }} className="font-bold text-[#315B42]">{tx("Check again")}</button>}
      </main>
    );
  }
  const analysisStatus = visit.analysis_status;
  const isGenerating = analysisStatus === "pending" || analysisStatus === "running";

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[720px] flex-col items-center gap-5 px-4 py-10">
      <div className="flex size-14 items-center justify-center rounded-full bg-[#E4F1E2] text-[#548454]" aria-hidden="true"><Check className="size-7" /></div>
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-[#6A9B6D]"><PawPrint className="size-4" />{" " + tx("In-store grooming")}</p>
        <h1 className="font-comfortaa text-[24px] font-bold text-[#4a3c2a]">{tx("Grooming report submitted")}</h1>
        <p className="max-w-[540px] text-[14px] leading-6 text-[#64748B]">{tx("The photos, observations, salon name, and contact details are saved to") + " "}{visit?.pet_name ? `${visit.pet_name}’s` : tx("the pet’s")}{" " + tx("Mutopia care record. No salon account is needed to complete this handoff.")}</p>
      </div>

      {error && <p role="alert" className="w-full rounded-xl bg-[#FFF5F1] px-4 py-3 text-sm text-[#9B4E35]">{tx(error)}</p>}

      <button type="button" onClick={() => void refresh()} disabled={refreshing}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-bold text-[#315B42] disabled:opacity-60">
        <RefreshCw aria-hidden="true" className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
        {refreshing ? tx("Checking report…") : tx("Refresh report")}
      </button>

      {!loading && isGenerating && (
        <div role="status" className="flex w-full items-center gap-3 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] px-4 py-4 text-sm leading-6 text-[#315B42]">
          <LoaderCircle className="size-5 shrink-0 animate-spin" />
          <span>
            {visit?.analysis_retry_at
              ? tx("Your report and photos are saved. The AI service is busy, so we’ll retry automatically.")
              : tx("Your report is saved. We’re preparing the AI grooming summary.")}
            {" "}{tx("You can close this page. The owner can find the report in Care History.")}
          </span>
        </div>
      )}

      <section className="w-full rounded-2xl border border-[#D8E8D9] bg-[#F7FBF7] p-5 shadow-sm">
        {visit.partner_claimed ? (
          <>
            <h2 className="flex items-center gap-2 font-comfortaa text-lg font-bold text-[#315B42]"><Check className="size-5" />{tx("Salon account linked")}</h2>
            <p className="mt-2 text-sm leading-6 text-[#526B57]">{tx("This visit is saved in") + " "}{visit.store_name}{tx("’s records for") + " "}{visit.pet_name}.</p>
            <Link to={`/partner/workspace?tab=visits&visit_id=${visit.id}`} className="mt-4 inline-flex rounded-lg bg-[#3F7652] px-4 py-3 text-sm font-bold text-white">{tx("Open salon report")}</Link>
          </>
        ) : (
          <>
            <h2 className="flex items-center gap-2 font-comfortaa text-lg font-bold text-[#315B42]"><Store className="size-5 shrink-0" />{tx("Keep this visit for your salon")}</h2>
            <div className="mt-3 space-y-2 text-sm leading-6 text-[#526B57]">
              <p className="flex gap-2"><Users className="mt-1 size-4 shrink-0" />{tx("Save") + " "}{visit.pet_name}{tx("’s profile, photos and report for the next visit.")}</p>
              <p className="flex gap-2"><Megaphone className="mt-1 size-4 shrink-0" />{tx("Reach new local pet families and promote your services and products.")}</p>
            </div>
            <button type="button" disabled={connecting || inviteSending} onClick={() => void beginPartnerSetup()} className="mt-4 w-full rounded-lg bg-[#3F7652] px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
              {connecting ? tx("Checking salon…") : userInfo?.id ? tx("Link to my salon") : tx("Register or sign in to link this report")}
            </button>
            {partnerMessage && <p role="alert" className="mt-3 text-xs leading-5 text-[#8A4E3D]">{partnerMessage}</p>}
            {visit.store_email && (
              <div className="mt-4 border-t border-[#D8E8D9] pt-4">
                <h3 className="text-sm font-semibold text-[#315B42]">{tx("Working on behalf of the salon owner?")}</h3>
                <p className="mt-1 break-words text-xs leading-5 text-[#526B57]">{tx("Send a one-time setup link to") + " "}{visit.store_email}{tx(". It expires in 14 days.")}</p>
                <button type="button" onClick={() => void sendOwnerInvite()} disabled={connecting || inviteSending || inviteLimitReached || inviteSent} className="mt-2 min-h-11 rounded-lg border border-[#BDD4C0] bg-white px-3 text-sm font-bold text-[#315B42] disabled:opacity-60">
                  {inviteSending ? tx("Sending…") : inviteSent ? tx("Link sent") : tx("Email the salon owner")}
                </button>
                {inviteSent && <p role="status" className="mt-2 text-xs text-[#416B4A]">{tx("The salon owner can finish setup by email.")}</p>}
                {inviteError && <p role="alert" className="mt-2 text-xs text-[#9B4E35]">{tx(inviteError.text)}</p>}
              </div>
            )}
          </>
        )}
      </section>

      <SalonVisitNotes visit={visit} />

      {!loading && analysisStatus === "succeeded" && visit && <section className="w-full rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-sm"><div className="flex items-center gap-2"><Check className="size-5 text-[#548454]" /><h2 className="font-comfortaa text-lg font-bold text-[#4a3c2a]">{tx("AI-assisted grooming summary")}</h2></div><p className="mt-3 text-sm leading-6 text-[#64748B]">{visit.analysis_summary}</p>{completedSalonChecks(visit.analysis_results).length > 0 && <div className="mt-4 space-y-3">{completedSalonChecks(visit.analysis_results).map(([area, result]) => <article key={area} className="rounded-xl bg-[#F7FAF6] p-3"><p className="text-xs font-bold uppercase tracking-wide text-[#548454]">{AREA_LABELS[area] ?? area} · {result.status === "attention_needed" ? tx("Follow up") : tx("No concern flagged")}</p><p className="mt-1 text-sm leading-5 text-[#526B57]">{result.description}</p></article>)}</div>}<p className="mt-4 text-xs leading-5 text-[#7B897D]">{tx("This is a visual grooming screening, not a veterinary diagnosis. If you remain concerned, contact a veterinarian.")}</p></section>}

      {!loading && analysisStatus === "failed" && <section className="w-full rounded-xl border border-[#F3D4CA] bg-[#FFF8F5] p-4"><div className="flex items-center gap-2 text-sm font-bold text-[#8A4E3D]"><AlertCircle className="size-4" />{" " + tx("The report was saved, but AI summary generation did not finish.")}</div><p className="mt-2 text-xs leading-5 text-[#8A6257]">{visit?.analysis_error_code === "provider_not_configured" ? tx("The AI service is not fully configured yet. Your report and photos are saved; Mutopia support can finish setup and retry the summary.") : visit?.analysis_error_code === "provider_auth_failed" ? tx("The AI service could not authorize this request. Your report and photos are saved; Mutopia support needs to check the service configuration.") : visit?.analysis_error_code === "provider_unavailable" ? tx("The configured AI service is temporarily unavailable. Your report and photos are saved; please retry in a few minutes.") : visit?.analysis_error_code === "provider_rate_limited" ? tx("The configured AI service is receiving too many requests. Your report and photos are saved; please retry shortly.") : tx("Your report and photos are saved. Mutopia support can review the failure and retry the AI summary.")}</p>{visit?.analysis_error_code !== "provider_not_configured" && visit?.analysis_error_code !== "provider_auth_failed" && <button type="button" disabled={retrying} onClick={() => void retry()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"><RefreshCw className={`size-4 ${retrying ? "animate-spin" : ""}`} />{retrying ? tx("Retrying…") : tx("Retry AI summary")}</button>}</section>}

      {retryMessage && analysisStatus === "failed" && <p role="alert" className="text-sm text-[#9B4E35]">{retryMessage}</p>}
      <p className="text-center text-[13px] text-[#64748B]">{tx("The pet owner can find this visit under Care History.")}</p>
      <OrangeButton onClick={() => navigate("/")}>{tx("Done")}</OrangeButton>
    </main>
  );
}
