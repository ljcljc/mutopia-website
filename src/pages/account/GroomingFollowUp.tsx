import { useSiteText } from "@/i18n/language";
import { useState } from "react";
import { CalendarDays } from "lucide-react";
import type { GroomingReminderChange, PetReminders } from "@/lib/api";
import { careDateLabel, shiftDay } from "./carePeriod";

const presets = [28, 42, 56];

export function GroomingFollowUp({
  data, petName, busy, onSave, onCancel, onSetDate,
}: {
  data: PetReminders;
  petName: string;
  busy: boolean;
  onSave: (change: GroomingReminderChange) => void;
  onCancel: () => void;
  onSetDate: () => void;
}) {
  const tx = useSiteText();
  const { last_service: recent, plan } = data;
  const current = plan.grooming_days ?? data.default_grooming_days ?? 0;
  const [choice, setChoice] = useState<number | "custom" | null>(
    !current ? null : presets.includes(current) ? current : "custom"
  );
  const [custom, setCustom] = useState(current && !presets.includes(current) ? String(current) : "");
  const [remember, setRemember] = useState(false);
  const anchor = [plan.last_grooming, recent?.date].filter(Boolean).sort().pop();
  const lastProvider = recent && recent.date === anchor && recent.name.trim() &&
    (recent.kind === "salon" || recent.kind === "at_home") ? recent : null;
  const different = lastProvider && (plan.favourite_kind !== lastProvider.kind || plan.favourite_name !== lastProvider.name);
  const days = choice === "custom" ? (/^\d{1,3}$/.test(custom) ? Number(custom) : null) : choice;
  const valid = days !== null && (choice === 0 || (days >= 1 && days <= 365));
  const due = anchor && valid && days ? shiftDay(anchor, days) : null;
  const remind = due && days ? shiftDay(due, -Math.min(7, Math.max(1, Math.floor(days / 4)))) : null;
  const selected = (active: boolean) => "min-h-11 rounded-xl border px-3 py-2 text-sm font-bold " +
    (active ? "border-[#315B42] bg-[#315B42] text-white" : "border-[#CFE0D0] bg-white text-[#315B42] hover:bg-[#F1F8F1]");
  const cancel = <button type="button" className="min-h-11 px-3 font-semibold underline" onClick={onCancel}>{tx("Cancel")}</button>;

  if (!anchor) return (
    <div className="mt-4 rounded-xl bg-[#F4F9F3] p-4">
      <p>{tx("Add") + " "}{petName}{tx("’s last grooming date to start a reminder.")}</p>
      <button type="button" className={selected(true) + " mt-3"} onClick={onSetDate}>{tx("Add grooming date")}</button>
      {cancel}
    </div>
  );

  return (
    <form className="mt-4 rounded-2xl bg-[#F4F9F3] p-4" onSubmit={(event) => {
      event.preventDefault();
      if (busy || !valid || days === null) return;
      onSave({
        anchor, grooming_days: days, revision: plan.revision ?? "",
        ...(remember && lastProvider && days > 0
          ? { remember_name: lastProvider.name, remember_kind: lastProvider.kind } : {}),
      });
    }}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <legend className="mb-1 font-comfortaa text-base font-bold">{tx("When should") + " "}{petName}{" " + tx("go back?")}</legend>
        <p className="break-words text-sm">{tx("Last grooming ·") + " "}{careDateLabel(anchor)}
          {lastProvider && <span> · {lastProvider.name}</span>}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={tx("Grooming interval")}>
          {presets.map(d => (
            <button type="button" key={d} aria-pressed={choice === d} className={selected(choice === d)}
              onClick={() => setChoice(d)}>{d / 7}{" " + tx("weeks")}</button>
          ))}
          <button type="button" aria-pressed={choice === "custom"} className={selected(choice === "custom")}
            onClick={() => setChoice("custom")}>{tx("Custom")}</button>
        </div>
        {choice === "custom" && (
          <label className="block font-semibold">{tx("Days between visits (1–365)")}
            <input type="number" inputMode="numeric" required min={1} max={365} step={1}
              value={custom} onChange={e => setCustom(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-lg border border-[#CFE0D0] bg-white px-3" />
          </label>
        )}
        {due && remind && <div role="status" className="flex items-start gap-3 rounded-xl border border-[#D8E8D9] bg-white p-3">
          <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-bold">{due < data.today ? tx("Target date has passed") : tx("Next grooming")} · {careDateLabel(due)}</p>
            <p className="mt-1 text-xs leading-5">{remind <= data.today
              ? tx("The reminder window has started. Check the last visit date before saving.")
              : (tx("Inbox reminder ·") + " ") + careDateLabel(remind)}</p>
          </div>
        </div>}
        {choice !== 0 && different && (
          <label className="flex min-h-11 items-start gap-2 break-words">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-[#315B42]" />
            <span>{tx("Remember") + " "}{lastProvider.name}{" " + tx("as") + " "}{petName}{tx("’s favourite") + " "}{lastProvider.kind === "salon" ? tx("salon") : tx("groomer")}
              {plan.favourite_name && <span className="block text-xs">{tx("Replaces") + " "}{plan.favourite_name}.</span>}
            </span>
          </label>
        )}
        <p className="text-xs leading-5">{choice === 0 ? tx("This turns off grooming reminders only. Your other reminders and favourite stay saved.")
          : tx("This sets an inbox reminder only. No appointment will be booked.")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={!valid} className={selected(true) + " disabled:opacity-50"}>
            {busy ? tx("Saving…") : choice === 0 ? tx("Confirm turn off") : tx("Save grooming reminder")}
          </button>
          {cancel}
          {current > 0 && choice !== 0 && <button type="button" className="min-h-11 text-xs underline sm:ml-auto"
            onClick={() => setChoice(0)}>{tx("Turn off grooming reminders")}</button>}
        </div>
      </fieldset>
    </form>
  );
}
