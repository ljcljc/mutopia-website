import { useSiteText } from "@/i18n/language";
import { useEffect, useState } from "react";
import { Syringe } from "lucide-react";
import { listPetVaccinationRecords, type VaccinationRecordOut } from "@/lib/api";

export function VaccinationRecordSection({ petId }: { petId: number }) {
  const tx = useSiteText();
  const [records, setRecords] = useState<VaccinationRecordOut[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listPetVaccinationRecords(petId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRecords(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [petId]);

  return (
    <section className="rounded-[12px] bg-white p-3 shadow-[0px_8px_12px_0px_rgba(0,0,0,0.1)] sm:p-5">
      <h2 className="mb-3 font-comfortaa text-[16px] font-semibold leading-7 text-[#4A3C2A]">
        {tx("Vaccination record")}
      </h2>
      {records?.length ? (
        <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 font-comfortaa">
          {records.map(({ label, last, due, cycle }) => (
            <li key={label} className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#EAE5F1] text-[#5C3C78]">
                  <Syringe aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-[#394152]">{tx(label)}</p>
                  <p className="text-xs text-[#687182]">{tx("Last:") + " "}{last}</p>
                </div>
              </div>
              {due && (
                <div className="shrink-0 text-right text-sm text-[#442F55]">
                  <p>{tx("Due") + " "}{due}</p>
                  {cycle && (
                    <span className={`mt-1 inline-block rounded-full px-2 py-1 text-xs ${cycle === "1 year" ? "bg-[#DCF5E6] text-[#367451]" : "bg-[#F7F2CB] text-[#88590E]"}`}>
                      {cycle}
                    </span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-sm text-[#687182]">
          {failed ? tx("Vaccination records are unavailable.") : records ? tx("No vaccination records yet.") : tx("Loading vaccination records…")}
        </p>
      )}
    </section>
  );
}
