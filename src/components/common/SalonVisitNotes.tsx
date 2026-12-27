import { AREA_LABELS } from "@/lib/salonReport";
import { OBSERVATION_GROUPS } from "@/modules/groomer/photoHealthConfig";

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
};

// Use only the groomer's saved fields. AI results have a separate lifecycle.
export function SalonVisitNotes({ visit }: { visit: VisitNotes }) {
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
  if (!grade && !tags.length && !notes.length) return null;

  return (
    <section aria-label="Salon observations" className="mb-4 w-full min-w-0 space-y-3 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] p-4 text-sm leading-6 text-[#36563F] [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-[#315B42]">Salon observations</h3>
        {grade && <span className="text-xs font-semibold">{grade}</span>}
      </div>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {tags.map(tag => (
            <li key={tag.value} className="rounded-lg border border-[#D8E8D9] bg-white px-2.5 py-1 text-xs font-medium">
              {tag.value === "parasites" ? "Possible signs of parasites" : tag.label}
            </li>
          ))}
        </ul>
      )}
      {notes.length > 0 && (
        <dl className="space-y-2">
          {notes.map(({ key, label, text }) => (
            <div key={key}>
              <dt className="text-xs font-semibold text-[#315B42]">{label}</dt>
              <dd><p className="whitespace-pre-wrap">{text}</p></dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-xs leading-5 text-[#526B57]">
        Recorded by the groomer during this visit. For medical advice, contact your veterinarian.
      </p>
    </section>
  );
}
