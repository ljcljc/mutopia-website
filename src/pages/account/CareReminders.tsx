import { useEffect, useState } from "react";
import { GroomingFollowUp } from "./GroomingFollowUp";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { careKind, VetReminderEditor, intervals } from "./VetReminderEditor";
import {
  getReminders,
  saveGroomingReminder,
  saveReminders,
  type PetOut,
  type PetReminders,
  type ReminderPlan,
  type VetDate,
} from "@/lib/api";

const input =
  "block w-full min-w-0 rounded-lg border border-[#D8E8D9] bg-white p-2 text-sm mt-1";
const action =
  "inline-flex rounded-lg border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-semibold text-[#3F7652]";
const pretty = (value: string) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-CA", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function CareReminderLink({
  pet,
  data,
}: {
  pet: PetOut;
  data?: PetReminders;
}) {
  const due =
    data?.upcoming.filter((item) => item.remind_on <= data.today) ?? [];
  const link = "/account/reports?reminders=1&pet_id=" + pet.id;
  const item = due[0];
  return (
    <Link
      to={link}
      className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-[#F1F7EF] p-3 text-center text-xs font-semibold text-[#315B42]"
    >
      <CalendarDays className="size-4 shrink-0" />
      {item
        ? item.label +
          " · " +
          pretty(item.due) +
          (due.length > 1 ? " and " + (due.length - 1) + " more" : "")
        : "Set care reminders for " + pet.name}
      <span aria-hidden>→</span>
    </Link>
  );
}

export function CareReminders({
  pet,
  focus = false,
  startGrooming = false,
}: {
  pet: PetOut;
  focus?: boolean;
  startGrooming?: boolean;
}) {
  const [data, setData] = useState<PetReminders>();
  const [draft, setDraft] = useState<ReminderPlan>();
  const [grooming, setGrooming] = useState(startGrooming);
  const [editing, setEditing] = useState(false);
  const [vetEditor, setVetEditor] = useState<{
    initial: VetDate;
    index?: number;
    advance: boolean;
  }>();
  const [removeIndex, setRemoveIndex] = useState<number>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setError("");
    void getReminders(pet.id)
      .then((value) => {
        if (!active) return;
        setData(value);
        setDraft(value.plan);
      })
      .catch(() => {
        if (active) setError("Couldn’t load reminders.");
      });
    return () => {
      active = false;
    };
  }, [pet.id, retry]);
  useEffect(() => {
    if (focus && data)
      document
        .getElementById("care-reminders")
        ?.scrollIntoView?.({ block: "start" });
  }, [focus, data]);

  if (!data || !draft || data.pet_id !== pet.id)
    return error ? (
      <p role="alert" className="my-4 text-sm">
        {error}{" "}
        <button className={action} onClick={() => setRetry(retry + 1)}>
          Retry
        </button>
      </p>
    ) : null;
  const { today, last_service: recent } = data;
  const provider = data.plan.favourite_name;
  const salon = data.plan.favourite_kind === "salon";
  const patch = (change: Partial<ReminderPlan>) =>
    setDraft({ ...draft, ...change });
  function openVet(initial: VetDate, index?: number, advance = false) {
    setRemoveIndex(undefined);
    setNotice("");
    setError("");
    setVetEditor({ initial, index, advance });
  }
  const menu: VetDate["kind"][] = ["wellness", "parasite", "vaccine"];
  const hasCheckup = data.plan.vet_dates.some(
    (item) => item.kind === "wellness"
  );
  const save = (plan: ReminderPlan) => commit(() => saveReminders(pet.id, plan));
  async function commit(request: () => Promise<PetReminders>, groomingOnly = false) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const value = await request();
      setGrooming(false);
      setData(value);
      setDraft(value.plan);
      setEditing(false);
      setVetEditor(undefined);
      setRemoveIndex(undefined);
      const due = value.upcoming.find(item => item.kind === "grooming_due");
      setNotice(!groomingOnly ? "Reminders saved for " + pet.name + "." : due
        ? `Grooming reminder saved for ${pet.name}. Next grooming · ${pretty(due.due)}.`
        : `Grooming reminders are off for ${pet.name}.`);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Couldn’t save your reminders. Check the dates and try again."
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="care-reminders"
      className="mb-6 scroll-mt-24 rounded-2xl border border-[#D8E8D9] bg-white p-4 text-sm text-[#315B42] shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-comfortaa text-lg font-bold">
          Upcoming care for {pet.name}
        </h2>
        {!editing && !vetEditor && !grooming && (
          <button
            disabled={busy}
            className={action}
            onClick={() => {
              setEditing(true);
              setNotice("");
            }}
          >
            Bath & grooming settings
          </button>
        )}
      </div>
      <p className="mt-2 text-xs text-[#58715D]">
        These dates stay with your account. We’ll remind you in your inbox.
      </p>
      {grooming && (
        <GroomingFollowUp key={data.plan.revision} data={data} petName={pet.name} busy={busy}
          onSave={change => void commit(() => saveGroomingReminder(pet.id, change), true)}
          onCancel={() => { setGrooming(false); setError(""); }}
          onSetDate={() => { setGrooming(false); setEditing(true); }} />
      )}
      {vetEditor && (
        <VetReminderEditor
          pet={pet}
          data={data}
          initial={vetEditor.initial}
          advance={vetEditor.advance}
          busy={busy}
          onCancel={() => {
            setVetEditor(undefined);
            setError("");
          }}
          onSave={(value) => {
            const rows = [...data.plan.vet_dates];
            if (vetEditor.index == null) rows.push(value);
            else rows[vetEditor.index] = value;
            void save({
              ...data.plan,
              vet_dates: rows,
              advance_index: vetEditor.advance ? vetEditor.index : undefined,
            });
          }}
        />
      )}
      {!editing && !vetEditor && !grooming && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2 pb-2">
            {menu
              .filter((kind) => kind !== "wellness" || !hasCheckup)
              .map((kind) => (
                <button
                  type="button"
                  key={kind}
                  className={action}
                  disabled={busy}
                  onClick={() =>
                    openVet({ kind, last: null, name: "", due: "" })
                  }
                >
                  + {careKind[kind]}
                </button>
              ))}
          </div>
          {data.upcoming.map((item, index) => (
            <div key={index} className="rounded-xl bg-[#F7FBF7] p-3">
              <div className="flex flex-wrap justify-between gap-1 font-semibold">
                <span>{item.label}</span>
                <span>
                  {item.due < today ? "Review · " : ""}
                  {pretty(item.due)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-5">{item.note}</p>
              {item.vet_index != null &&
                (() => {
                  const i = item.vet_index;
                  const entry = data.plan.vet_dates[i];
                  if (!entry) return null;
                  return (
                    <>
                      {entry.spec && (
                        <p className="mt-1 text-xs">{entry.spec}</p>
                      )}
                      {entry.last && (
                        <p className="mt-1 text-xs">
                          Last recorded · {pretty(entry.last)}{" "}
                          {entry.cycle && " · " + intervals[entry.cycle]}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          className={action}
                          onClick={() => openVet(entry, i, true)}
                        >
                          {entry.kind === "wellness"
                            ? "Record new checkup"
                            : entry.kind === "parasite"
                              ? "Record new treatment"
                              : "Record new vaccination"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={action}
                          onClick={() => openVet(entry, i)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className="ml-auto text-xs underline"
                          onClick={() => setRemoveIndex(i)}
                        >
                          Remove
                        </button>
                      </div>
                      {removeIndex === i && (
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                          Remove this reminder?
                          <button
                            type="button"
                            className={action}
                            disabled={busy}
                            onClick={() =>
                              void save({
                                ...data.plan,
                                vet_dates: data.plan.vet_dates.filter(
                                  (_, j) => j !== i
                                ),
                              })
                            }
                          >
                            Yes, remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setRemoveIndex(undefined)}
                          >
                            Keep it
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()}
              {item.kind === "grooming_due" && !salon && (
                <Link className={action + " mt-2"} to="/booking">
                  Start At Your Door Grooming
                </Link>
              )}
              {item.kind === "bath" && (
                <button
                  className={action + " mt-2"}
                  disabled={busy}
                  onClick={() => void save({ ...draft, last_bath: today })}
                >
                  Record a bath today
                </button>
              )}
            </div>
          ))}
          {data.vet_history?.length > 0 && (
            <details className="rounded-xl border border-[#D8E8D9] p-3 text-xs">
              <summary className="cursor-pointer font-bold">
                Past checkups & prevention ({data.vet_history.length})
              </summary>
              {data.vet_history.map((visit, i) => (
                <p className="mt-3" key={i}>
                  {visit.last && pretty(visit.last)} · {careKind[visit.kind]}{" "}
                  {visit.name} {visit.spec}
                </p>
              ))}
            </details>
          )}
          {!data.upcoming.length && (
            <p>Add dates for bathing, grooming or a visit to the vet.</p>
          )}
          {(recent || data.plan.last_grooming) && (
            <button type="button" className={action + " min-h-11"} disabled={busy}
              onClick={() => { setGrooming(true); setError(""); setNotice(""); }}>
              Plan next grooming
            </button>
          )}
          {recent?.name && (!data.plan.last_grooming || recent.date >= data.plan.last_grooming)
            && (recent.name !== provider || recent.kind !== data.plan.favourite_kind) && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              Happy with {recent.name} on {pretty(recent.date)}?
              <button
                disabled={busy}
                className={action}
                onClick={() =>
                  void save({
                    ...draft,
                    favourite_name: recent.name,
                    favourite_kind: recent.kind,
                  })
                }
              >
                Remember {recent.name}
              </button>
            </div>
          )}
          {provider && (
            <p className="text-xs">
              Favourite {salon ? "salon" : "groomer"} · {provider}
            </p>
          )}
          {(!draft.bath_days ||
            (!data.default_grooming_days && draft.grooming_days == null)) && (
            <button
              className="mt-1 text-xs font-bold underline"
              onClick={() => setEditing(true)}
            >
              How often does {pet.name} need a bath or grooming?
            </button>
          )}
        </div>
      )}
      {editing && (
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save(draft);
          }}
        >
          <fieldset disabled={busy} className="space-y-4">
            <p className="text-xs">
              {pet.birthday
                ? "Birthday from My Pets · " + pretty(pet.birthday)
                : "Add a birthday in My Pets for a yearly reminder."}{" "}
              <Link to="/account/pets" className="underline">
                My Pets
              </Link>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label>
                Last bath
                <input
                  className={input}
                  type="date"
                  max={today}
                  required={!!draft.bath_days}
                  value={draft.last_bath || ""}
                  onChange={(e) => patch({ last_bath: e.target.value || null })}
                />
              </label>
              <label>
                Bath interval in days
                <input
                  className={input}
                  type="number"
                  min="1"
                  max="365"
                  placeholder="Off"
                  value={draft.bath_days || ""}
                  onChange={(e) =>
                    patch({ bath_days: Number(e.target.value) || null })
                  }
                />
              </label>
              <label>
                Last grooming outside Mutopia
                <input
                  className={input}
                  type="date"
                  max={today}
                  required={!recent && !!draft.grooming_days}
                  value={draft.last_grooming || ""}
                  onChange={(e) =>
                    patch({ last_grooming: e.target.value || null })
                  }
                />
              </label>
              <label>
                Grooming interval in days
                <input
                  className={input}
                  type="number"
                  min="0"
                  max="365"
                  placeholder={
                    data.default_grooming_days
                      ? "Profile · " + data.default_grooming_days
                      : "Off"
                  }
                  value={draft.grooming_days ?? ""}
                  onChange={(e) =>
                    patch({
                      grooming_days:
                        e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                />
              </label>
            </div>
            <p className="text-xs leading-5">
              {recent && "Latest Mutopia visit · " + pretty(recent.date) + ". "}
              We use the most recent grooming date. Leave the interval blank to
              use My Pets, or enter 0 to switch it off.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label>
                Favourite provider
                <input
                  className={input}
                  value={draft.favourite_name}
                  maxLength={160}
                  placeholder="Optional"
                  onChange={(e) => patch({ favourite_name: e.target.value })}
                />
              </label>
              <label>
                Service
                <select
                  className={input}
                  required={!!draft.favourite_name.trim()}
                  value={draft.favourite_kind}
                  onChange={(e) =>
                    patch({
                      favourite_kind: e.target
                        .value as ReminderPlan["favourite_kind"],
                    })
                  }
                >
                  <option value="">Choose a service</option>
                  <option value="salon">Salon · contact directly</option>
                  <option value="at_home">At Your Door Grooming</option>
                </select>
              </label>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#3F7652] px-4 py-2 font-semibold text-white"
            >
              {busy ? "Saving…" : "Save reminders"}
            </button>
            <button
              type="button"
              className="ml-4"
              onClick={() => {
                setEditing(false);
                setDraft(data.plan);
                setError("");
              }}
            >
              Cancel
            </button>
          </fieldset>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {error}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setEditing(false);
              setVetEditor(undefined);
              setRemoveIndex(undefined);
              setData(undefined);
              setRetry((n) => n + 1);
            }}
          >
            Reload saved reminders
          </button>
        </p>
      )}
      {notice && (
        <p role="status" className="mt-2 text-xs">
          {notice}
        </p>
      )}
    </section>
  );
}
