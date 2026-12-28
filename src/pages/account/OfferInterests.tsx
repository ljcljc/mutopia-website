import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { getOfferInterests, setOfferInterests, type OfferInterests } from "@/lib/api";

const options = [
  ["outdoors", "Walks & hikes"], ["social", "Pet meetups"], ["travel", "Pet-friendly travel"],
  ["grooming", "Grooming"], ["food", "Food & treats"], ["supplies", "Toys & supplies"],
  ["activity", "Activities"], ["daycare_training", "Daycare & training"], ["medical", "Vet services"],
  ["service", "Other services"], ["other", "Other"],
];
const isTopic = (key: string) => ["outdoors", "social", "travel"].includes(key);

const selectedKeys = (prefs: OfferInterests) => [...prefs.topics, ...prefs.preferred_categories];
const sameChoices = (a: string[], b: string[]) => a.length === b.length && a.every(key => b.includes(key));

export function OfferInterestsPanel({ initial, onSaved }: { initial?: OfferInterests; onSaved?: (value: OfferInterests) => void }) {
  const tx = useSiteText();
  const [loaded, setLoaded] = useState<OfferInterests>();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [reload, setReload] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (initial) return;
    let active = true;
    void getOfferInterests().then(value => {
      if (active) setLoaded(value);
    }).catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [initial, reload]);

  const [base, setBase] = useState<OfferInterests>();
  const [review, setReview] = useState(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const prefs = initial ?? loaded;
  if (!prefs && loadFailed) return (
    <p role="status" className="my-3 text-xs text-[#48664F]">
      {tx("Couldn’t load your interests. Your other care tools are available.")}{" "}
      <button type="button" className="font-semibold underline" onClick={() => {
        setLoadFailed(false);
        setReload(n => n + 1);
      }}>{tx("Retry interests")}</button>
    </p>
  );
  if (!prefs || (!initial && prefs.reviewed && !editing)) return null;
  const source = base ?? prefs;
  const choices = draft ?? selectedKeys(source);
  function cancel() {
    setDraft(null);
    setBase(undefined);
    setEditing(false);
    setError(false);
    setReview(false);
  }
  function accept(value: OfferInterests) {
    if (!active.current) return;
    setLoaded(value);
    cancel();
    onSaved?.(value);
  }
  function compare(current: OfferInterests) {
    const before = selectedKeys(source);
    const latest = selectedKeys(current);
    // Apply just the owner's explicit additions/removals to a draft, never to the server.
    const combined = latest.filter(key => !before.includes(key) || choices.includes(key));
    for (const key of choices) {
      if (!before.includes(key) && !combined.includes(key)) combined.push(key);
    }
    setDraft(combined);
    setBase(current);
    setEditing(true);
    setReview(true);
  }
  async function store(skip = false) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const latest = await getOfferInterests();
      if (!active.current) return;
      const currentKeys = selectedKeys(latest);
      if (latest.reviewed && (skip || sameChoices(choices, currentKeys))) {
        accept(latest);
        return;
      }
      if (!skip && (source.reviewed !== latest.reviewed || !sameChoices(selectedKeys(source), currentKeys))) {
        compare(latest);
        return;
      }
      const topics = skip ? latest.topics : choices.filter(isTopic);
      const categories = skip ? latest.preferred_categories : choices.filter(key => !isTopic(key));
      try {
        accept(await (latest.revision
          ? setOfferInterests(topics, categories, latest.revision)
          : setOfferInterests(topics, categories)));
      } catch (err) {
        if (!active.current) return;
        if (!err || typeof err !== "object" || !("status" in err) || err.status !== 409) throw err;
        const current = await getOfferInterests();
        if (!active.current) return;
        if (current.reviewed && (skip || sameChoices(choices, selectedKeys(current)))) accept(current);
        else compare(current);
      }
    } catch {
      if (active.current) setError(true);
    } finally {
      if (active.current) setBusy(false);
    }
  }
  if (prefs.reviewed && !editing) return <button type="button" onClick={() => { setBase(prefs); setEditing(true); }} className="text-xs font-semibold text-[#3F7652] underline underline-offset-4">{tx("Edit my interests")}</button>;
  return (
    <section aria-label={tx("Offer interests")} className="my-4 rounded-2xl border border-[#D8E8D9] bg-white p-4 text-left text-[#315B42]">
      <h3 className="text-sm font-bold">{tx("What would you and your pet like to explore?")}</h3>
      <p className="mt-1 text-xs leading-5 text-[#58715D]">{tx("Pick a few interests for Local Offers. You can change these any time.")}</p>
      {review && (
        <div role="status" className="mt-3 rounded-xl bg-[#EFF7EF] p-3 text-xs leading-5">
          <p>{tx("Interests changed elsewhere. Review the combined choices below before saving.")}</p>
          <button type="button" className="mt-1 min-h-9 font-semibold underline" disabled={busy}
            onClick={() => accept(source)}>{tx("Use saved interests")}</button>
        </div>
      )}
      <div className="my-3 flex flex-wrap gap-2">{options.map(([id, label]) => {
        const chosen = choices.includes(id);
        return <button key={id} type="button" aria-pressed={chosen} disabled={busy} onClick={() => {
            setBase(source);
            setError(false);
            setDraft(chosen ? choices.filter(x => x !== id) : [...choices, id]);
          }}
          className={"rounded-full border px-3 py-2 text-xs " + (chosen ? "border-[#3F7652] bg-[#EAF4EA] font-bold" : "border-[#D8E8D9]")}>{chosen ? "✓ " : "+ "}{tx(label)}</button>;
      })}</div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} className="rounded-lg bg-[#3F7652] px-4 py-2 text-xs font-bold text-white" onClick={() => void store()}>{busy ? tx("Saving…") : tx("Save interests")}</button>
        {!review && <button type="button" disabled={busy} className="min-h-9 text-xs font-semibold" onClick={prefs.reviewed ? cancel : () => void store(true)}>{prefs.reviewed ? tx("Cancel") : tx("Skip for now")}</button>}
      </div>
      {error && <p role="alert" className="mt-2 text-xs">{tx("Couldn’t save your interests. Please try again.")}</p>}
    </section>
  );
}
