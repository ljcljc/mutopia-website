import { useSiteText } from "@/i18n/language";
import { completedSalonChecks, AREA_LABELS } from "@/lib/salonReport";
import { INSPECTION_STEPS, OBSERVATION_GROUPS } from "@/modules/groomer/photoHealthConfig";

const grades = new Map([
  ["grade_a", "Grade A · Optimal"],
  ["grade_b", "Grade B · Minor care"],
  ["grade_c", "Grade C · Attention needed"],
  ["grade_d", "Grade D · High risk"],
]);

type VisitNotes = {
  observations: Record<string, unknown>;
  overall_professional_impression: string;
  overall_note: string;
  handover_note: string;
  analysis_status?: string;
  analysis_results?: Record<string, { status: string; description: string }>;
  photos?: Array<{ area: string; description?: string; finding_hints?: string[] }>;
};

const areas = Object.values(INSPECTION_STEPS).flatMap(step => step.areas);

// Summarize what the groomer actually documented. A photo alone is never
// evidence that an area is normal. Preserve sides and combine repeated photos.
function photoNotes(photos: VisitNotes["photos"]) {
  const grouped = new Map<string, Set<string>>();
  let count = 0;
  for (const photo of photos ?? []) {
    const area = photo.area === "coat_skin" ? "skin" : photo.area;
    const config = areas.find(item => item.area === area);
    if (!config && area !== "nose") continue;
    count++;
    const details = grouped.get(area) ?? new Set<string>();
    for (const hint of config?.hints ?? []) {
      if (Array.isArray(photo.finding_hints) && photo.finding_hints.includes(hint.value)) {
        details.add(hint.value === "parasites" ? "Possible signs of parasites" : hint.label);
      }
    }
    if (typeof photo.description === "string" && photo.description.trim()) {
      details.add(photo.description.trim());
    }
    grouped.set(area, details);
  }
  const entries = [...grouped].flatMap(([area, details]) => details.size
    ? [{ area, text: [...details].join(" · ") }] : []);
  return { count, areaCount: grouped.size, entries };
}

// Only completed individual checks can appear while the overall job is incomplete.
function PartialChecks({ results }: { results: VisitNotes["analysis_results"] }) {
  const tx = useSiteText();
  const checks = completedSalonChecks(results);
  if (!checks.length) return null;
  return (
    <section aria-label={tx("Partial AI observations")} className="mb-4 w-full min-w-0 rounded-xl border border-[#D8E8D9] bg-white p-4 text-sm leading-6 text-[#36563F] [overflow-wrap:anywhere]">
      <h3 className="font-bold">{tx("Partial AI observations")}</h3>
      <p className="mb-2 text-xs">{tx("Only completed checks appear here. The full AI summary is unavailable.")}</p>
      {checks.map(([area, check]) => (
        <p key={area}><strong>{tx(AREA_LABELS[area])}</strong> · {check.description}</p>
      ))}
      <p className="mt-2 text-xs">{tx("Visual grooming observations only. Contact your veterinarian for medical advice.")}</p>
    </section>
  );
}

export function SalonVisitNotes({ visit }: { visit: VisitNotes }) {
  const tx = useSiteText();
  const raw = visit.observations?.observation_tags;
  const selected = new Set(Array.isArray(raw) ? raw : []);
  const tags = OBSERVATION_GROUPS.flatMap(group => group.tags)
    .filter(tag => selected.has(tag.value));
  const grade = grades.get(visit.overall_professional_impression);
  const notes = [
    { key: "overall", label: "Grooming notes", text: visit.overall_note },
    { key: "handover", label: "Handover note", text: visit.handover_note },
    // Older reports may have notes for areas without a photo.
    ...Object.entries(AREA_LABELS).map(([key, label]) => ({
      key, label, text: visit.observations?.[key],
    })),
  ].flatMap(({ key, label, text }) =>
    typeof text === "string" && text.trim() ? [{ key, label, text: text.trim() }] : []
  );
  const incomplete = ["failed", "pending", "running"].includes(visit.analysis_status ?? "");
  const photos = photoNotes(incomplete ? visit.photos : undefined);
  const partial = incomplete && <PartialChecks results={visit.analysis_results} />;
  if (!grade && !tags.length && !notes.length && !photos.count) return partial || null;

  return (
    <>
      <section aria-label={tx("Salon observations")} className="mb-4 w-full min-w-0 space-y-3 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] p-4 text-sm leading-6 text-[#36563F] [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-[#315B42]">{incomplete ? tx("Grooming summary from your salon") : tx("Salon observations")}</h3>
          {grade && <span className="text-xs font-semibold">{grade}</span>}
        </div>
        {photos.count > 0 && (
          <p className="text-xs text-[#526B57]">
            {photos.count} {photos.count === 1 ? tx("photo") : tx("photos")}{" " + tx("across") + " "}{photos.areaCount} {photos.areaCount === 1 ? tx("area") : tx("areas")}.
            {" "}{tx("Based on the groomer’s entries only.")}
          </p>
        )}
        {tags.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {tags.map(tag => (
              <li key={tag.value} className="rounded-lg border border-[#D8E8D9] bg-white px-2.5 py-1 text-xs font-medium">
                {tag.value === "parasites" ? tx("Possible signs of parasites") : tx(tag.label)}
              </li>
            ))}
          </ul>
        )}
        {photos.entries.length > 0 && (
          <dl className="space-y-2 rounded-lg bg-white px-3 py-2">
            {photos.entries.map(({ area, text }) => (
              <div key={area}>
                <dt className="text-xs font-semibold">{tx(AREA_LABELS[area])}</dt>
                <dd className="whitespace-pre-wrap">{text}</dd>
              </div>
            ))}
          </dl>
        )}
        {notes.length > 0 && (
          <dl className="space-y-2">
            {notes.map(({ key, label, text }) => (
              <div key={key}>
                <dt className="text-xs font-semibold text-[#315B42]">{tx(label)}</dt>
                <dd><p className="whitespace-pre-wrap">{text}</p></dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-xs leading-5 text-[#526B57]">
          {tx("Recorded by the groomer during this visit. For medical advice, contact your veterinarian.")}
        </p>
      </section>
      {partial}
    </>
  );
}
