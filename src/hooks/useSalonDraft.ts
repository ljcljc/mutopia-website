import { uiText } from "@/i18n/language";
import { useCallback, useEffect, useRef, useState } from "react";
import { isVisitAccessDenied } from "@/lib/salonReport";
import { updateStoreVisit, type StoreVisitOut } from "@/lib/api";

type Fields = Pick<
  StoreVisitOut,
  "overall_note" | "handover_note" | "overall_professional_impression"
> & {
  observation_tags: string[];
};
type Status =
  | "idle"
  | "pending"
  | "saving"
  | "saved"
  | "error"
  | "conflict"
  | "closed";

function readFields(visit?: StoreVisitOut): Fields {
  const tags = visit?.observations?.observation_tags;
  return {
    overall_note: visit?.overall_note || "",
    handover_note: visit?.handover_note || "",
    overall_professional_impression:
      visit?.overall_professional_impression || "",
    observation_tags: Array.isArray(tags) ? tags : [],
  };
}

function acknowledged(result: StoreVisitOut, snapshot: Fields, id: number) {
  const saved = readFields(result);
  return (
    result.id === id &&
    result.status === "draft" &&
    !!result.draft_version &&
    saved.overall_note === snapshot.overall_note.trim() &&
    saved.handover_note === snapshot.handover_note.trim() &&
    saved.overall_professional_impression ===
      snapshot.overall_professional_impression &&
    JSON.stringify(saved.observation_tags) ===
      JSON.stringify(snapshot.observation_tags)
  );
}

// Mounted once per QR. A shared salon device must not retain the customer's
// draft in browser storage. Only the current visit on the server can restore it.
export function useSalonDraft(token: string | null) {
  const [fields, setFields] = useState(() => readFields());
  const [status, setStatus] = useState<Status>("idle");
  const latest = useRef(fields);
  const visitId = useRef(0);
  const version = useRef<string>();
  const dirty = useRef(false);
  const blocked = useRef(false);
  const mounted = useRef(false);
  const timer = useRef<number>();
  const writing = useRef<Promise<boolean> | null>(null);

  const restore = useCallback((visit: StoreVisitOut) => {
    visitId.current = visit.id;
    version.current = visit.draft_version;
    latest.current = readFields(visit);
    setFields(latest.current);
    dirty.current = false;
    blocked.current = false;
    setStatus("idle");
  }, []);

  const handleConflict = useCallback((error: unknown) => {
    const code = (error as { status?: number } | null)?.status;
    if (!isVisitAccessDenied(error) && code !== 409) return false;
    blocked.current = true;
    window.clearTimeout(timer.current);
    setStatus(code === 409 ? "conflict" : "closed");
    return true;
  }, []);

  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (blocked.current || !mounted.current) return Promise.resolve(false);
    if (writing.current) return writing.current;
    if (!token || !version.current || !dirty.current)
      return Promise.resolve(true);

    // Serialize writes. Edits that arrive during a request are coalesced into
    // one subsequent write based on the revision that just succeeded.
    const save = async () => {
      try {
        while (dirty.current && mounted.current) {
          setStatus("saving");
          const snapshot = latest.current;
          const { observation_tags, ...notes } = snapshot;
          const result = await updateStoreVisit(token, {
            ...notes,
            observations: { observation_tags },
            expected_draft_version: version.current,
          });
          // A photo conflict can block this draft while a notes save is in flight.
          if (!mounted.current || blocked.current) return false;
          if (!acknowledged(result, snapshot, visitId.current)) {
            setStatus("error");
            return false;
          }
          version.current = result.draft_version;
          dirty.current = latest.current !== snapshot;
        }
        if (mounted.current) setStatus("saved");
        return mounted.current;
      } catch (error) {
        if (mounted.current && !blocked.current && !handleConflict(error)) setStatus("error");
        return false;
      }
    };
    writing.current = save().finally(() => {
      writing.current = null;
    });
    return writing.current;
  }, [token, handleConflict]);

  const edit = (patch: Partial<Fields>) => {
    if (blocked.current) return;
    latest.current = { ...latest.current, ...patch };
    setFields(latest.current);
    if (!token || !version.current) return;
    dirty.current = true;
    if (writing.current) return;
    setStatus("pending");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 600);
  };

  useEffect(() => {
    mounted.current = true;
    const saveIfDirty = () => {
      if (dirty.current) void flush();
    };
    const onVisibility = () => {
      if (document.hidden) saveIfDirty();
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener("pagehide", saveIfDirty);
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
      window.removeEventListener("pagehide", saveIfDirty);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [flush]);

  const reload = () => {
    if (
      (dirty.current || status === "conflict") &&
      !window.confirm(
        uiText("Reload the saved draft? This will discard your unsaved changes.")
      )
    )
      return;
    dirty.current = false;
    window.location.reload();
  };

  return {
    fields,
    status,
    edit,
    restore,
    flush,
    reload,
    handleConflict,
    isBlocked: () => blocked.current,
    getVersion: () => version.current,
    readOnly: status === "conflict" || status === "closed",
  };
}
