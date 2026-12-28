import { useState } from "react";
import { Link } from "react-router-dom";
import { Heart, MapPin } from "lucide-react";
import {
  names,
  action,
  plain,
  title,
  card,
  grid,
  submit,
  when,
  localInput,
  type Dashboard,
  type Act,
  type Mode,
  type Place,
} from "./requests";

type Props = {
  data: Dashboard;
  run: Act;
  places: Place[];
  visit: boolean;
  claimId: number;
  initialPet?: number;
};
export function NewRequest({
  data,
  run,
  places,
  visit,
  claimId,
  initialPet,
}: Props) {
  const claim = visit ? data.claims.find((c) => c.id === claimId) : undefined;
  const [couponId, setCouponId] = useState(claim?.id ?? 0);
  const [visitTime, setVisitTime] = useState("");
  const [search, query] = useState("");
  const [only, favorites] = useState(false);
  const [target, pick] = useState(claim?.target ?? 0);
  const place = places.find((x) => x.id === target);
  const [petId, choose] = useState(
    claim?.pet ?? initialPet ?? data.pets[0]?.id
  );
  const pet = data.pets.find((x) => x.id === petId);
  const [checkReceipt, setCheckReceipt] = useState(false);
  const [ref] = useState(() => crypto.randomUUID());
  const list = places.filter(
    (p) =>
      (!only || p.favorite) &&
      [p.name, p.city]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );
  if (
    visit &&
    claimId &&
    (!claim ||
      !places.some((p) => p.id === claim.target) ||
      (claim.pet != null && !data.pets.some((p) => p.id === claim.pet)))
  )
    return (
      <div className={card}>
        This coupon isn’t available for this location or pet. You can
        still check your coupon in{" "}
        <Link className="underline" to="/account/offers?view=coupons">
          My Coupons
        </Link>
        .
      </div>
    );
  if (visit && !place)
    return (
      <section className={card}>
        <h2 className={title}>Find a salon or studio</h2>
        <p>Choose a location to request a visit. Pay in person.</p>
        <div className="flex gap-3 flex-wrap">
          <input
            className="flex-1"
            aria-label="Search locations"
            placeholder="Search by name or city"
            value={search}
            onChange={(e) => query(e.target.value)}
          />
          <button
            type="button"
            className={plain + " gap-2"}
            aria-pressed={only}
            onClick={() => favorites(!only)}
          >
            <Heart size={16} fill={only ? "currentColor" : "none"} />
            Favorites
          </button>
        </div>
        {list.length === 0 && (
          <p>
            {only
              ? "Save a location with the heart icon."
              : "No matching locations. Try another name or city."}
          </p>
        )}
        {list.map((p) => (
          <article
            key={p.id}
            className="flex gap-3 flex-wrap items-center border-t border-stone-100 pt-4"
          >
            <div className="min-w-36 flex-1">
              <h3 className="font-bold">{p.name}</h3>
              <p className="text-sm">
                {p.city} · {p.modes.map((m) => names[m]).join(" / ")}
              </p>
              <p className="text-xs mt-1">
                {p.rating
                  ? "★ " +
                    p.rating.toFixed(1) +
                    " · " +
                    p.reviews +
                    " verified grooming reviews"
                  : "New listing"}
              </p>
            </div>
            <button
              className={plain}
              aria-label={"Favorite " + p.name}
              aria-pressed={p.favorite}
              onClick={() =>
                void run(async () => {
                  await submit(
                    "locations/" + p.id + "/favorite?save=" + !p.favorite,
                    {}
                  );
                  return p.favorite
                    ? "Removed from favorites."
                    : "Location saved.";
                })
              }
            >
              <Heart size={18} fill={p.favorite ? "currentColor" : "none"} />
            </button>
            <button className={action} onClick={() => pick(p.id)}>
              Book a visit
            </button>
          </article>
        ))}
      </section>
    );
  if (!pet && data.pets.length)
    return (
      <section className={card}>
        <h2 className={title}>Choose a pet for this request</h2>
        <p>The selected pet is no longer available. Choose another pet and review their details.</p>
        {data.pets.map((option) => (
          <button
            key={option.id}
            type="button"
            className={plain}
            onClick={() => {
              choose(option.id);
              if (!claim) setCouponId(0);
            }}
          >
            Choose {option.name} · {option.pet_type}
          </button>
        ))}
      </section>
    );
  if (!pet)
    return (
      <section className={card}>
        <h2 className={title}>Who is this visit for?</h2>
        <p>Create a cat or dog profile before requesting grooming.</p>
        <Link className={action} to="/account/pets/new">
          Add a pet
        </Link>
      </section>
    );
  const coupons = data.claims.filter(
    (c) => c.target === target && (!c.pet || c.pet === pet.id)
  );
  const selected = coupons.find((c) => c.id === couponId);
  // The server requires expiry strictly after the visit. Compare the final
  // valid minute in Vancouver, independent of the phone's time zone.
  const expires = selected ? Date.parse(selected.expires) : NaN;
  const expiredForVisit = Boolean(
    visit && couponId && (!Number.isFinite(expires) ||
      (visitTime && visitTime > localInput(new Date(expires - 1).toISOString())))
  );
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (expiredForVisit) return;
        const form = new FormData(e.currentTarget);
        const mode = String(form.get("mode")) as Mode;
        void run(async () => {
          const payload = {
            ref,
            mode,
            pet: pet.id,
            service: Number(form.get("service")),
            breed: form.get("breed"),
            weight: form.get("weight"),
            unit: form.get("unit"),
            height_cm: form.get("height") || null,
            time: form.get("time"),
            notes: form.get("notes"),
            consent: form.has("consent"),
            ...(visit
              ? { target, claim: Number(form.get("claim")) || null }
              : {
                  area: Number(form.get("area")),
                  street: form.get("street"),
                  postal: form.get("postal"),
                }),
          };
          let result: { id: number; replayed?: boolean };
          try {
            result = await submit<typeof result>("new", payload);
          } catch (error) {
            const status = (error as { status?: number } | null)?.status;
            if (!status || status === 409 || status >= 500) setCheckReceipt(true);
            throw error;
          }
          if (result.replayed) {
            return `Request #${result.id} was already received. No duplicate was sent.`;
          }
          return (
            "Request #" +
            result.id +
            " sent. " +
            (visit
              ? "Watch for a reply from your chosen location."
              : "You can compare quotes here before paying.")
          );
        }, "mine");
      }}
    >
      <section className={card}>
        <h2 className={title}>
          {place ? place.name : "At your door grooming"}
        </h2>
        {place ? (
          <div>
            <p className="flex gap-2 items-center">
              <MapPin size={16} />
              {place.city} · Pay at your visit
            </p>
            {!claim && (
              <button
                type="button"
                className="underline mt-2"
                onClick={() => { pick(0); setCouponId(0); setVisitTime(""); }}
              >
                Change location
              </button>
            )}
          </div>
        ) : (
          <p>
            Compare up to three quotes at a time. Choose a price and a time
            before paying.
          </p>
        )}
        <div className={grid}>
          <label>
            Service location
            <select name="mode" required>
              {(place?.modes ?? (["home", "van"] as Mode[])).map((m) => (
                <option key={m} value={m}>
                  {names[m]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Pet
            <select
              value={pet.id}
              disabled={!!claim?.pet}
              onChange={(e) => {
                choose(Number(e.target.value));
                if (selected?.pet) setCouponId(0);
              }}
            >
              {data.pets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.pet_type}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={grid} key={pet.id}>
          <label>
            Breed
            <input
              name="breed"
              maxLength={120}
              required
              defaultValue={pet.breed}
            />
          </label>
          <div className="flex gap-2">
            <label className="flex-1">
              Weight
              <input
                required
                type="number"
                name="weight"
                min=".01"
                step=".01"
                max="999"
                defaultValue={pet.weight_value ?? ""}
              />
            </label>
            <label>
              Unit
              <select name="unit" defaultValue={pet.weight_unit}>
                <option value="kg">kg</option>
                <option value="lbs">lb</option>
              </select>
            </label>
          </div>
          <label>
            Shoulder height · cm (optional)
            <input type="number" min=".01" max="300" step=".01" name="height" />
          </label>
          <label>
            Service
            <select name="service" required defaultValue="">
              <option value="" disabled>
                Choose a service
              </option>
              {data.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Preferred date &amp; time · Pacific
          <input
            name="time"
            type="datetime-local"
            value={visitTime}
            onChange={(e) => setVisitTime(e.target.value)}
            aria-describedby={expiredForVisit ? "coupon-time-warning" : undefined}
            required
          />
        </label>
        <label>
          Special requests
          <textarea
            rows={3}
            key={pet.id}
            name="notes"
            maxLength={1500}
            placeholder="Coat condition, style, add-ons or handling needs. Keep contact details private."
          />
        </label>
      </section>
      {place ? (
        <section className={card}>
          <h2 className={title}>At the location</h2>
          <p>
            Only {place.name} receives this request. It expires after 48 hours
            or at the requested time, whichever comes first.
          </p>
          {coupons.length > 0 && (
            <label>
              Link a coupon (optional)
              <select
                name="claim"
                value={couponId || ""}
                onChange={(e) => setCouponId(Number(e.target.value))}
              >
                <option value="">No coupon</option>
                {coupons.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.title} · expires {when(c.expires)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {expiredForVisit && (
            <p role="alert" id="coupon-time-warning" className="font-semibold text-red-800">
              This coupon expires before or at your visit. Pick an earlier time
              or choose “No coupon” to book without it.
            </p>
          )}
          <p>
            Booking won’t use your coupon. Show the code at checkout before it
            expires.
          </p>
        </section>
      ) : (
        <section className={card}>
          <h2 className={title}>Where should we meet?</h2>
          <label>
            Street &amp; unit
            <input
              name="street"
              defaultValue={data.home?.address}
              required
              maxLength={255}
              autoComplete="street-address"
            />
          </label>
          <div className={grid}>
            <label>
              City
              <select
                name="area"
                defaultValue={data.home?.service_area_id ?? ""}
                required
              >
                <option value="">Select city</option>
                {data.areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.city}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Postal code
              <input
                name="postal"
                defaultValue={data.home?.postal_code}
                autoComplete="postal-code"
                required
                maxLength={32}
              />
            </label>
          </div>
          <p>
            Groomers see your city when quoting. Your street address is reserved
            for the confirmed appointment.
          </p>
        </section>
      )}
      <label className="flex gap-3 items-start">
        <input key={pet.id} type="checkbox" name="consent" required />
        Share the pet details and notes above with{" "}
        {place ? place.name : "eligible groomers"} for this request.
      </label>
      {checkReceipt && (
        <p role="alert" className="rounded-xl bg-white p-4 text-sm">
          Your earlier request may already have gone through. Check{" "}
          <Link className="font-bold underline" to="/grooming/requests?tab=mine">
            My requests
          </Link>{" "}
          before making changes. You can retry the same details safely.
        </p>
      )}
      <button type="submit" className={action} disabled={expiredForVisit}>
        {place ? "Request appointment" : "Request quotes"} · No payment now
      </button>
    </form>
  );
}
