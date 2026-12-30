import { useSiteText } from "@/i18n/language";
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
  const tx = useSiteText();
  const claim = visit ? data.claims.find((c) => c.id === claimId) : undefined;
  const [couponId, setCouponId] = useState(claim?.id ?? 0);
  const [visitTime, setVisitTime] = useState("");
  const [search, query] = useState("");
  const [only, favorites] = useState(false);
  const [target, pick] = useState(claim?.target ?? 0);
  const place = places.find((x) => x.id === target);
  const [rejected, setRejected] = useState<Place>();
  const stale = !!place && rejected?.id === place.id && rejected.revision === place.revision;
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
        {tx("This coupon isn’t available for this location or pet. You can still check your coupon in")}{" "}
        <Link className="underline" to="/account/offers?view=coupons">
          {tx("My Coupons")}
        </Link>
        .
      </div>
    );
  if (visit && !places.length) {
    const qr = "/grooming/store-qr" + (pet ? "?pet_id=" + pet.id : "");
    return (
      <section className={card}>
        <h2 className={title}>{tx("No salons or studios are available to book here yet")}</h2>
        <p>{tx("Contact your salon directly to book. After grooming, show the salon your pet’s QR code to save the visit to their record.")}</p>
        <Link className={action} to={qr}>{tx("Open pet QR code")}</Link>
        <div className="border-t border-stone-200 pt-3 text-sm">
          <Link className="font-semibold text-[var(--accent)] underline underline-offset-4"
            to={data.hosting ? "/grooming/requests?tab=rates" : "/partner/join"}>
            {data.hosting ? tx("Manage your services and location") : tx("Run a salon or studio? Join Mutopia")}
          </Link>
        </div>
      </section>
    );
  }
  if (visit && !place)
    return (
      <section className={card}>
        <h2 className={title}>{tx("Find a salon or studio")}</h2>
        <p>{tx("Choose a location to request a visit. Pay in person.")}</p>
        <div className="flex gap-3 flex-wrap">
          <input
            className="min-w-0 w-full sm:w-auto sm:flex-1"
            aria-label={tx("Search locations")}
            placeholder={tx("Search by name or city")}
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
            {tx("Favorites")}
          </button>
        </div>
        {list.length === 0 && (
          <p>
            {only && !places.some((p) => p.favorite)
              ? tx("Save a location with the heart icon.")
              : tx("No matching locations. Try another name or city.")}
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
                {p.city} · {p.modes.map((m) => tx(names[m])).join(" / ")}
              </p>
              <p className="text-xs mt-1">
                {p.rating
                  ? "★ " +
                    p.rating.toFixed(1) +
                    " · " +
                    p.reviews +
                    (" " + tx("verified grooming reviews"))
                  : tx("New listing")}
              </p>
            </div>
            <button
              className={plain}
              aria-label={(tx("Favorite") + " ") + p.name}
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
              {tx("Book a visit")}
            </button>
          </article>
        ))}
      </section>
    );
  if (!pet && data.pets.length)
    return (
      <section className={card}>
        <h2 className={title}>{tx("Choose a pet for this request")}</h2>
        <p>{tx("The selected pet is no longer available. Choose another pet and review their details.")}</p>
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
            {tx("Choose") + " "}{option.name} · {option.pet_type}
          </button>
        ))}
      </section>
    );
  if (!pet)
    return (
      <section className={card}>
        <h2 className={title}>{tx("Who is this visit for?")}</h2>
        <p>{tx("Create a cat or dog profile before requesting grooming.")}</p>
        <Link className={action} to="/account/pets/new">
          {tx("Add a pet")}
        </Link>
      </section>
    );
  const coupons = data.claims.filter(
    (c) => c.target === target && (!c.pet || c.pet === pet.id)
  );
  const selected = coupons.find((c) => c.id === couponId);
  // The server requires expiry strictly after the visit. Compare the final
  // valid minute in Vancouver, independent of the phone's time zone.
  // A refresh can remove the last coupon while the owner is editing.
  // Keep the picker and an explicit unavailable option until they decide.
  const missingCoupon = Boolean(visit && couponId && !selected);
  const expires = selected ? Date.parse(selected.expires) : NaN;
  const blockedCoupon = Boolean(
    visit && couponId && (!Number.isFinite(expires) ||
      (visitTime && visitTime > localInput(new Date(expires - 1).toISOString())))
  );
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (blockedCoupon || stale) return;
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
              ? {
                  target,
                  ...(place?.revision != null ? { target_revision: place.revision } : {}),
                  claim: Number(form.get("claim")) || null,
                }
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
            const { status, data } = (error ?? {}) as {
              status?: number;
              data?: { detail?: string };
            };
            // A rejected location was never booked. Other conflicts may be
            // retries of a request already received on the server.
            if (place && (
              (status === 409 && data?.detail === "This location changed. Please review it before booking.") ||
              (status === 422 && (data?.detail === "The selected location changed. Select it again." ||
                data?.detail === "Select an available location."))
            )) {
              setRejected(place);
              setCheckReceipt(false);
            } else if (!status || status === 409 || status >= 500) {
              setCheckReceipt(true);
            }
            throw error;
          }
          if (result.replayed) {
            return tx("Request #{0} was already received. No duplicate was sent.", result.id);
          }
          return visit
            ? tx("Request #{0} sent. Watch for a reply from your chosen location.", result.id)
            : tx("Request #{0} sent. You can compare quotes here before paying.", result.id);
        }, "mine");
      }}
    >
      <section className={card}>
        <h2 className={title}>
          {place ? place.name : tx("At your door grooming")}
        </h2>
        {place ? (
          <div>
            <p className="flex gap-2 items-center">
              <MapPin size={16} />
              {place.city}{" " + tx("· Pay at your visit")}
            </p>
            {stale && (
              <button
                type="button"
                className={plain + " mt-3"}
                onClick={() => void run(async () => "Requests updated.", undefined, "refresh")}
              >
                {tx("Refresh location")}
              </button>
            )}
            {!claim && (
              <button
                type="button"
                className="underline mt-2"
                onClick={() => { pick(0); setCouponId(0); setVisitTime(""); }}
              >
                {tx("Change location")}
              </button>
            )}
          </div>
        ) : (
          <p>
            {tx("Compare up to three quotes at a time. Choose a price and a time before paying.")}
          </p>
        )}
        <div className={grid}>
          <label>
            {tx("Service location")}
            <select name="mode" required>
              {(place?.modes ?? (["home", "van"] as Mode[])).map((m) => (
                <option key={m} value={m}>
                  {tx(names[m])}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tx("Pet")}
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
            {tx("Breed")}
            <input
              name="breed"
              maxLength={120}
              required
              defaultValue={pet.breed}
            />
          </label>
          <div className="flex gap-2">
            <label className="flex-1">
              {tx("Weight")}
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
              {tx("Unit")}
              <select name="unit" defaultValue={pet.weight_unit}>
                <option value="kg">kg</option>
                <option value="lbs">lb</option>
              </select>
            </label>
          </div>
          <label>
            {tx("Shoulder height · cm (optional)")}
            <input type="number" min=".01" max="300" step=".01" name="height" />
          </label>
          <label>
            {tx("Service")}
            <select name="service" required defaultValue="">
              <option value="" disabled>
                {tx("Choose a service")}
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
          {tx("Preferred date & time · Pacific")}
          <input
            name="time"
            type="datetime-local"
            value={visitTime}
            onChange={(e) => setVisitTime(e.target.value)}
            aria-describedby={blockedCoupon && !missingCoupon ? "coupon-time-warning" : undefined}
            required
          />
        </label>
        <label>
          {tx("Special requests")}
          <textarea
            rows={3}
            key={pet.id}
            name="notes"
            maxLength={1500}
            placeholder={tx("Coat condition, style, add-ons or handling needs. Keep contact details private.")}
          />
        </label>
      </section>
      {place ? (
        <section className={card}>
          <h2 className={title}>{tx("At the location")}</h2>
          <p>
            {tx("Only") + " "}{place.name}{" " + tx("receives this request. It expires after 48 hours or at the requested time, whichever comes first.")}
          </p>
          {(coupons.length > 0 || missingCoupon) && (
            <label>
              {tx("Link a coupon (optional)")}
              <select
                name="claim"
                aria-invalid={blockedCoupon || undefined}
                aria-describedby={blockedCoupon ? "coupon-time-warning" : undefined}
                value={couponId || ""}
                onChange={(e) => setCouponId(Number(e.target.value))}
              >
                {missingCoupon && (
                  <option value={couponId} disabled>{tx("Coupon unavailable")}</option>
                )}
                <option value="">{tx("No coupon")}</option>
                {coupons.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.title}{" " + tx("· expires") + " "}{when(c.expires)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {blockedCoupon && (
            <p role="alert" id="coupon-time-warning" className="font-semibold text-red-800">
              {missingCoupon
                ? tx("This coupon is no longer available. Choose “No coupon” or select another available coupon to continue.")
                : tx("This coupon expires before or at your visit. Pick an earlier time or choose “No coupon” to book without it.")}
            </p>
          )}
          <p>
            {tx("Booking won’t use your coupon. Show the code at checkout before it expires.")}
          </p>
        </section>
      ) : (
        <section className={card}>
          <h2 className={title}>{tx("Where should we meet?")}</h2>
          <label>
            {tx("Street & unit")}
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
              {tx("City")}
              <select
                name="area"
                defaultValue={data.home?.service_area_id ?? ""}
                required
              >
                <option value="">{tx("Select city")}</option>
                {data.areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.city}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {tx("Postal code")}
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
            {tx("Groomers see your city when quoting. Your street address is reserved for the confirmed appointment.")}
          </p>
        </section>
      )}
      <label className="flex gap-3 items-start">
        <input
          key={place ? [pet.id, place.id, place.revision].join("-") : pet.id}
          type="checkbox" name="consent" required disabled={stale}
        />
        {tx("Share the pet details and notes above with")}{" "}
        {place ? place.name : tx("eligible groomers")}{" " + tx("for this request.")}
      </label>
      {checkReceipt && (
        <p role="alert" className="rounded-xl bg-white p-4 text-sm">
          {tx("Your earlier request may already have gone through. Check")}{" "}
          <Link className="font-bold underline" to="/grooming/requests?tab=mine">
            {tx("My requests")}
          </Link>{" "}
          {tx("before making changes. You can retry the same details safely.")}
        </p>
      )}
      <button type="submit" className={action} disabled={blockedCoupon || stale}>
        {place ? tx("Request appointment") : tx("Request quotes")}{" " + tx("· No payment now")}
      </button>
    </form>
  );
}
