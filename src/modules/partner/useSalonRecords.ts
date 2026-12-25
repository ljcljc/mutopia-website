import { useEffect, useMemo, useRef, useState } from "react";
import { getPartnerWorkspace, type PartnerWorkspaceOut } from "@/lib/api";

type Records = PartnerWorkspaceOut;
type PageQuery = {
  salonId: number;
  revision: number;
  search: string;
  focusId?: number;
};

// The API pages grooming visits, so one pet can occur on several pages.
// Keep distinct reports, but replace profile fields and permissions together.
function appendPage(current: Records, next: Records): Records {
  const customers = new Map(
    current.customers.map((customer) => [customer.owner_id, customer])
  );
  for (const customer of next.customers) {
    const existing = customers.get(customer.owner_id);
    const pets = new Map(existing?.pets.map((pet) => [pet.id, pet]));
    for (const pet of customer.pets) {
      const previous = pets.get(pet.id);
      const reports = new Map(
        previous?.visits.map((visit) => [visit.id, visit])
      );
      for (const report of pet.visits) reports.set(report.id, report);
      pets.set(pet.id, { ...pet, visits: Array.from(reports.values()) });
    }
    customers.set(customer.owner_id, {
      ...customer,
      pets: Array.from(pets.values()),
    });
  }
  return { ...next, customers: Array.from(customers.values()) };
}

async function fetchPage(
  { salonId, search, focusId }: PageQuery,
  page: number
) {
  const data = await getPartnerWorkspace(search, page, 25, focusId);
  if (
    data.partner.id !== salonId ||
    data.partner.partner_type !== "salon" ||
    data.page !== page
  ) {
    throw new Error("Could not confirm the salon for these records.");
  }
  if (
    focusId &&
    data.customers.some((owner) =>
      owner.pets.some((pet) => pet.visits.some((visit) => visit.id !== focusId))
    )
  )
    throw new Error("Could not confirm this grooming report.");
  return data;
}

type Result = { query: PageQuery; records: Records | null; error?: string };

export function useSalonRecords(
  salonId: number | undefined,
  tab: string,
  search: string,
  focusId?: number
) {
  const [revision, setRevision] = useState(0);
  const [hidden, setHidden] = useState(
    () => typeof document !== "undefined" && document.hidden
  );
  const [result, setResult] = useState<Result>();
  const [moreFor, setMoreFor] = useState<PageQuery>();
  const active = useRef<PageQuery | null>(null);
  const refreshRecords = () => setRevision((value) => value + 1);

  // A new query owns all responses including pagination and AI polling.
  // Returning to the pet list requires fresh owner permissions, even with the same search.
  const query = useMemo(() => {
    if (
      !salonId ||
      (tab !== "pets" && tab !== "visits") ||
      (tab === "pets" && hidden)
    )
      return null;
    return {
      salonId,
      revision,
      search: tab === "pets" ? search.trim() : "",
      focusId: tab === "visits" ? focusId : undefined,
    };
  }, [salonId, tab, search, focusId, hidden, revision]);

  useEffect(() => {
    if (!salonId || tab !== "pets") return;
    const onVisibility = () => setHidden(document.hidden);
    const onFocus = () => {
      if (!document.hidden) {
        setHidden(false);
        refreshRecords();
      }
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [salonId, tab]);

  useEffect(() => {
    active.current = query;
    setResult(undefined);
    setMoreFor(undefined);
    if (!query) return;
    let current = true;
    const load = async () => {
      try {
        const records = await fetchPage(query, 1);
        if (current) setResult({ query, records });
      } catch {
        if (current)
          setResult({
            query,
            records: null,
            error: "Couldn’t load the latest salon records.",
          });
      }
    };
    const timer = query.search ? window.setTimeout(load, 220) : undefined;
    if (!query.search) void load();
    return () => {
      current = false;
      active.current = null;
      window.clearTimeout(timer);
    };
  }, [query]);

  const current = result?.query === query ? result : undefined;
  const workspace = current?.records;
  const reportRows = useMemo(
    () =>
      (workspace?.customers ?? []).flatMap((customer) =>
        customer.pets.flatMap((pet) =>
          pet.visits.map((visit) => ({ customer, pet, visit }))
        )
      ),
    [workspace]
  );
  const focusedStatus = reportRows.find(
    (row) => row.visit.id === query?.focusId
  )?.visit.analysis_status;

  useEffect(() => {
    if (
      !query?.focusId ||
      !focusedStatus ||
      !["running", "pending"].includes(focusedStatus)
    )
      return;
    let stopped = false;
    let timer: number;
    const poll = async () => {
      try {
        const records = await fetchPage(query, 1);
        if (stopped) return;
        setResult({ query, records });
        const latest = records.customers[0]?.pets[0]?.visits[0];
        if (!latest || !["running", "pending"].includes(latest.analysis_status))
          return;
      } catch {
        // Preserve the saved report during a short connection interruption.
      }
      if (!stopped) timer = window.setTimeout(poll, 6000);
    };
    timer = window.setTimeout(poll, 3500);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [query, focusedStatus]);

  const loadMoreReports = async () => {
    if (!query || !workspace?.has_more || moreFor === query || query.focusId)
      return;
    setMoreFor(query);
    try {
      const next = await fetchPage(query, workspace.page + 1);
      if (active.current === query)
        setResult({ query, records: appendPage(workspace, next) });
    } catch {
      if (active.current === query)
        setResult({
          query,
          records: workspace,
          error: "Couldn’t load more grooming records.",
        });
    } finally {
      if (active.current === query) setMoreFor(undefined);
    }
  };

  return {
    workspace,
    reportRows,
    loadMoreReports,
    refreshRecords,
    recordsError: current?.error,
    loadingRecords: !current,
    loadingMore: moreFor === query,
  };
}
