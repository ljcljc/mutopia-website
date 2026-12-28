import { useSiteText } from "@/i18n/language";
import { useState } from "react";
import { ArrowLeft, CalendarCheck, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import type { PetOut, PetReminders, VetCycle, VetDate } from "@/lib/api";
import { nextCalendarDate, recordCareLabel } from "./preventiveCalendar";

export const careKind = {
  wellness: "Routine checkup",
  parasite: "Parasite prevention",
  vaccine: "Vaccination",
};
export const intervals: Record<VetCycle, string> = {
  annual: "Adult · 12 months",
  senior: "Senior · 6 months",
  monthly: "1 calendar month",
  "4w": "4 weeks · 28 days",
  "8w": "8 weeks · 56 days",
  "12w": "12 weeks · 84 days",
};

type Step = "product" | "last" | "timing" | "confirm";
const field =
  "mt-2 block w-full min-w-0 rounded-xl border border-[#C9DCCC] bg-white p-3 text-sm font-normal text-[#284834]";
const choice =
  "rounded-xl border border-[#CFE0D0] bg-white px-3 py-2.5 text-left text-sm font-semibold text-[#315B42] hover:bg-[#EAF4EA] disabled:opacity-50";
const primary =
  "rounded-xl bg-[#356D4B] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50";
const pretty = (day: string) =>
  new Date(day + "T12:00:00").toLocaleDateString("en-CA", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

type Props = {
  pet: PetOut;
  data: PetReminders;
  initial: VetDate;
  advance: boolean;
  busy: boolean;
  onCancel: () => void;
  onSave: (value: VetDate) => void;
};

export function VetReminderEditor({
  pet,
  data,
  initial,
  advance,
  busy,
  onCancel,
  onSave,
}: Props) {
  const tx = useSiteText();
  const { guide, today } = data;
  const [row, setRow] = useState<VetDate>(() =>
    advance
      ? {
          ...initial,
          last: null,
          due: "",
          cycle: undefined,
          review_only: false,
        }
      : initial
  );
  const isPrevention = row.kind === "parasite";
  const wellness = row.kind === "wellness";
  const [step, setStep] = useState<Step>(wellness ? "last" : "product");
  const [other, setOther] = useState(Boolean(initial.name && !initial.product));
  const [error, setError] = useState("");
  const product = guide.products.find((p) => p.code === row.product);
  const pkg = product?.packages.find((p) => p.label === row.spec);
  const knownDate =
    row.last &&
    row.last >= "1900-01-01" &&
    row.last <= today &&
    (!advance || !initial.last || row.last > initial.last);
  const ageOk = product?.earliest && row.last && row.last >= product.earliest;
  const canUseLabel = !!(
    isPrevention &&
    knownDate &&
    product &&
    pkg?.matches &&
    ageOk
  );
  const cycles: VetCycle[] =
    wellness && knownDate && guide.wellness_options
      ? ["annual", "senior"]
      : canUseLabel && product
        ? product.cycles
        : [];
  const heading = careKind[row.kind];
  const dateType = wellness
    ? "checkup"
    : isPrevention
      ? "treatment"
      : "vaccination";

  function change(patch: Partial<VetDate>) {
    setError("");
    setRow((current) => ({ ...current, ...patch }));
  }
  function resetDate(patch: Partial<VetDate>) {
    change({ ...patch, due: "", cycle: undefined, review_only: false });
  }
  function move(next: Step) {
    setError("");
    setStep(next);
  }
  function back() {
    if (step === "confirm") move("timing");
    else if (step === "timing") move("last");
    else if (step === "last" && !wellness) move("product");
    else onCancel();
  }
  function reviewDate(cycle?: VetCycle) {
    const due = cycle && row.last ? nextCalendarDate(row.last, cycle) : row.due;
    if (row.review_only && due && due < today) {
      setError(tx("Choose today or a future date to contact your vet."));
      return;
    }
    if (
      !due ||
      due < "1900-01-01" ||
      due.length !== 10 ||
      (row.last && (row.review_only ? due < row.last : due <= row.last))
    ) {
      setError("Choose a date after the last " + dateType + ".");
      return;
    }
    change({ due, cycle, review_only: cycle ? false : row.review_only });
    move("confirm");
  }
  function next() {
    if (step === "product") {
      if (isPrevention && !(other || (product && pkg)))
        return setError(tx("Choose the exact package or select Other / unsure."));
      move("last");
    } else if (step === "last") {
      if (
        (advance || row.last) &&
        (!knownDate || !row.last || row.last < "1900-01-01")
      ) {
        setError(
          advance
            ? tx("Choose the new completed date after your previous record, up to today.")
            : tx("Enter a completed date, up to today.")
        );
        return;
      }
      if (row.cycle && !cycles.includes(row.cycle)) resetDate({});
      move("timing");
    } else if (step === "timing") reviewDate(row.cycle);
    else onSave(row);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        next();
      }}
      className="mt-4 rounded-2xl bg-[#F4F9F3] p-4 sm:p-5"
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={back}
            className="inline-flex items-center gap-1 text-xs font-bold"
          >
            <ArrowLeft size={15} />{" " + tx("Back")}
          </button>
          <span className="text-xs font-semibold">
            {pet.name} · {tx(heading)}
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="text-xs underline"
          >
            {tx("Cancel")}
          </button>
        </div>
        <div aria-live="polite" className="space-y-4">
          {step === "product" && isPrevention && (
            <>
              <h3 className="text-base font-bold">
                {tx("Which product did you use for") + " "}{pet.name}?
              </h3>
              <p className="text-xs leading-5">
                {tx("Choose the exact Canadian product on your package. If you’re unsure, you can still set a reminder to ask your vet.")}
              </p>
              <div className="grid gap-2">
                {guide.products.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    aria-pressed={product?.code === p.code}
                    className={
                      choice +
                      " aria-pressed:border-[#3F7652] aria-pressed:bg-[#E1F1DF]"
                    }
                    onClick={() => {
                      setOther(false);
                      if (p.code !== row.product)
                        resetDate({ product: p.code, name: p.name, spec: "" });
                    }}
                  >
                    {p.code === row.product && "✓ "}
                    {p.name}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={other}
                  className={
                    choice +
                    " aria-pressed:border-[#3F7652] aria-pressed:bg-[#E1F1DF]"
                  }
                  onClick={() => {
                    if (!other) resetDate({ product: "", name: "", spec: "" });
                    setOther(true);
                  }}
                >
                  {tx("Other / unsure")}
                </button>
              </div>
              {product && (
                <label className="block font-semibold">
                  {tx("Which package do you have?")}
                  <select
                    value={row.spec || ""}
                    className={field}
                    onChange={(e) => resetDate({ spec: e.target.value })}
                  >
                    <option value="">{tx("Choose the label on the box")}</option>
                    {product.packages.map((p) => (
                      <option key={p.label} value={p.label}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {other && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    {tx("Brand and product")}
                    <input
                      maxLength={80}
                      className={field}
                      value={row.name}
                      placeholder={tx("Optional")}
                      onChange={(e) => resetDate({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    {tx("Package strength or weight band")}
                    <input
                      maxLength={100}
                      className={field}
                      value={row.spec || ""}
                      placeholder={tx("As printed on the box")}
                      onChange={(e) => resetDate({ spec: e.target.value })}
                    />
                  </label>
                </div>
              )}
              {product && pkg && (
                <p className="text-xs leading-5">
                  {pet.weight_value &&
                    (tx("Profile weight ·") + " ") +
                      pet.weight_value +
                      " " +
                      (pet.weight_unit || "kg") +
                      ". "}
                  {!guide.has_weight
                    ? tx("We can’t check the package without a weight.")
                    : !pkg.matches
                      ? tx("The package and saved weight don’t match. Check with your vet.")
                      : tx("The saved weight falls within this package range. Confirm your pet’s current weight with your clinic.")}{" "}
                  <Link className="underline" to="/account/pets">
                    {tx("My Pets")}
                  </Link>
                </p>
              )}
            </>
          )}
          {step === "product" && row.kind === "vaccine" && (
            <label className="block font-semibold">
              {tx("Which vaccination would you like to track?")}
              <input
                maxLength={80}
                className={field}
                value={row.name}
                placeholder={tx("Name (optional)")}
                onChange={(e) => resetDate({ name: e.target.value })}
              />
            </label>
          )}
          {step === "last" && (
            <>
              <label className="block text-base font-bold">
                {tx("When was") + " "}{pet.name}’s {advance ? tx("new") : tx("last")} {dateType}?
                <input
                  className={field}
                  type="date"
                  min="1900-01-01"
                  max={today}
                  value={row.last || ""}
                  onChange={(e) => resetDate({ last: e.target.value || null })}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={choice}
                  onClick={() => resetDate({ last: today })}
                >
                  {tx("Today")}
                </button>
                {!advance && (
                  <button
                    type="button"
                    className={choice}
                    onClick={() => {
                      resetDate({ last: null });
                      move("timing");
                    }}
                  >
                    {tx("I don’t know the date")}
                  </button>
                )}
              </div>
              {advance && initial.last && (
                <p className="text-xs">
                  {tx("Previous record ·") + " "}{pretty(initial.last)}{tx(". This stays in your care history.")}
                </p>
              )}
              {wellness && (
                <p className="text-xs leading-5">
                  {tx("Use a routine wellness exam here. A sick visit or a grooming check won’t reset this reminder.")}
                </p>
              )}
            </>
          )}
          {step === "timing" && (
            <>
              <h3 className="text-base font-bold">{tx("When should I remind you?")}</h3>
              {wellness && (
                <p className="text-xs leading-5">
                  {guide.wellness_options
                    ? tx("Healthy adults often have an annual checkup. Senior pets often visit every six months. Ask your vet which stage fits your pet.")
                    : tx("Young pets and pets with special needs may need a different schedule. Use your clinic’s date.")}
                </p>
              )}
              {isPrevention && product && (
                <div className="text-xs leading-5">
                  {product.note}
                  {!canUseLabel && (
                    <p className="mt-2 font-semibold">
                      {tx("Check the package, birthday, last treatment date and current weight with your vet before using an interval. You can enter a clinic date below.")}
                    </p>
                  )}{" "}
                  <a
                    href={product.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline"
                  >
                    {tx("Canadian label") + " "}<ExternalLink className="inline" size={12} />
                  </a>
                </div>
              )}
              {cycles.length > 0 && row.last && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold">
                    {tx("Choose only the timing that matches your clinic’s plan.")}
                  </p>
                  {cycles.map((c) => (
                    <button
                      className={
                        choice + " flex w-full flex-wrap justify-between gap-2"
                      }
                      key={c}
                      type="button"
                      onClick={() => reviewDate(c)}
                    >
                      <span>{intervals[c]}</span>
                      <span>{pretty(nextCalendarDate(row.last!, c))} →</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  className={choice + " aria-pressed:bg-[#E1F1DF]"}
                  aria-pressed={!row.review_only}
                  onClick={() =>
                    change({ review_only: false, cycle: undefined })
                  }
                >
                  {tx("Use my own date")}
                </button>
                <button
                  type="button"
                  className={choice + " aria-pressed:bg-[#E1F1DF]"}
                  aria-pressed={!!row.review_only}
                  onClick={() =>
                    change({ review_only: true, cycle: undefined, due: "" })
                  }
                >
                  {tx("Remind me to ask my vet")}
                </button>
              </div>
              <label className="block font-semibold">
                {row.review_only
                  ? tx("When would you like to contact your vet?")
                  : tx("Next date from your clinic")}
                <input
                  type="date"
                  className={field}
                  min={row.last || "1900-01-01"}
                  value={row.due}
                  onChange={(e) =>
                    change({ due: e.target.value, cycle: undefined })
                  }
                />
              </label>
            </>
          )}
          {step === "confirm" && (
            <>
              <h3 className="flex items-center gap-2 text-base font-bold">
                <CalendarCheck size={20} />{" " + tx("Check your reminder")}
              </h3>
              <div className="space-y-2 rounded-xl bg-white p-4">
                <p className="font-semibold">
                  {row.review_only ? tx("Ask your vet") : tx(heading)} ·{" "}
                  {pretty(row.due)}
                </p>
                {row.name && <p>{row.name}</p>}
                {row.spec && <p>{row.spec}</p>}
                {row.last && (
                  <p>
                    {tx("Last") + " "}{dateType} · {pretty(row.last)}
                  </p>
                )}
                {row.cycle && <p>{intervals[row.cycle]}</p>}
                <p className="text-xs leading-5">
                  {row.review_only
                    ? tx("I’ll remind you on the day you selected.")
                    : (tx("I’ll remind you up to") + " ") +
                      (wellness ? "14" : "7") +
                      (" " + tx("days ahead."))}
                </p>
              </div>
              {!advance && initial.last && row.last !== initial.last && (
                <p className="rounded-xl bg-white p-3 text-sm" role="status">
                  {tx("This correction will replace the date") + " "}{pretty(initial.last)}{tx(". To keep both dates, cancel and choose “")}{tx(recordCareLabel[row.kind])}”.
                </p>
              )}
              {row.due < today && (
                <p className="font-semibold">
                  {tx("This date has passed. Check with your clinic before making changes.")}
                </p>
              )}
              {isPrevention && (
                <p className="text-xs leading-5">
                  {tx("This saves a calendar reminder only. Follow your veterinarian’s instructions for timing and dosage.")}
                </p>
              )}
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-800">
            {tx(error)}
          </p>
        )}
        <button className={primary} type="submit">
          {busy
            ? tx("Saving…")
            : step === "confirm"
              ? tx("Confirm & save reminder")
              : step === "timing"
                ? tx("Review date")
                : tx("Continue")}
        </button>
      </fieldset>
    </form>
  );
}
