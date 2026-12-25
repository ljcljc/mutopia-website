import { buildImageUrl, type PartnerWorkspaceOut } from "@/lib/api";
import { AREA_LABELS } from "@/lib/salonReport";

type Customer = PartnerWorkspaceOut["customers"][number];
type Pet = Customer["pets"][number];
type Visit = Pet["visits"][number];

export function SalonReport({ customer, pet, visit }: { customer: Customer; pet: Pet; visit: Visit }) {
  const ready = visit.analysis_status === "succeeded" && Boolean(visit.analysis_summary);
  const preparing = ["pending", "running"].includes(visit.analysis_status);
  const notes = [
    ["Grooming notes", visit.overall_note],
    ["Handover note", visit.handover_note],
  ];
  return (
    <article className="space-y-4 break-words rounded-2xl border border-[#D8E8D9] bg-white p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-comfortaa font-bold text-[#315B42]">{pet.name} · {visit.visit_date}</h2>
          <p className="mt-1 text-xs text-[#526B57]">{customer.owner_name} · {customer.owner_email}</p>
        </div>
        <span role="status" className="rounded-full bg-[#F1F8F1] px-3 py-1 text-xs font-bold text-[#315B42]">
          {ready ? "AI summary ready" : preparing ? "Preparing AI summary…" : "Report saved"}
        </span>
      </header>
      {ready && (
        <section className="rounded-xl bg-[#F7FBF7] p-4 text-sm leading-6 text-[#36563F]">
          <h3 className="font-bold">AI-assisted grooming summary</h3>
          <p className="mt-1 whitespace-pre-wrap">{visit.analysis_summary}</p>
          {Object.entries(visit.analysis_results ?? {}).map(([area, result]) => (
            <p key={area} className="mt-2"><strong>{AREA_LABELS[area] ?? area}</strong> · {result.description}</p>
          ))}
          <p className="mt-3 text-xs text-[#526B57]">Grooming observations only. Contact a veterinarian for medical advice.</p>
        </section>
      )}
      {visit.analysis_status === "failed" && <p className="text-sm text-[#81563C]">AI summary unavailable. Your notes and photos are saved.</p>}
      {notes.map(([label, note]) => note && (
        <section key={label} className="text-sm leading-6 text-[#526B57]">
          <h3 className="font-bold text-[#315B42]">{label}</h3>
          <p className="whitespace-pre-wrap">{note}</p>
        </section>
      ))}
      {visit.photos.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-bold text-[#315B42]">Inspection photos ({visit.photos.length})</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {visit.photos.map((photo, index) => {
              const label = AREA_LABELS[photo.area] ?? photo.area;
              const src = buildImageUrl(photo.url);
              return (
                <figure key={`${photo.area}-${index}`} className="min-w-0">
                  <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`Open ${label} photo ${index + 1}`}>
                    <img src={src} alt={`${pet.name} · ${label}`} className="aspect-square w-full rounded-xl object-cover" />
                  </a>
                  <figcaption className="mt-1 text-xs leading-5 text-[#526B57]">
                    <strong className="block">{label}</strong>{photo.description}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
}
