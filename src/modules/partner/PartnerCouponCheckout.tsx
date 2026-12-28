import { useSiteText } from "@/i18n/language";
import DailyRedemptions from "./DailyRedemptions";
import { useState, type FormEvent } from "react";
import { useCouponClock } from "@/hooks/useCouponClock";
import { BadgeCheck, CheckCircle2, TicketCheck } from "lucide-react";
import {
  checkPartnerOfferCode,
  getPartnerClaimStatus,
  redeemPartnerOfferCode,
  type PartnerCouponReview,
} from "@/lib/api";

const action =
  "min-h-11 rounded-xl bg-[#356648] px-4 py-2 text-sm font-bold text-white disabled:opacity-55 hover:bg-[#274F37]";
const secondary =
  "min-h-11 rounded-xl border border-[#CFE0D0] px-4 py-2 text-sm font-semibold text-[#315B42]";

function localTime(value: string) {
  return new Date(value).toLocaleString("en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
}

export default function PartnerCouponCheckout({
  onRedeemed,
  canCheckStatus = false,
  canViewHistory = false,
}: {
  canCheckStatus?: boolean;
  canViewHistory?: boolean;
  onRedeemed: () => void;
}) {
  const tx = useSiteText();
  const [uncertain, setUncertain] = useState(false);
  const [revision, setRevision] = useState(0);
  const [input, setInput] = useState("");
  const [review, setReview] = useState<PartnerCouponReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const code = input.replace(/\s/g, "").toUpperCase();

  const now = useCouponClock(review ? [review] : []);
  const deadline = review ? Date.parse(review.expires_at) : NaN;

  function clear() {
    setUncertain(false);
    setInput("");
    setReview(null);
    setError("");
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !code || review) return;
    setBusy(true);
    setError("");
    try {
      const result = await checkPartnerOfferCode(code);
      if (result.status !== "active")
        throw new Error("This coupon is no longer available.");
      setReview(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx("Could not check the coupon. Please try again.")
      );
    } finally {
      setBusy(false);
    }
  }

  function confirmed(result: PartnerCouponReview) {
    setReview(result);
    setInput("");
    setUncertain(false);
    setError("");
    setRevision(current => current + 1);
    onRedeemed();
  }

  async function checkStatus() {
    if (!review || busy || !uncertain || !code) return;
    setBusy(true);
    setError("");
    try {
      // Never retry a write after losing a response. Older servers can only
      // verify whether the same code is still active.
      const result = canCheckStatus
        ? await getPartnerClaimStatus(code, review.id)
        : await checkPartnerOfferCode(code);
      if (result.id !== review.id || result.offer_id !== review.offer_id) {
        throw new Error("The coupon could not be matched. Verify the bill before continuing.");
      }
      if (canCheckStatus && result.status === "redeemed" && result.redeemed_at &&
          Number.isFinite(Date.parse(result.redeemed_at))) {
        confirmed(result);
      } else if (result.status === "active" && !result.redeemed_at && Date.parse(result.expires_at) > Date.now()) {
        setReview(result);
        setUncertain(false);
        setError(tx("Still active. Check that the discount was applied only once before marking it used."));
      } else if (result.status === "expired") {
        clear();
        setError(tx("This coupon has expired. Check the bill before continuing."));
      } else {
        setError(tx("Status is still unclear. Check the bill before continuing."));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tx("Couldn’t verify the coupon. Check again when connected."));
    } finally {
      setBusy(false);
    }
  }

  async function redeem() {
    if (busy || uncertain || review?.status !== "active") return;
    // The screen may have been suspended before its expiry timer fired.
    if (!(deadline > Date.now())) {
      clear();
      setError(tx("This coupon has expired. Check the bill before continuing."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await redeemPartnerOfferCode(code, review.id);
      if (
        result.status !== "redeemed" ||
        result.id !== review.id ||
        result.offer_id !== review.offer_id
      )
        throw new Error(
          "Check this coupon again before applying the discount."
        );
      confirmed(result);
    } catch (err) {
      setUncertain(true);
      setError(
        err instanceof Error
          ? err.message
          : tx("Could not confirm. Check the coupon status.")
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label={tx("Coupon checkout")}
      className="min-w-0 rounded-2xl border border-[#CFE0D0] bg-white p-4 text-[#315B42] sm:p-5"
    >
      <h3 className="flex items-center gap-2 font-comfortaa text-base font-bold">
        <TicketCheck className="size-5" />{" " + tx("Redeem a customer coupon")}
      </h3>
      {!review ? (
        <form className="mt-3" onSubmit={check}>
          <label htmlFor="checkout-code" className="text-sm font-semibold">
            {tx("Customer coupon code")}
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              id="checkout-code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={input}
              disabled={busy}
              maxLength={36}
              placeholder={tx("Enter the code")}
              onChange={(event) => {
                setInput(event.target.value);
                setError("");
              }}
              className="min-h-11 min-w-0 flex-[1_1_9rem] rounded-xl border border-[#B7D1BC] px-3 font-mono text-base uppercase"
            />
            <button type="submit" disabled={busy || !code} className={action}>
              {busy ? tx("Checking…") : tx("Check code")}
            </button>
          </div>
          <p className="mt-3 text-xs leading-5 text-[#58715D]">
            {tx("Check the discount, minimum spend and expiry time. Checking a code does not reserve it.")}
          </p>
        </form>
      ) : review.status === "redeemed" ? (
        <div className="mt-4" role="status">
          <p className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="size-5" />{" " + tx("Coupon redeemed")}
          </p>
          <p className="my-2 break-words text-sm">
            {review.offer_title} · {review.discount_label}
          </p>
          <p className="mb-1 text-xs">{tx("Ref #")}{review.id}</p>
          {review.redeemed_at && (
            <p className="mb-4 text-xs">{localTime(review.redeemed_at)}</p>
          )}
          <button type="button" className={secondary} onClick={clear}>
            {tx("Check another coupon")}
          </button>
        </div>
      ) : uncertain ? (
        <div className="mt-4 space-y-3 text-sm">
          <p className="font-semibold">{tx("Redemption not confirmed")}</p>
          <p className="break-words">{review.offer_title} · {review.discount_label}</p>
          <p>{tx("Don’t apply the discount again. Check the coupon status first. This won’t redeem it.")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={action} disabled={busy} onClick={checkStatus}>
              {busy ? tx("Checking…") : tx("Check status")}
            </button>
            <button type="button" className={secondary} disabled={busy} onClick={clear}>{tx("Close")}</button>
          </div>
        </div>
      ) : busy ? (
        <p role="status" className="mt-4 text-sm">
          {tx("Confirming…")}
        </p>
      ) : !(deadline > now) ? (
        <div className="mt-4">
          <p role="alert" className="mb-3 text-sm text-[#9B402F]">
            {Number.isFinite(deadline)
              ? tx("This coupon has expired. Check the bill before continuing.")
              : tx("Couldn’t verify the expiry time. Check the code again before applying a discount.")}
          </p>
          <button type="button" className={secondary} onClick={clear}>
            {tx("Check another coupon")}
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <div className="rounded-xl bg-[#F1F8F1] p-4 text-sm">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <BadgeCheck className="size-4" />{" " + tx("Valid coupon · ending in")}{" "}
              {code.slice(-4)}
            </div>
            <div className="my-2 break-words text-xl font-bold">
              {review.discount_label}
            </div>
            <p className="break-words font-semibold">{review.offer_title}</p>
            {review.region && (
              <p className="mt-1 break-words text-xs">{review.region}</p>
            )}
            {review.description && (
              <p className="mt-1 whitespace-pre-wrap break-words">
                {review.description}
              </p>
            )}
            <p className="my-2 font-semibold">
              {Number(review.minimum_spend) > 0
                ? tx("Minimum spend ${0} CAD", review.minimum_spend)
                : tx("No minimum spend")}
            </p>
            <p className="text-xs">{tx("Expires") + " "}{localTime(review.expires_at)}</p>
          </div>
          <p className="my-3 text-sm leading-5">
            {tx("Apply the discount at checkout and confirm before the coupon expires. Mutopia won’t change the bill or take payment.")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={action}
              disabled={busy}
              onClick={() => void redeem()}
            >
              {tx("Discount applied · mark used")}
            </button>
            <button
              type="button"
              className={secondary}
              disabled={busy}
              onClick={clear}
            >
              {tx("Cancel")}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-[#9B402F]">
          {tx(error)}
        </p>
      )}
      {canViewHistory && <DailyRedemptions revision={revision} />}
    </section>
  );
}
