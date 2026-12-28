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
  const t = q.totals;
  return (
    <div className="space-y-1 text-sm">
      <p>Service {price(q.parts.base)}</p>
      {q.parts.extras.map((x, i) => (
        <p key={i}>
          {x.label} · {price(x.price)}
        </p>
      ))}
      {Number(t.mobile_van_service_amount) > 0 && (
        <p>Travel · {price(t.mobile_van_service_amount)}</p>
      )}
      {Number(t.safety_insurance_amount) > 0 && (
        <p>Safety insurance · {price(t.safety_insurance_amount)}</p>
      )}
      {Number(t.discount_amount) > 0 && (
        <p>Membership −{price(t.discount_amount)}</p>
      )}
      <p>GST · {price(t.gst_amount)}</p>
      <p className="font-bold text-lg">Total {price(t.payable_amount)}</p>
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
  const p = data.provider;
  const [amount, set] = useState(job.suggestion ?? "");
  const [extras, pick] = useState<number[]>([]);
  if (job.location)
    return job.state === "open" ? (
      <div className="flex gap-3 flex-wrap">
        {["confirm", "decline"].map((x) => (
          <button
            key={x}
            className={x === "confirm" ? action : plain}
            onClick={() =>
              void run(async () => {
                await submit(job.id + "/decision", { action: x });
                return x === "confirm"
                  ? "Visit confirmed. Collect payment in person."
                  : "Request declined.";
              })
            }
          >
            {x === "confirm" ? "Confirm this time" : "Decline"}
          </button>
        ))}
      </div>
    ) : null;
  if (job.bid)
    return (
      <p>
        Your quote · {price(job.bid.amount)} · {when(job.bid.time)} ·{" "}
        {job.bid.status}
      </p>
    );
  if (!p?.prices.length)
    return (
      <button type="button" className={action} onClick={() => go("rates")}>
        Set up prices to quote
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
        });
      }}
    >
      <p>
        {job.suggestion
          ? "Suggested from your price list · " + price(job.suggestion)
          : "No exact rate matched. Enter your price for this request."}
      </p>
      <div className={grid}>
        <label>
          Base price · CAD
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
          Keep or change time · Pacific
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
        What’s included? (optional)
        <input name="note" maxLength={500} />
      </label>
      <p>
        Service subtotal · {price(subtotal)} before existing fees, discounts and
        tax.
      </p>
      <button className={action}>Confirm price &amp; send time</button>
    </form>
  );
}

function Compare({ job, run, pets }: { job: Job; run: Act; pets: Dashboard["pets"] }) {
  const [selected, pick] = useState<number | null>(null);
  const chosen = job.quotes.find((q) => q.id === selected);
  if (job.booking)
    return (
      <div className="space-y-3">
        {job.state === "quote_review" && <QuoteReviewNotice />}
        {job.quotes.map((q) => (
          <div key={q.id}>
            <strong>Groomer · {q.name}</strong>
            <Totals q={q} />
          </div>
        ))}
        <div className="flex gap-3 flex-wrap">
          {job.state === "awaiting_payment" && (
            <button
              className={action}
              onClick={() => void run(() => pay(job.booking!))}
            >
              Continue to secure payment
            </button>
          )}
          <Link className={plain} to={"/account/bookings/" + job.booking}>
            Order details
          </Link>
        </div>
      </div>
    );
  if (job.state !== "open")
    return job.state === "confirmed" && job.location ? (
      <div>
        {job.address && <p>{job.address}</p>}
        {job.pet_id && job.details.name ? <p>Pay in person</p> : null}
        {job.pet_id && job.details.name && pets.some((pet) => pet.id === job.pet_id) ? (
          <Link className={plain} to={"/grooming/store-qr?pet_id=" + job.pet_id}>
            Open handoff QR
          </Link>
        ) : job.pet_id && job.details.name ? (
          <p className="mt-2 text-sm text-stone-600">
            This pet’s profile is no longer available for this visit. You can still view the appointment here.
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
              <p>Choose one offer · {job.waiting} waiting</p>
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
                          " reviews"
                        : "No reviews yet"}
                    </p>
                    <p>{when(q.time)} PT</p>
                    <p>{q.note}</p>
                    <Totals q={q} />
                    <button
                      className={plain}
                      aria-pressed={selected === q.id}
                      onClick={() => pick(q.id)}
                    >
                      {selected === q.id ? "Selected" : "Review quote"}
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
                    });
                  }}
                >
                  <label className="flex gap-2 items-start">
                    <input type="checkbox" required />I accept Mutopia’s
                    Cancellation Policy and Terms of Service. Choosing this
                    quote closes the other offers. The booking is confirmed
                    after payment.
                  </label>
                  <button className={action}>
                    Choose {chosen.name} · {price(chosen.totals.payable_amount)}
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
                  })
                }
              >
                {job.waiting
                  ? "Pass on these & show next quotes"
                  : "Pass on these & wait for new quotes"}
              </button>
            </>
          ) : (
            <p>
              Waiting for quotes. You’ll get an inbox update when a quote
              arrives.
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
          })
        }
      >
        Withdraw request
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
  const jobs = inbox ? data.inbox : data.mine;
  if (!jobs.length)
    return (
      <div className={card}>
        <h2 className={title}>
          {inbox ? "No incoming requests yet" : "No requests yet"}
        </h2>
        <button className={plain} onClick={() => go(inbox ? "rates" : "home")}>
          {inbox ? "Review services & prices" : "Request grooming"}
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
              #{j.id} · {j.state === "quote_review" ? "Appointment under review" : j.state.replace(/_/g, " ")}
            </span>
          </div>
          <div>
            <p>
              {j.location && j.location + " · "}
              {names[j.mode]} · {j.city}
            </p>
            {["confirmed", "awaiting_payment", "quote_review"].includes(j.state) ? (
              <p className="mt-1 font-bold text-[var(--accent)]">
                {j.state === "confirmed" ? "Confirmed" : "Selected"} ·{" "}
                {when(j.quotes[0]?.time ?? j.time)} PT
              </p>
            ) : (
              <p>Requested · {when(j.time)} PT</p>
            )}
            {j.details.name ? (
              <p>
                {j.details.breed} · {j.details.weight} {j.details.unit}
                {j.details.height_cm &&
                  " · " + j.details.height_cm + " cm at shoulder"}
              </p>
            ) : (
              <p className="mt-2 text-sm text-stone-600">
                Pet details are no longer shared for this visit.
              </p>
            )}
            {j.details.notes && (
              <p className="mt-1 text-stone-600">{j.details.notes}</p>
            )}
            {j.claim && (
              <div className="mt-2 space-y-1 text-sm">
                <p>Coupon · {j.claim.title} · {j.claim.status}</p>
                {j.claim.status === "active" && j.state === "confirmed" && j.details.name && (inbox || j.pet_id) && (
                  <p>
                    {inbox
                      ? "Check the coupon at checkout before applying the discount."
                      : "Show your coupon at checkout if it’s still valid."}
                  </p>
                )}
                {!inbox && (
                  <Link className="inline-block py-1 font-semibold underline" to="/account/offers?view=coupons">
                    My Coupons
                  </Link>
                )}
              </div>
            )}
            {j.state === "open" && (
              <p className="text-sm mt-2">Reply by {when(j.closes)} PT</p>
            )}
            {j.location && j.state === "expired" && (
              <p>The location didn’t confirm in time. No payment was taken.</p>
            )}
          </div>
          {inbox ? (
            <Reply data={data} job={j} run={run} go={go} />
          ) : (
            <Compare job={j} run={run} pets={data.pets} />
          )}
        </section>
      ))}
    </>
  );
}
