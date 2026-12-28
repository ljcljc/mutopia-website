import { useSiteText } from "@/i18n/language";
import { useState, useRef, useEffect } from "react";
import { Camera, Plus, Trash2 } from "lucide-react";
import { prepareReceiptPhoto, receiptPhotoTypes } from "@/lib/receiptPhoto";
import { draftPrices, rateConflict } from "./rates";
import {
  names,
  action,
  plain,
  title,
  card,
  grid,
  submit,
  type Dashboard,
  type Act,
  type Provider,
  type Mode,
  type Rate,
} from "./requests";

export function PriceBook({ data, run }: { data: Dashboard; run: Act }) {
  const tx = useSiteText();
  const [p, set] = useState<Provider>(
    data.provider ?? {
      name: data.name,
      location: null,
      address: "",
      modes: data.travel ? data.defaults : ["salon"],
      prices: [],
      extras: [],
      revision: 0,
    }
  );
  const [reading, busy] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [preview, show] = useState("");
  const [notice, tell] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const change = (patch: Partial<Provider>) => set((v) => ({ ...v, ...patch }));
  const rate = (i: number, patch: Partial<Rate>) =>
    change({
      prices: p.prices.map((r, j) => (i === j ? { ...r, ...patch } : r)),
    });
  const onsite = p.modes.some((m) => m === "salon" || m === "studio");
  const travel = p.modes.some((m) => m === "home" || m === "van");
  const conflict = rateConflict(p.prices);
  async function scan(file: File) {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    busy(true);
    tell("");
    show("");
    setSkipped([]);
    const timer = setTimeout(() => c.abort(), 30000);
    try {
      const { readPriceText } = await import("@/lib/readOnDevice");
      const text = await readPriceText(
        await prepareReceiptPhoto(file),
        c.signal
      );
      c.signal.throwIfAborted();
      show(text);
      const result = draftPrices(text, data.services);
      setSkipped(result.skipped);
      set((old) => ({
        ...old,
        prices: [...old.prices, ...result.prices],
        extras: [...old.extras, ...result.extras],
      }));
      const rates = result.prices.length;
      const extras = result.extras.length;
      tell(
        rates || extras
          ? tx("Added {0} draft {1} and {2} {3}. Check each price before saving.", rates, tx(rates === 1 ? "rate" : "rates"), extras, tx(extras === 1 ? "extra" : "extras"))
          : "No prices added. Try a clearer photo or enter your rates manually."
      );
    } catch {
      tell(
        "We couldn’t read the photo. Use a clear English price list or add rows manually."
      );
    } finally {
      clearTimeout(timer);
      busy(false);
    }
  }
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (reading || conflict || !p.modes.length) return;
        void run(async () => {
          await submit("provider", { ...p, confirmed: true });
          return "Settings confirmed. You can now review incoming requests.";
        }, "inbox");
      }}
    >
      <section className={card}>
        <h2 className={title}>{tx("Where do you work?")}</h2>
        <p>
          {tx("Choose all that apply. One profile can accept both kinds of requests.")}
        </p>
        <div className={grid}>
          {(Object.keys(names) as Mode[]).map((m) => {
            const enabled = data.travel || m === "salon" || m === "studio";
            return (
              <label
                key={m}
                className={
                  plain +
                  " justify-start gap-2 " +
                  (!enabled ? "opacity-50" : "")
                }
              >
                <input
                  type="checkbox"
                  disabled={!enabled}
                  checked={p.modes.includes(m)}
                  onChange={(e) =>
                    change({
                      modes: e.target.checked
                        ? [...p.modes, m]
                        : p.modes.filter((x) => x !== m),
                    })
                  }
                />
                {m === "home" ? tx("In the pet owner’s home") : tx(names[m])}
              </label>
            );
          })}
        </div>
        {!data.travel && (
          <p>{tx("At-your-door work requires approval as an independent groomer.")}</p>
        )}
        {onsite && (
          <div className={grid}>
            <label>
              {tx("Public listing name")}
              <input
                required
                maxLength={160}
                value={p.name}
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            <label>
              {tx("City")}
              <select
                required
                value={p.location ?? ""}
                onChange={(e) => change({ location: Number(e.target.value) })}
              >
                <option value="">{tx("Select city")}</option>
                {data.areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.city}
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2">
              {tx("Visit address · shown after confirmation")}
              <input
                required
                maxLength={255}
                value={p.address}
                onChange={(e) => change({ address: e.target.value })}
              />
            </label>
          </div>
        )}
      </section>
      {travel && (
        <section className={card}>
          <h2 className={title}>{tx("Your at-your-door prices")}</h2>
          <p>
            {tx("Enter your CAD service fees before tax. Weight and shoulder height include the lower limit and exclude the upper limit. Leave the last upper limit blank.")}
          </p>
          <label className={plain + " gap-2 cursor-pointer"}>
            <Camera size={18} />
            {reading ? tx("Reading on this device…") : tx("Scan a price list")}
            <input
              className="sr-only"
              type="file"
              disabled={reading}
              accept={receiptPhotoTypes}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void scan(f);
                e.target.value = "";
              }}
            />
          </label>
          <p className="text-xs">
            {tx("Use the service names below, e.g. Dog Bath 0–10 kg $45. For a breed price, put “Breed: Toy Poodle” under the service heading, above its rates. Photos stay on this device.")}
          </p>
          {notice && <p role="status">{tx(notice)}</p>}
          {skipped.length > 0 && (
            <details open className="rounded-xl bg-[#FAF7F2] p-3 text-sm">
              <summary className="cursor-pointer font-semibold">
                {tx("Check unrecognized lines (")}{skipped.length})
              </summary>
              <p>
                {tx("These lines were left out. Add any missing rates or extras below.")}
              </p>
              <ul className="mt-2 list-inside list-disc break-words">
                {skipped.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </details>
          )}
          {preview && (
            <details>
              <summary>{tx("Check recognized text")}</summary>
              <pre className="whitespace-pre-wrap break-words">{preview}</pre>
            </details>
          )}
          {p.prices.map((r, i) => (
            <fieldset key={i} className="rounded-xl bg-[#FAF7F2] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <strong>{tx("Rate") + " "}{i + 1}</strong>
                <button
                  type="button"
                  aria-label={(tx("Remove rate") + " ") + (i + 1)}
                  onClick={() =>
                    change({ prices: p.prices.filter((_, j) => j !== i) })
                  }
                >
                  <Trash2 size={18} />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label>
                  {tx("Service")}
                  <select
                    required
                    value={r.service || ""}
                    onChange={(e) =>
                      rate(i, { service: Number(e.target.value) })
                    }
                  >
                    <option value="">{tx("Select")}</option>
                    {data.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {tx("Pet")}
                  <select
                    value={r.pet}
                    onChange={(e) => rate(i, { pet: e.target.value })}
                  >
                    <option value="dog">{tx("Dog")}</option>
                    <option value="cat">{tx("Cat")}</option>
                  </select>
                </label>
                <label>
                  {tx("Breed (optional)")}
                  <input
                    value={r.breed}
                    placeholder={tx("Any breed")}
                    onChange={(e) => rate(i, { breed: e.target.value })}
                  />
                </label>
                <label>
                  {tx("Charge by")}
                  <select
                    value={r.unit}
                    onChange={(e) =>
                      rate(i, {
                        unit: e.target.value,
                        ...(e.target.value === "flat"
                          ? { low: "0", high: null }
                          : {}),
                      })
                    }
                  >
                    {Object.entries({
                      kg: "Weight · kg",
                      lbs: "Weight · lb",
                      cm: "Height · cm",
                      in: "Height · in",
                      flat: "Flat fee",
                    }).map(([v, l]) => (
                      <option key={v} value={v}>
                        {tx(l)}
                      </option>
                    ))}
                  </select>
                </label>
                {r.unit !== "flat" && (
                  <>
                    <label>
                      {tx("From")}
                      <input
                        type="number"
                        min="0"
                        step=".01"
                        required
                        value={r.low}
                        onChange={(e) => rate(i, { low: e.target.value })}
                      />
                    </label>
                    <label>
                      {tx("Below")}
                      <input
                        type="number"
                        min=".01"
                        step=".01"
                        placeholder={tx("No limit")}
                        value={r.high ?? ""}
                        onChange={(e) =>
                          rate(i, { high: e.target.value || null })
                        }
                      />
                    </label>
                  </>
                )}
                <label>
                  {tx("Price · CAD")}
                  <input
                    required
                    min=".01"
                    step=".01"
                    type="number"
                    value={r.price}
                    onChange={(e) => rate(i, { price: e.target.value })}
                  />
                </label>
              </div>
            </fieldset>
          ))}
          <button
            type="button"
            className={plain + " gap-2"}
            onClick={() =>
              change({
                prices: [
                  ...p.prices,
                  {
                    pet: "dog",
                    service: data.services[0]?.id ?? 0,
                    breed: "",
                    unit: "kg",
                    low: "0",
                    high: null,
                    price: "",
                  },
                ],
              })
            }
          >
            <Plus size={16} />
            {tx("Add a rate")}
          </button>
          <h3 className={title}>{tx("Custom add-ons")}</h3>
          {p.extras.map((x, i) => (
            <div key={i} className="flex items-end gap-3">
              <label>
                {tx("Extra")}
                <input
                  required
                  value={x.label}
                  onChange={(e) =>
                    change({
                      extras: p.extras.map((v, j) =>
                        j === i ? { ...v, label: e.target.value } : v
                      ),
                    })
                  }
                />
              </label>
              <label>
                CAD
                <input
                  type="number"
                  required
                  min=".01"
                  step=".01"
                  value={x.price}
                  onChange={(e) =>
                    change({
                      extras: p.extras.map((v, j) =>
                        j === i ? { ...v, price: e.target.value } : v
                      ),
                    })
                  }
                />
              </label>
              <button
                className={plain}
                type="button"
                aria-label={tx("Remove extra")}
                onClick={() =>
                  change({ extras: p.extras.filter((_, j) => i !== j) })
                }
              >
                <Trash2 size={18} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className={plain}
            onClick={() =>
              change({ extras: [...p.extras, { label: "", price: "" }] })
            }
          >
            {tx("+ Add an extra")}
          </button>
        </section>
      )}
      {conflict && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {conflict}
          {!travel && (" " + tx("Enable an at-your-door service to edit these rates."))}
        </p>
      )}
      <button
        className={action}
        disabled={reading || !!conflict || !p.modes.length}
      >
        {tx("Confirm services & save prices")}
      </button>
    </form>
  );
}
