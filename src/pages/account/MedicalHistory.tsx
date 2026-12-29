import { clinicDocumentLabels } from "./clinicDocumentLabels";
import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { HeartPulse, Paperclip, Trash2 } from "lucide-react";
import {
  getMedicalVisits,
  uploadMedicalVisitDocument,
  downloadMedicalVisitDocument,
  deleteMedicalVisitDocument,
  type MedicalVisitOut,
  type PetOut,
} from "@/lib/api";
import { HttpError } from "@/lib/http";
import { careDateLabel } from "./carePeriod";

const action =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-bold text-[#315B42] hover:bg-[#F1F8F1] disabled:opacity-50";

export function MedicalHistory({ pet }: { pet: PetOut }) {
  const tx = useSiteText();
  const { hash } = useLocation();
  const match = /^#medical-visit-([0-9]+)-([0-9]+)$/.exec(hash);
  const target = match && Number(match[1]) === pet.id ? Number(match[2]) : null;
  const [visits, setVisits] = useState<MedicalVisitOut[]>([]);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<"load" | "changed" | null>(null);
  const snapshot = useRef<{ version?: string; total: number; ids: Set<number> } | null>(null);
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState("");
  const focus = useRef<HTMLElement>(null);
  const section = useRef<HTMLElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const found = visits.some((v) => v.id === target);
  const query = search.toLowerCase().trim();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailure(null);
    async function load() {
      const previous = page > 1 ? snapshot.current : null;
      const result =
        page === 1
          ? await getMedicalVisits(pet.id)
          : previous?.version
            ? await getMedicalVisits(pet.id, page, previous.version)
            : await getMedicalVisits(pet.id, page);
      if (!active) return;
      if (
        (result.pet_id !== undefined && result.pet_id !== pet.id) ||
        result.items.some((v) => v.pet_id !== pet.id) ||
        (result.page !== undefined && result.page !== page) ||
        (result.has_more && !result.items.length)
      )
        throw new Error("Unexpected visit history");
      const ids = new Set(result.items.map((visit) => visit.id));
      if (ids.size !== result.items.length) throw new Error("Duplicate medical visit");
      const count = result.total ?? result.items.length;
      // Legacy servers can shift an entry onto the next page after an insert.
      // Dropping the duplicate would still leave an incomplete history.
      if (previous && (
        previous.version !== result.page_version ||
        previous.total !== count ||
        result.items.some((visit) => previous.ids.has(visit.id))
      )) {
        setFailure("changed");
        return;
      }
      snapshot.current = {
        version: result.page_version,
        total: count,
        ids: previous ? new Set([...previous.ids, ...ids]) : ids,
      };
      setVisits((current) => previous ? [...current, ...result.items] : result.items);
      setTotal(count);
      setMore(Boolean(result.has_more));
    }
    void load()
      .catch((error: unknown) => {
        if (!active) return;
        const changed = page > 1 && error && typeof error === "object"
          && "status" in error && error.status === 409;
        setFailure(changed ? "changed" : "load");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pet.id, page, retry]);

  useEffect(() => {
    if (loading || failure || !more || !(query || (target && !found))) return;
    setLoading(true);
    setPage((n) => n + 1);
  }, [loading, failure, more, query, target, found]);

  useEffect(() => {
    const item = found
      ? focus.current
      : hash === "#medical-visits"
        ? section.current
        : null;
    if (item) {
      item.focus({ preventScroll: true });
      item.scrollIntoView?.({ block: "start" });
    }
  }, [hash, found]);
  useEffect(() => {
    if (failure === "changed") refresh.current?.scrollIntoView?.({ block: "center" });
  }, [failure]);

  const shown = visits.filter(
    (v) =>
      !query ||
      [
        v.reason,
        v.clinic_name,
        v.visit_date,
        v.summary,
        v.observed_signs,
        v.clinic_findings,
        v.treatment,
        v.follow_up,
        ...v.documents.map((d) => d.filename),
      ].some((text) => text?.toLowerCase().includes(query))
  );
  return (
    <section
      ref={section}
      id="medical-visits"
      tabIndex={-1}
      aria-labelledby="medical-visits-title"
      className="mt-7 scroll-mt-24 rounded-2xl border border-[#D8E8D9] bg-white p-4 text-[#315B42] shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#4E8060]">
            <HeartPulse className="size-4" aria-hidden />
            {pet.name}{tx("’s care record")}
          </p>
          <h2
            id="medical-visits-title"
            className="font-comfortaa text-base font-bold"
          >
            {tx("Medical visit history")}
          </h2>
          <p className="mt-1 text-xs leading-5">
            {tx("All dates · Separate from the two-week summary")}
          </p>
        </div>
        <Link
          className={action}
          to={"/account/companion?scenario=medical&pet_id=" + pet.id}
        >
          {tx("Add a visit for") + " "}{pet.name}
        </Link>
      </div>
      {failure === "changed" && (
        <div role="alert" className="my-3 rounded-xl bg-[#F1F8F1] p-3 text-sm">
          <p>{pet.name}{tx("’s visit history changed. Refresh to see the latest visits.")}</p>
          <button
            ref={refresh}
            type="button"
            className={action + " mt-2"}
            onClick={() => {
              section.current?.focus({ preventScroll: true });
              snapshot.current = null;
              setVisits([]);
              setMore(false);
              setTotal(0);
              setLoading(true);
              setFailure(null);
              setPage(1);
            }}
          >
            {tx("Refresh visit history")}
          </button>
        </div>
      )}
      {(visits.length > 0 || search) && (
        <div className="my-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label={tx("Search medical visits")}
            placeholder={tx("Search clinic, medication or notes")}
            className="min-h-11 w-full min-w-0 rounded-xl border border-[#CFE0D0] p-3 text-sm sm:max-w-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <span className="text-xs font-semibold">
            {shown.length}{" " + tx("of") + " "}{total}{" " + tx("visits")}
          </span>
        </div>
      )}
      {target && !found && !loading && !more && !failure && (
        <p role="status">{tx("We couldn’t find this visit for") + " "}{pet.name}.</p>
      )}
      <div className="mt-3 space-y-3">
        {shown.map((v) => (
          <article
            tabIndex={-1}
            key={v.id}
            id={"medical-visit-" + pet.id + "-" + v.id}
            ref={target === v.id ? focus : undefined}
            className={
              "scroll-mt-24 break-words rounded-xl border p-4 text-sm leading-6 " +
              (v.id === target
                ? "border-[#80A785] bg-[#F3FAF2]"
                : "border-[#D8E8D9] bg-[#FBFDFB]")
            }
          >
            <p className="text-xs">
              {careDateLabel(v.visit_date)} ·{" "}
              {v.clinic_name || tx("Clinic not recorded")}
              {v.cost_amount ? " · $" + v.cost_amount + " CAD" : ""}
            </p>
            <h3 className="mt-1 font-bold">{v.reason}</h3>
            <p className="mt-3 text-[11px] font-bold uppercase tracking-wider">
              {tx("Owner summary")}
            </p>
            <p className="whitespace-pre-wrap text-[#49604E]">{v.summary}</p>
            <VisitDocuments
              key={v.id}
              visit={v}
              petName={pet.name}
              update={(documents) =>
                setVisits((current) =>
                  current.map((item) =>
                    item.id === v.id ? { ...item, documents } : item
                  )
                )
              }
            />
          </article>
        ))}
      </div>
      {failure === "changed" ? null : failure ? (
        <p role="alert" className="mt-3 text-sm">
          {tx("Couldn’t load") + " "}{page > 1 ? (tx("earlier") + " ") : ""}{tx("visits.")}{" "}
          <button
            type="button"
            className={action}
            onClick={() => setRetry((n) => n + 1)}
          >
            {tx("Retry")}
          </button>
        </p>
      ) : loading ? (
        <p role="status" className="mt-3 text-sm">
          {tx("Loading medical visits…")}
        </p>
      ) : more ? (
        <button
          type="button"
          className={action + " mt-3"}
          onClick={() => {
            setLoading(true);
            setPage((p) => p + 1);
          }}
        >
          {tx("Show older visits")}
        </button>
      ) : (
        !shown.length && (
          <p className="mt-3 text-sm">
            {query
              ? tx("No matching visits.")
              : (tx("No medical visit reports saved for") + " ") + pet.name + (" " + tx("yet."))}
          </p>
        )
      )}
    </section>
  );
}

function VisitDocuments({
  visit,
  petName,
  update,
}: {
  visit: MedicalVisitOut;
  petName: string;
  update: (documents: MedicalVisitOut["documents"]) => void;
}) {
  const tx = useSiteText();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function work(task: () => Promise<void>) {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : tx("Couldn’t update this document. Please retry.")
      );
    } finally {
      setBusy(false);
    }
  }
  const labels = clinicDocumentLabels(visit.documents.map(doc => doc.filename));
  return (
    <fieldset
      disabled={busy}
      className="mt-3 min-w-0 border-t border-[#DCEADF] pt-2"
    >
      <legend className="sr-only">{tx("Clinic documents")}</legend>
      {visit.documents.map((doc, index) => (
        <div key={doc.id} className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="min-h-10 min-w-0 break-all text-left font-semibold underline"
            onClick={() =>
              void work(() =>
                downloadMedicalVisitDocument(doc.id, doc.filename)
              )
            }
          >
            {tx("Download ·") + " "}{labels[index]}
          </button>
          <button
            type="button"
            className="flex size-10 shrink-0 items-center justify-center text-[#885048]"
            aria-label={tx("Delete") + " " + labels[index]}
            onClick={() => {
              if (
                window.confirm(
                  tx("Remove {0}? {1}’s visit notes will stay in their history.", labels[index], petName)
                )
              )
                void work(async () => {
                  let message = "Document removed. Visit saved.";
                  try {
                    await deleteMedicalVisitDocument(doc.id);
                  } catch (error) {
                    if (!(error instanceof HttpError) || error.status !== 503)
                      throw error;
                    // Storage cleanup can fail after the row was already removed.
                    const result = error.data;
                    if (
                      !result ||
                      typeof result !== "object" ||
                      !("deleted" in result) ||
                      result.deleted !== true
                    )
                      throw new Error(
                        "Removal couldn’t be confirmed. Refresh this visit before trying again."
                      );
                    message = "Document removed from this visit. File cleanup is incomplete. No need to retry.";
                  }
                  update(visit.documents.filter((d) => d.id !== doc.id));
                  setNotice(message);
                });
            }}
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      <input
        ref={input}
        className="hidden"
        type="file"
        aria-label={tx("Choose clinic document")}
        accept="application/pdf,image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          setNotice("");
          setError("");
          if (!f) return;
          if (
            f.size > 15 * 1024 * 1024 ||
            ![
              "application/pdf",
              "image/jpeg",
              "image/png",
              "image/webp",
            ].includes(f.type)
          ) {
            setError(tx("Choose a PDF, JPG, PNG or WebP up to 15 MB."));
            return;
          }
          setFile(f);
        }}
      />
      {!file ? (
        <button
          type="button"
          className={action}
          onClick={() => input.current?.click()}
        >
          <Paperclip className="size-4" aria-hidden />
          {tx("Add document")}
        </button>
      ) : (
        <div>
          <p className="break-all">
            {tx("Attach") + " "}{file.name}{" " + tx("to this visit for") + " "}{petName}?
          </p>
          <button
            type="button"
            className={action}
            onClick={() =>
              void work(async () => {
                try {
                  const saved = await uploadMedicalVisitDocument(visit.id, file);
                  if (visit.documents.some(doc => doc.id === saved.id)) {
                    setNotice(tx("This document is already attached to this visit."));
                  } else {
                    update([...visit.documents, saved]);
                    setNotice(tx("Document added."));
                  }
                  setFile(undefined);
                } catch {
                  setError(tx("We couldn’t confirm the upload. Try attaching the same file again."));
                }
              })
            }
          >
            {tx("Attach document")}
          </button>
          <button
            type="button"
            className="min-h-10 px-3 underline"
            onClick={() => {
              setFile(undefined);
              setError("");
            }}
          >
            {tx("Cancel")}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          {tx(error)}
        </p>
      )}
      {(busy || notice) && (
        <p role="status">{busy ? tx("Working on document…") : tx(notice)}</p>
      )}
    </fieldset>
  );
}
