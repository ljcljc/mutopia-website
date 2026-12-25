import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/components/auth/authStore";
import { useVisibleVisitRefresh } from "@/hooks/useVisibleVisitRefresh";
import { HttpError } from "@/lib/http";
import { Link, useLocation } from "react-router-dom";
import { buildImageUrl, listMyStoreVisits, retryMyStoreVisitAnalysis, type StoreVisitOut } from "@/lib/api";

import { AREA_LABELS } from "@/lib/salonReport";

export function StoreVisitHistorySection({ petId, petName }: { petId: number; petName: string }) {
  const owner = useAuthStore(state => state.userInfo);
  return <PetGroomingHistory key={JSON.stringify([owner?.id, petId])} petId={petId} petName={petName} />;
}

function PetGroomingHistory({ petId, petName }: { petId: number; petName: string }) {
  const { hash, key } = useLocation();
  const requested = /^#grooming-visit-([1-9]\d*)$/.exec(hash)?.[1];
  const section = useRef<HTMLElement>(null);
  const read = useRef<AbortController | null>(null);
  const active = useRef(false);
  const [visits, setVisits] = useState<StoreVisitOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [retrying, setRetrying] = useState<number | null>(null);
  const [retryError, setRetryError] = useState<number | null>(null);

  const load = useCallback(async (afterRetry = false) => {
    if (!active.current || (read.current && !afterRetry)) return;
    read.current?.abort();
    const current = new AbortController();
    read.current = current;
    setRefreshing(true);
    try {
      const result = await listMyStoreVisits(petId, current.signal);
      if (current.signal.aborted) return;
      const records = result.filter(item => item.pet_id === petId && item.status === "submitted");
      setVisits(records);
      setLoadError(false);
      setRetryError(id => records.some(item => item.id === id && item.analysis_status === "failed") ? id : null);
    } catch (reason) {
      if (current.signal.aborted) return;
      if (reason instanceof HttpError && [401, 403, 404].includes(reason.status)) setVisits([]);
      setLoadError(true);
    } finally {
      if (read.current === current) {
        read.current = null;
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [petId]);

  useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; read.current?.abort(); read.current = null; };
  }, [load]);

  const pending = visits.filter(item => ["pending", "running"].includes(item.analysis_status));
  const delay = !pending.length || refreshing ? null
    : loadError || pending.every(item => item.analysis_retry_at) ? 30000 : 8000;
  useVisibleVisitRefresh(load, delay);

  const target = requested && visits.some(item => String(item.id) === requested) ? requested : null;
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (loading || !section.current || handled.current === key) return;
    const report = target ? section.current.querySelector<HTMLDetailsElement>(`#grooming-visit-${target}`) : null;
    if (report) report.open = true;
    if (!report && hash !== "#grooming-history" && !requested) return;
    if (!requested || report) handled.current = key;
    const destination = report ?? section.current;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView?.({ block: "start", behavior: "instant" });
  }, [hash, key, loading, requested, target]);

  const retry = async (visitId: number) => {
    if (retrying !== null) return;
    setRetrying(visitId);
    setRetryError(null);
    try {
      const result = await retryMyStoreVisitAnalysis(visitId);
      if (result.status === "failed") setRetryError(visitId);
    } catch {
      setRetryError(visitId);
    } finally {
      // A dropped POST response doesn't tell us whether the job was accepted.
      await load(true);
      setRetrying(null);
    }
  };

  return (
    <section ref={section} tabIndex={-1} className="scroll-mt-24 break-words rounded-[12px] border border-[#E5E7EB] bg-white p-4 shadow-[0px_8px_12px_0px_rgba(0,0,0,0.06)] sm:p-5">
      <div className="mb-4">
        <h2 className="font-['Comfortaa:SemiBold',sans-serif] text-[16px] font-semibold text-[#4A3C2A]">In-Store Grooming History</h2>
        <p className="mt-1 text-[13px] text-[#64748B]">Reports and photos recorded by salons for {petName}.</p>
        {!loading && !loadError && (
          <button type="button" disabled={refreshing} onClick={() => void load()} className="mr-3 min-h-11 text-sm font-semibold text-[#315B42] underline disabled:opacity-60">
            {refreshing ? "Refreshing…" : "Refresh reports"}
          </button>
        )}
        {!loading && !loadError && requested && !target && (
          <p role="status" className="text-sm text-[#84512F]">We couldn’t find this visit for {petName}. Check the selected pet or refresh reports.</p>
        )}
        {visits.length > 0 && (
          <Link className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-[#ECF6EC] px-3 text-sm font-bold text-[#315B42]"
            to={`/account/reports?pet_id=${petId}&reminders=1&grooming=1`}>
            Plan next grooming for {petName} →
          </Link>
        )}
      </div>

      {loadError && (
        <p role="alert" className="mb-3 text-sm text-[#84512F]">
          We couldn’t refresh these reports.{" "}
          <button type="button" className="font-semibold underline" disabled={refreshing} onClick={() => void load()}>Try again</button>
        </p>
      )}
      {loading ? (
        <p className="text-[13px] text-[#64748B]">Loading reports…</p>
      ) : loadError && !visits.length ? null : visits.length === 0 ? (
        <p className="rounded-[10px] bg-[#F7FAF6] px-4 py-3 text-[13px] text-[#64748B]">No in-store grooming reports yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {visits.map((visit) => (
            <details key={visit.id} id={`grooming-visit-${visit.id}`} tabIndex={-1} className="group scroll-mt-24 rounded-[10px] border border-[#E8ECE6]">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold text-[#4A3C2A]">{visit.store_name}</span>
                  {visit.store_address && <span className="mt-0.5 block text-[12px] text-[#64748B]">{visit.store_address}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-3 text-[12px] text-[#64748B]">
                  {["pending", "running"].includes(visit.analysis_status) && <span>Preparing AI summary</span>}
                  {visit.analysis_status === "succeeded" && visit.analysis_summary && <span className="text-[#315B42]">AI summary ready</span>}
                  {visit.analysis_status === "failed" && <span className="text-[#84512F]">Summary unavailable</span>}
                  {visit.submitted_at ? new Date(visit.submitted_at).toLocaleDateString("en-CA", { timeZone: "America/Vancouver" }) : "Submitted"}
                  <span className="text-[16px] text-[#6A9B6D] group-open:rotate-180">⌄</span>
                </span>
              </summary>
              <div className="border-t border-[#E8ECE6] px-4 py-4">
                {visit.analysis_status === "succeeded" && visit.analysis_summary && <div className="mb-4 rounded-[8px] bg-[#F2F7F0] p-3"><p className="text-[12px] font-semibold text-[#4A3C2A]">AI-assisted grooming summary</p><p className="mt-1 whitespace-pre-wrap text-[13px] leading-5 text-[#64748B]">{visit.analysis_summary}</p></div>}
                {visit.analysis_status === "succeeded" && Object.entries(visit.analysis_results ?? {}).length > 0 && <div className="mb-4 grid gap-2 sm:grid-cols-2">{Object.entries(visit.analysis_results).map(([area, result]) => <article key={area} className="rounded-[8px] border border-[#E8ECE6] bg-white p-3"><p className="text-[11px] font-bold uppercase tracking-wide text-[#548454]">{AREA_LABELS[area] || area} · {result.status === "attention_needed" ? "Follow up" : "No concern flagged"}</p><p className="mt-1 text-[12px] leading-5 text-[#64748B]">{result.description}</p></article>)}</div>}
                {(visit.analysis_status === "pending" || visit.analysis_status === "running") && (
                  <p role="status" className="mb-4 rounded-lg bg-[#F7FAF6] px-3 py-2 text-sm text-[#526B57]">
                    {visit.analysis_retry_at ? "Your salon report is saved. We’ll retry the AI summary automatically." : "We’re preparing the AI summary. You can come back later."}
                  </p>
                )}
                {visit.analysis_status === "failed" && (
                  <div className="mb-4 rounded-lg bg-[#F7FAF6] px-3 py-3 text-sm text-[#315B42]">
                    <p>The salon’s notes and photos are saved. The AI summary couldn’t be generated.</p>
                    {!visit.can_retry_analysis || ["provider_not_configured", "provider_auth_failed"].includes(visit.analysis_error_code ?? "") ? (
                      <p className="mt-1">Please contact Mutopia support for help.</p>
                    ) : (
                      <>
                        <p className="mt-1 text-xs leading-5">Retrying uses this report’s details and any photos selected for AI review.</p>
                        <button type="button" disabled={retrying !== null} onClick={() => void retry(visit.id)}
                          className="mt-2 min-h-11 rounded-lg bg-[#3F7652] px-4 font-semibold text-white disabled:opacity-60">
                          {retrying === visit.id ? "Retrying…" : "Retry AI summary"}
                        </button>
                      </>
                    )}
                    {retryError === visit.id && <p className="mt-2 text-[#84512F]" role="alert">We couldn’t confirm the retry. Refresh reports before trying again or contact support.</p>}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  {visit.photos.map((photo) => (
                    <article key={photo.id} className="flex gap-3 rounded-[8px] bg-[#FAFBF9] p-2.5">
                      <img loading="lazy" src={buildImageUrl(photo.url)} alt={AREA_LABELS[photo.area] || photo.area} className="h-16 w-16 shrink-0 rounded-[7px] object-cover" />
                      <div className="min-w-0">
                        <h3 className="text-[12px] font-semibold text-[#4A3C2A]">{AREA_LABELS[photo.area] || photo.area}</h3>
                        <p className="mt-1 whitespace-pre-wrap text-[12px] leading-5 text-[#64748B]">{photo.description || String(visit.observations?.[photo.area] ?? "") || (photo.classification === "ai_scan" ? "Selected for AI screening." : "No additional observation recorded.")}</p>
                      </div>
                    </article>
                  ))}
                </div>
                {visit.overall_note && (
                  <div className="mt-3 rounded-[8px] bg-[#F2F7F0] p-3">
                    <p className="text-[12px] font-semibold text-[#4A3C2A]">Grooming summary</p>
                    <p className="mt-1 whitespace-pre-wrap text-[13px] leading-5 text-[#64748B]">{visit.overall_note}</p>
                  </div>
                )}
                {visit.handover_note && <div className="mt-3 rounded-[8px] bg-[#FAFBF9] p-3"><p className="text-[12px] font-semibold text-[#4A3C2A]">Handover note</p><p className="mt-1 whitespace-pre-wrap text-[13px] leading-5 text-[#64748B]">{visit.handover_note}</p></div>}
                {visit.overall_professional_impression && <p className="mt-3 text-[12px] text-[#64748B]">Professional impression: <strong>{visit.overall_professional_impression.replace("grade_", "Grade ").toUpperCase()}</strong></p>}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
