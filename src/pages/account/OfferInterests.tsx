import { useEffect, useState } from "react";
import { getOfferInterests, setOfferInterests, type OfferInterests } from "@/lib/api";

const options = [
  ["outdoors", "Walks & hikes"], ["social", "Pet meetups"], ["travel", "Pet-friendly travel"],
  ["grooming", "Grooming"], ["food", "Food & treats"], ["supplies", "Toys & supplies"],
  ["activity", "Activities"], ["daycare_training", "Daycare & training"], ["medical", "Vet services"],
  ["service", "Other services"], ["other", "Other"],
];
const isTopic = (key: string) => ["outdoors", "social", "travel"].includes(key);

export function OfferInterestsPanel({ initial, onSaved }: { initial?: OfferInterests; onSaved?: (value: OfferInterests) => void }) {
  const [prefs, setPrefs] = useState(initial);
  const [choices, setChoices] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = (value: OfferInterests) => {
      if (!active) return;
      setPrefs(value);
      setChoices([...value.topics, ...value.preferred_categories]);
      setOpen(!value.reviewed);
    };
    if (initial) load(initial);
    else void getOfferInterests().then(load).catch(() => undefined);
    return () => { active = false; };
  }, [initial?.reviewed, Boolean(initial)]);

  if (!prefs || (!initial && prefs.reviewed)) return null;
  async function store(skip = false) {
    setBusy(true);
    setError(false);
    try {
      const value = await setOfferInterests(
        skip ? prefs!.topics : choices.filter(isTopic),
        skip ? prefs!.preferred_categories : choices.filter((key) => !isTopic(key)),
      );
      setPrefs(value);
      setChoices([...value.topics, ...value.preferred_categories]);
      setOpen(false);
      onSaved?.(value);
    } catch { setError(true); } finally { setBusy(false); }
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-xs font-semibold text-[#3F7652] underline underline-offset-4">Edit my interests</button>;
  return (
    <section aria-label="Offer interests" className="my-4 rounded-2xl border border-[#D8E8D9] bg-white p-4 text-left text-[#315B42]">
      <h3 className="text-sm font-bold">What would you and your pet like to explore?</h3>
      <p className="mt-1 text-xs leading-5 text-[#58715D]">Pick a few interests for Local Offers. You can change these any time.</p>
      <div className="my-3 flex flex-wrap gap-2">{options.map(([id, label]) => {
        const chosen = choices.includes(id);
        return <button key={id} type="button" aria-pressed={chosen} disabled={busy} onClick={() => setChoices(chosen ? choices.filter(x => x !== id) : [...choices, id])}
          className={"rounded-full border px-3 py-2 text-xs " + (chosen ? "border-[#3F7652] bg-[#EAF4EA] font-bold" : "border-[#D8E8D9]")}>{chosen ? "✓ " : "+ "}{label}</button>;
      })}</div>
      <button type="button" disabled={busy} className="rounded-lg bg-[#3F7652] px-4 py-2 text-xs font-bold text-white" onClick={() => void store()}>{busy ? "Saving…" : "Save interests"}</button>
      <button type="button" disabled={busy} className="ml-4 text-xs font-semibold" onClick={() => void store(true)}>{prefs.reviewed ? "Cancel" : "Skip for now"}</button>
      {error && <p role="alert" className="mt-2 text-xs">Couldn’t save your interests. Please try again.</p>}
    </section>
  );
}
