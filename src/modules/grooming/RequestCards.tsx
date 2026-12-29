import { useSiteText } from "@/i18n/language";
import { useState } from "react";
import { QuoteReviewNotice } from "./QuoteReviewNotice";
import { Link } from "react-router-dom";
import {
  action,
  card,
  grid,
  localInput,
  names,
  pay,
  plain,
  price,
  submit,
  title,
  when,
  type Act,
  type Dashboard,
  type Job,
  type Quote,
} from "./requests";

function Totals({ q }: { q: Quote }) {
  const tx = useSiteText();
  const t = q.totals;
  return (
    <div className="space-y-1 text-sm">
      <p>{tx("Service") + " "}{price(q.parts.base)}</p>
      {q.parts.extras.map((x, i) => (
        <p key={i}>
          {x.label} · {price(x.price)}
        </p>
      ))}
      {Number(t.mobile_van_service_amount) > 0 && (
        <p>{tx("Travel ·") + " "}{price(t.mobile_van_service_amount)}</p>
      )}
      {Number(t.safety_insurance_amount) > 0 && (
        <p>{tx("Safety insurance ·") + " "}{price(t.safety_insurance_amount)}</p>
      )}
      {Number(t.discount_amount) > 0 && (
        <p>{tx("Membership −")}{price(t.discount_amount)}</p>
      )}
      <p>{tx("GST ·") + " "}{price(t.gst_amount)}</p>
      <p className="font-bold text-lg">{tx("Total") + " "}{price(t.payable_amount)}</p>
    </div>
  );
}

function Reply({
  job,
  data,
  run,
  go,
}: {
  job: Job;
  data: Dashboard;
  run: Act;
  go: (s: string) => void;
}) {
  const tx = useSiteText();
  const p = data.provider;
  const [amount, set] = useState(job.suggestion ?? "");
  const [extras, pick] = useState<number[]>([]);
  if (job.location)
    return job.state === "open" && (job.details.name || job.can_confirm === false) ? (
      <div className="flex gap-3 flex-wrap">
        {job.can_confirm === false && (
          <p className="w-full font-medium text-sm">
            {tx("This visit no longer matches your location or services. Please decline the request so the owner can rebook.")}
          </p>
        )}
        {(job.can_confirm === false ? ["decline"] : ["confirm", "decline"]).map((x) => (
          <button
            key={x}
            className={x === "confirm" ? action : plain}
            onClick={() =>
              void run(async () => {
                await submit(job.id + "/decision", { action: x });
                return x === "confirm"
                  ? "Visit confirmed. Collect payment in person."
                  : "Request declined.";
              }, undefined, "request-action")
            }
          >
            {x === "confirm" ? tx("Confirm this time") : tx("Decline")}
          </button>
        ))}
      </div>
    ) : null;
  if (job.bid)
    return (
      <p>
        {tx("Your quote ·") + " "}{price(job.bid.amount)} · {when(job.bid.time)} ·{" "}
        {tx(job.bid.status)}
      </p>
    );
  if (!p?.prices.length)
    return (
      <button type="button" className={action} onClick={() => go("rates")}>
        {tx("Set up prices to quote")}
      </button>
    );
  const subtotal = extras.reduce(
    (sum, i) => sum + Number(p.extras[i].price),
    Number(amount)
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        void run(async () => {
          await submit(job.id + "/quote", {
            revision: p.revision,
            time: fd.get("time"),
            base: amount,
            note: fd.get("note"),
            extras,
            confirmed: true,
          });
          return "Quote sent. The appointment is only confirmed after payment.";
        }, undefined, "request-action");
      }}
    >
      <p>
        {job.suggestion
          ? (tx("Suggested from your price list ·") + " ") + price(job.suggestion)
          : tx("No exact rate matched. Enter your price for this request.")}
      </p>
      <div className={grid}>
        <label>
          {tx("Base price · CAD")}
          <input
            type="number"
            required
            value={amount}
            step=".01"
            min=".01"
            max="9999"
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <label>
          {tx("Keep or change time · Pacific")}
          <input
            required
            type="datetime-local"
            name="time"
            defaultValue={localInput(job.time)}
          />
        </label>
      </div>
      {p.extras.map((x, i) => (
        <label className="flex items-center gap-2" key={i}>
          <input
            type="checkbox"
            checked={extras.includes(i)}
            onChange={(e) =>
              pick(
                e.target.checked
                  ? [...extras, i]
                  : extras.filter((y) => y !== i)
              )
            }
          />
          {x.label} · {price(x.price)}
        </label>
      ))}
      <label>
        {tx("What’s included? (optional)")}
        <input name="note" maxLength={500} />
      </label>
      <p>
        {tx("Service subtotal ·") + " "}{price(subtotal)}{" " + tx("before existing fees, discounts and tax.")}
      </p>
      <button className={action}>{tx("Confirm price & send time")}</button>
    </form>
  );
}

function Compare({ job, run, pets }: { job: Job; run: Act; pets: Dashboard["pets"] }) {
  const tx = useSiteText();
  const [selected, pick] = useState<number | null>(null);
  const chosen = job.quotes.find((q) => q.id === selected);
  if (job.booking)
    return (
      <div className="space-y-3">
        {job.state === "quote_review" && <QuoteReviewNotice />}
        {job.quotes.map((q) => (
          <div key={q.id}>
            <strong>{tx("Groomer ·") + " "}{q.name}</strong>
            <Totals q={q} />
          </div>
        ))}
        <div className="flex gap-3 flex-wrap">
          {job.state === "awaiting_payment" && (
            <button
              className={action}
              onClick={() => void run(() => pay(job.booking!))}
            >
              {tx("Continue to secure payment")}
            </button>
          )}
          <Link className={plain} to={"/account/bookings/" + job.booking}>
            {tx("Order details")}
          </Link>
        </div>
      </div>
    );
  if (job.state !== "open")
    return job.state === "confirmed" && job.location ? (
      <div>
        {job.address && <p>{job.address}</p>}
        {job.pet_id && job.details.name ? <p>{tx("Pay in person")}</p> : null}
        {job.pet_id && job.details.name && pets.some((pet) => pet.id === job.pet_id) ? (
          <Link className={plain} to={"/grooming/store-qr?pet_id=" + job.pet_id}>
            {tx("Open handoff QR")}
          </Link>
        ) : job.pet_id && job.details.name ? (
          <p className="mt-2 text-sm text-stone-600">
            {tx("This pet’s profile is no longer available for this visit. You can still view the appointment here.")}
          </p>
        ) : null}
      </div>
    ) : null;
  return (
    <>
      {!job.location && (
        <>
          {job.quotes.length ? (
            <>
              <p>{tx("Choose one offer ·") + " "}{job.waiting}{" " + tx("waiting")}</p>
              <div className="grid gap-3 md:grid-cols-3">
                {job.quotes.map((q) => (
                  <article
                    key={q.id}
                    className={
                      "rounded-xl border-2 p-4 space-y-2 " +
                      (selected === q.id
                        ? "border-[var(--accent)] bg-orange-50"
                        : "border-stone-100")
                    }
                  >
                    <strong>{q.name}</strong>
                    <p className="text-xs">
                      {q.stars
                        ? "★ " +
                          q.stars.toFixed(1) +
                          " · " +
                          q.reviews +
                          (" " + tx("reviews"))
                        : tx("No reviews yet")}
                    </p>
                    <p>{when(q.time)}{" " + tx("PT")}</p>
                    <p>{q.note}</p>
                    <Totals q={q} />
                    <button
                      className={plain}
                      aria-pressed={selected === q.id}
                      onClick={() => pick(q.id)}
                    >
                      {selected === q.id ? tx("Selected") : tx("Review quote")}
                    </button>
                  </article>
                ))}
              </div>
              {chosen && (
                <form
                  key={chosen.id}
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(async () => {
                      await submit(job.id + "/decision", {
                        action: "choose",
                        quote: chosen.id,
                        terms: true,
                      });
                      return "Quote selected. Continue to payment to confirm this appointment.";
                    }, undefined, "request-action");
                  }}
                >
                  <label className="flex gap-2 items-start">
                    <input type="checkbox" required />{tx("I accept Mutopia’s Cancellation Policy and Terms of Service. Choosing this quote closes the other offers. The booking is confirmed after payment.")}
                  </label>
                  <button className={action}>
                    {tx("Choose") + " "}{chosen.name} · {price(chosen.totals.payable_amount)}
                  </button>
                </form>
              )}
              <button
                className={plain}
                onClick={() =>
                  void run(async () => {
                    await submit(job.id + "/decision", {
                      action: "next",
                      displayed: job.quotes.map((q) => q.id),
                    });
                    pick(null);
                    return "Previous quotes skipped. New quotes will appear here.";
                  }, undefined, "request-action")
                }
              >
                {job.waiting
                  ? tx("Pass on these & show next quotes")
                  : tx("Pass on these & wait for new quotes")}
              </button>
            </>
          ) : (
            <p>
              {tx("Waiting for quotes. You’ll get an inbox update when a quote arrives.")}
            </p>
          )}
        </>
      )}
      <button
        type="button"
        className="block underline text-sm"
        onClick={() =>
          void run(async () => {
            await submit(job.id + "/decision", { action: "withdraw" });
            return "Request withdrawn.";
          }, undefined, "request-action")
        }
      >
        {tx("Withdraw request")}
      </button>
    </>
  );
}

export function RequestCards({
  inbox,
  data,
  run,
  go,
}: {
  inbox: boolean;
  data: Dashboard;
  run: Act;
  go: (s: string) => void;
}) {
  const tx = useSiteText();
  const jobs = inbox ? data.inbox : data.mine;
  if (!jobs.length)
    return (
      <div className={card}>
        <h2 className={title}>
          {inbox ? tx("No incoming requests yet") : tx("No requests yet")}
        </h2>
        <button className={plain} onClick={() => go(inbox ? "rates" : "home")}>
          {inbox ? tx("Review services & prices") : tx("Request grooming")}
        </button>
      </div>
    );
  return (
    <>
      {jobs.map((j) => (
        <section key={j.id} className={card}>
          <div className="flex justify-between items-center gap-3 flex-wrap">
            <h2 className={title}>
              {j.details.name && j.details.name + " · "}{j.service}
            </h2>
            <span className="rounded-full px-3 py-1 text-sm bg-stone-100 capitalize">
              #{j.id} · {j.state === "quote_review" ? tx("Appointment under review") : tx(j.state.replace(/_/g, " "))}
            </span>
          </div>
          <div>
            <p>
              {j.location && j.location + " · "}
              {tx(names[j.mode])} · {j.city}
            </p>
            {["confirmed", "awaiting_payment", "quote_review"].includes(j.state) ? (
              <p className="mt-1 font-bold text-[var(--accent)]">
                {j.state === "confirmed" ? tx("Confirmed") : tx("Selected")} ·{" "}
                {when(j.quotes[0]?.time ?? j.time)}{" " + tx("PT")}
              </p>
            ) : (
              <p>{tx("Requested ·") + " "}{when(j.time)}{" " + tx("PT")}</p>
            )}
            {j.details.name ? (
              <p>
                {j.details.breed} · {j.details.weight} {j.details.unit}
                {j.details.height_cm &&
                  " · " + j.details.height_cm + (" " + tx("cm at shoulder"))}
              </p>
            ) : (
              <p className="mt-2 text-sm text-stone-600">
                {tx("Pet details are no longer shared for this visit.")}
              </p>
            )}
            {(!j.location || j.details.name) && j.details.notes && (
              <p className="mt-1 text-stone-600">{j.details.notes}</p>
            )}
            {j.claim && (
              <div className="mt-2 space-y-1 text-sm">
                <p>{tx("Coupon ·") + " "}{j.claim.title} · {tx(j.claim.status)}</p>
                {j.claim.status === "active" && j.state === "confirmed" && j.details.name && (inbox || j.pet_id) && (
                  <p>
                    {inbox
                      ? tx("Check the coupon at checkout before applying the discount.")
                      : tx("Show your coupon at checkout if it’s still valid.")}
                  </p>
                )}
                {!inbox && (
                  <Link className="inline-block py-1 font-semibold underline" to="/account/offers?view=coupons">
                    {tx("My Coupons")}
                  </Link>
                )}
              </div>
            )}
            {j.state === "open" && (!j.location || j.details.name) && (
              <p className="text-sm mt-2">{tx("Reply by") + " "}{when(j.closes)}{" " + tx("PT")}</p>
            )}
            {j.location && j.state === "expired" && (
              <p>{tx("The location didn’t confirm in time. No payment was taken.")}</p>
            )}
          </div>
          {inbox ? (
            // Add-on indices are only meaningful for one price-list revision.
            <Reply key={data.provider?.revision} data={data} job={j} run={run} go={go} />
          ) : j.location && !j.details.name ? null : (
            <Compare job={j} run={run} pets={data.pets} />
          )}
        </section>
      ))}
    </>
  );
}
