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

class UnexpectedWorkspace extends Error {}

function isDenied(error: unknown) {
  return error instanceof UnexpectedWorkspace ||
    [401, 403, 404].includes((error as { status?: number } | null)?.status ?? 0);
}

function unavailable(query: PageQuery): Result {
  return { query, records: null, error: "Couldn’t load the latest salon records." };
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
    throw new UnexpectedWorkspace("Could not confirm the salon for these records.");
  }
  if (
    focusId &&
    data.customers.some((owner) =>
      owner.pets.some((pet) => pet.visits.some((visit) => visit.id !== focusId))
    )
  )
    throw new UnexpectedWorkspace("Could not confirm this grooming report.");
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
  const generation = useRef(0);
  const lastRecords = useRef<Records | null>(null);
  const [sharing, setSharing] = useState<"ready" | "checking" | "unverified">("ready");
  const refreshRecords = () => setRevision((value) => value + 1);

  // A new query owns all responses including pagination and AI polling.
  // Returning to the pet list requires fresh owner permissions, even with the same search.
  const query = useMemo(() => {
    if (
      !salonId ||
      (tab !== "pets" && tab !== "visits") ||
      hidden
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
    if (!salonId || (tab !== "pets" && tab !== "visits")) return;
    const onVisibility = () => setHidden(document.hidden);
    const onFocus = () => {
      if (!document.hidden) {
        setHidden(false);
        refreshRecords();
      }
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    if (tab === "pets") {
      window.addEventListener("focus", onFocus);
      window.addEventListener("online", onFocus);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [salonId, tab]);

  useEffect(() => {
    active.current = query;
    generation.current++;
    setSharing("ready");
    setResult(undefined);
    setMoreFor(undefined);
    if (!query) return;
    let current = true;
    const load = async () => {
      try {
        const records = await fetchPage(query, 1);
        if (current) setResult({ query, records });
      } catch {
        if (current) setResult(unavailable(query));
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
  useEffect(() => { lastRecords.current = workspace ?? null; }, [workspace]);

  // A salon may leave the same list open throughout a service. Renew only
  // when shared notes are on screen. Pagination must not extend their life.
  const hasNotes = tab === "pets" && Boolean(workspace?.customers.some(owner =>
    owner.pets.some(pet => pet.medical_history)
  ));
  useEffect(() => {
    if (!query || !hasNotes) return;
    const verify = async () => {
      const previous = lastRecords.current;
      if (!previous || active.current !== query) return;
      const request = ++generation.current;
      setMoreFor(undefined);
      setSharing("checking");
      try {
        let records = await fetchPage(query, 1);
        for (let page = 2; page <= previous.page && records.has_more; page++) {
          if (active.current !== query || request !== generation.current) return;
          records = appendPage(records, await fetchPage(query, page));
        }
        if (active.current !== query || request !== generation.current) return;
        setResult({ query, records });
        setSharing("ready");
      } catch (error) {
        if (active.current !== query || request !== generation.current) return;
        if (isDenied(error)) {
          setResult(unavailable(query));
          setSharing("ready");
        } else {
          setSharing("unverified");
        }
      }
    };
    if (sharing !== "ready") return;
    const timer = window.setTimeout(verify, 60_000);
    return () => window.clearTimeout(timer);
  }, [query, hasNotes, sharing]);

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
      } catch (error) {
        if (stopped) return;
        if (isDenied(error)) {
          setResult(unavailable(query));
          return;
        }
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
    if (!query || !workspace?.has_more || moreFor === query || query.focusId || sharing !== "ready")
      return;
    const request = ++generation.current;
    setMoreFor(query);
    try {
      const next = await fetchPage(query, workspace.page + 1);
      if (active.current === query && request === generation.current)
        setResult({ query, records: appendPage(workspace, next) });
    } catch (error) {
      if (active.current === query && request === generation.current)
        setResult(isDenied(error) ? unavailable(query) : {
          query,
          records: workspace,
          error: "Couldn’t load more grooming records.",
        });
    } finally {
      if (active.current === query && request === generation.current) setMoreFor(undefined);
    }
  };

  return {
    workspace,
    sharing,
    reportRows,
    loadMoreReports,
    refreshRecords,
    recordsError: current?.error,
    loadingRecords: !current,
    loadingMore: moreFor === query || sharing !== "ready",
  };
}
