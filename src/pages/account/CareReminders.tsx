import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { getReminders, saveReminders, type PetOut, type PetReminders, type ReminderPlan, type VetDate } from "@/lib/api";

const input = "block w-full min-w-0 rounded-lg border border-[#D8E8D9] bg-white p-2 text-sm mt-1";
const action = "inline-flex rounded-lg border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-semibold text-[#3F7652]";
const pretty = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("en-CA", { day: "numeric", month: "short", year: "numeric" });

export function CareReminderLink({ pet, data }: { pet: PetOut; data?: PetReminders }) {
  const due = data?.upcoming.filter(item => item.remind_on <= data.today) ?? [];
  const link = "/account/reports?reminders=1&pet_id=" + pet.id;
  const item = due[0];
  return <Link to={link} className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-[#F1F7EF] p-3 text-center text-xs font-semibold text-[#315B42]">
      <CalendarDays className="size-4 shrink-0" />
      {item ? item.label + " · " + pretty(item.due) + (due.length > 1 ? " and " + (due.length - 1) + " more" : "") : "Set care reminders for " + pet.name}
      <span aria-hidden>→</span>
    </Link>;
}

export function CareReminders({ pet, focus = false }: { pet: PetOut; focus?: boolean }) {
  const [data, setData] = useState<PetReminders>();
  const [draft, setDraft] = useState<ReminderPlan>();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setError("");
    void getReminders(pet.id).then(value => {
      if (!active) return;
      setData(value);
      setDraft(value.plan);
    }).catch(() => { if (active) setError("Couldn’t load reminders."); });
    return () => { active = false; };
  }, [pet.id, retry]);
  useEffect(() => {
    if (focus && data) document.getElementById("care-reminders")?.scrollIntoView({ block: "start" });
  }, [focus, data]);

  if (!data || !draft || data.pet_id !== pet.id) return error ?
    <p role="alert" className="my-4 text-sm">{error} <button className={action} onClick={() => setRetry(retry + 1)}>Retry</button></p> : null;
  const { today, last_service: recent } = data;
  const provider = data.plan.favourite_name;
  const salon = data.plan.favourite_kind === "salon";
  const patch = (change: Partial<ReminderPlan>) => setDraft({ ...draft, ...change });
  const editVet = (index: number, change: Partial<VetDate>) => patch({ vet_dates: draft.vet_dates.map((row, i) => index === i ? { ...row, ...change } : row) });
  async function save(plan: ReminderPlan) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const value = await saveReminders(pet.id, plan);
      setData(value);
      setDraft(value.plan);
      setEditing(false);
      setNotice("Reminders saved for " + pet.name + ".");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save your reminders. Check the dates and try again.");
    } finally { setBusy(false); }
  }
  return <section id="care-reminders" className="mb-6 scroll-mt-24 rounded-2xl border border-[#D8E8D9] bg-white p-4 text-sm text-[#315B42] shadow-sm sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-comfortaa text-lg font-bold">Upcoming care for {pet.name}</h2>
      {!editing && <button className={action} onClick={() => { setEditing(true); setNotice(""); }}>Manage reminders</button>}
    </div>
    <p className="mt-2 text-xs text-[#58715D]">These dates stay with your account. We’ll remind you in your inbox.</p>
    {!editing && <div className="mt-3 space-y-2">
      {data.upcoming.map((item, index) => <div key={index} className="rounded-xl bg-[#F7FBF7] p-3">
        <div className="flex flex-wrap justify-between gap-1 font-semibold"><span>{item.label}</span><span>{item.due < today ? "Review · " : ""}{pretty(item.due)}</span></div>
        <p className="mt-1 text-xs leading-5">{item.note}</p>
        {item.kind === "grooming_due" && !salon && <Link className={action + " mt-2"} to="/booking">Start At Your Door Grooming</Link>}
        {item.kind === "bath" && <button className={action + " mt-2"} disabled={busy} onClick={() => void save({ ...draft, last_bath: today })}>Record a bath today</button>}
      </div>)}
      {!data.upcoming.length && <p>Add dates for bathing, grooming or a visit to the vet.</p>}
      {recent?.name && recent.name !== provider && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">Happy with {recent.name} on {pretty(recent.date)}?
        <button disabled={busy} className={action} onClick={() => void save({ ...draft, favourite_name: recent.name, favourite_kind: recent.kind })}>Remember {recent.name}</button>
      </div>}
      {provider && <p className="text-xs">Favourite {salon ? "salon" : "groomer"} · {provider}</p>}
      {(!draft.bath_days || (!data.default_grooming_days && draft.grooming_days == null)) && <button className="mt-1 text-xs font-bold underline" onClick={() => setEditing(true)}>How often does {pet.name} need a bath or grooming?</button>}
    </div>}
    {editing && <form className="mt-4 space-y-4" onSubmit={event => { event.preventDefault(); void save(draft); }}>
      <fieldset disabled={busy} className="space-y-4">
        <p className="text-xs">{pet.birthday ? "Birthday from My Pets · " + pretty(pet.birthday) : "Add a birthday in My Pets for a yearly reminder."} <Link to="/account/pets" className="underline">My Pets</Link></p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>Last bath<input className={input} type="date" max={today} required={!!draft.bath_days} value={draft.last_bath || ""} onChange={e => patch({ last_bath: e.target.value || null })} /></label>
          <label>Bath interval in days<input className={input} type="number" min="1" max="365" placeholder="Off" value={draft.bath_days || ""} onChange={e => patch({ bath_days: Number(e.target.value) || null })} /></label>
          <label>Last grooming outside Mutopia<input className={input} type="date" max={today} required={!recent && !!draft.grooming_days} value={draft.last_grooming || ""} onChange={e => patch({ last_grooming: e.target.value || null })} /></label>
          <label>Grooming interval in days<input className={input} type="number" min="0" max="365" placeholder={data.default_grooming_days ? "Profile · " + data.default_grooming_days : "Off"} value={draft.grooming_days ?? ""} onChange={e => patch({ grooming_days: e.target.value === "" ? null : Number(e.target.value) })} /></label>
        </div>
        <p className="text-xs leading-5">{recent && "Latest Mutopia visit · " + pretty(recent.date) + ". "}We use the most recent grooming date. Leave the interval blank to use My Pets, or enter 0 to switch it off.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>Favourite provider<input className={input} value={draft.favourite_name} maxLength={160} placeholder="Optional" onChange={e => patch({ favourite_name: e.target.value })}/></label>
          <label>Service<select className={input} required={!!draft.favourite_name.trim()} value={draft.favourite_kind} onChange={e => patch({ favourite_kind: e.target.value as ReminderPlan["favourite_kind"] })}><option value="">Choose a service</option><option value="salon">Salon · contact directly</option><option value="at_home">At Your Door Grooming</option></select></label>
        </div>
        <h3 className="font-bold">Dates from your vet</h3>
        <p className="text-xs leading-5">{pet.weight_value && "Profile weight · " + pet.weight_value + " " + (pet.weight_unit || "") + ". "}Enter the next date your vet advised. Mutopia won’t calculate a dose or treatment schedule.</p>
        {draft.vet_dates.map((row, i) => <div key={i} className="grid gap-3 rounded-xl bg-[#F7FBF7] p-3 sm:grid-cols-2">
          <label className="sm:col-span-2">{row.kind === "vaccine" ? "Vaccination" : "Parasite prevention"}<input className={input} placeholder="Name (optional)" maxLength={80} value={row.name} onChange={e => editVet(i, { name: e.target.value })}/></label>
          <label>Previous date<input className={input} type="date" max={today} value={row.last || ""} onChange={e => editVet(i, { last: e.target.value || null })}/></label>
          <label>Next date<input className={input} required type="date" min={row.last || "1900-01-01"} value={row.due} onChange={e => editVet(i, { due: e.target.value })}/></label>
          <button type="button" className="text-left text-xs underline" onClick={() => patch({ vet_dates: draft.vet_dates.filter((_, n) => n !== i) })}>Remove reminder</button>
        </div>)}
        <div className="flex flex-wrap gap-2">{(["vaccine","parasite"] as const).map(kind => <button type="button" key={kind} className={action} onClick={() => patch({ vet_dates: [...draft.vet_dates, { kind, name: "", due: "", last: null }] })}>+ {kind === "vaccine" ? "Vaccination" : "Parasite prevention"}</button>)}</div>
        <button type="submit" className="rounded-lg bg-[#3F7652] px-4 py-2 font-semibold text-white">{busy ? "Saving…" : "Save reminders"}</button>
        <button type="button" className="ml-4" onClick={() => { setEditing(false); setDraft(data.plan); setError(""); }}>Cancel</button>
      </fieldset>
    </form>}
    {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="mt-2 text-xs">{notice}</p>}
  </section>;
}
