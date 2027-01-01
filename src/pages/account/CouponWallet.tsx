import { siteLocale, useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { useCouponClock } from "@/hooks/useCouponClock";
import { CheckCircle2, ChevronDown, Clock3, Ticket } from "lucide-react";
import type { PartnerOfferClaimOut } from "@/lib/api";

type Props = {
  claims: PartnerOfferClaimOut[];
  loading: boolean;
  onRefresh: () => number;
  confirmedRefresh: number;
  page: number;
  hasMore: boolean;
  onPage: (page: number) => void;
};

function hasCode(item: PartnerOfferClaimOut) {
  return typeof item.claim_code === "string" && item.claim_code.trim().length > 0;
}

function when(value: string) {
  return new Date(value).toLocaleString(siteLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });
}

export default function CouponWallet({
  claims,
  loading,
  onRefresh,
  confirmedRefresh,
  page,
  hasMore,
  onPage,
}: Props) {
  const tx = useSiteText();
  const [open, setOpen] = useState<{ id: number; refresh: number } | null>(null);
  const now = useCouponClock(claims);
  const checkedDeadlines = useRef(new Set<number>());
  const shown = claims.find((item) => item.id === open?.id);
  const activeCode = !!shown && hasCode(shown) && shown.status === "active" && Date.parse(shown.expires_at) > now;
  const verified = open !== null && confirmedRefresh >= open.refresh;
  const tracking = activeCode && verified && !loading;

  useEffect(() => {
    if (!open) return;
    if (!activeCode) {
      setOpen(null);
      return;
    }
    const close = () => setOpen(null);
    const hideInBackground = () => { if (document.hidden) close(); };
    document.addEventListener("visibilitychange", hideInBackground);
    window.addEventListener("pagehide", close);
    window.addEventListener("offline", close);
    return () => {
      document.removeEventListener("visibilitychange", hideInBackground);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("offline", close);
    };
  }, [open, activeCode]);

  // Refresh a batch once. The server decides whether points were returned
  // or the coupon was used while the wallet was open.
  useEffect(() => {
    if (loading || document.hidden) return;
    let needsRefresh = false;
    for (const item of claims) {
      if (item.status !== "active" || !(Date.parse(item.expires_at) <= now))
        continue;
      if (checkedDeadlines.current.has(item.id)) continue;
      checkedDeadlines.current.add(item.id);
      needsRefresh = true;
    }
    if (needsRefresh) onRefresh();
  }, [claims, now, loading, onRefresh]);

  useEffect(() => {
    if (!tracking) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) onRefresh();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [tracking, onRefresh]);

  return (
    <section aria-label={tx("Partner coupons")} className="mb-5 text-[#315B42]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-comfortaa text-base font-bold">{tx("Partner coupons")}</h2>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="min-h-10 rounded-lg px-3 text-xs font-semibold hover:bg-[#F1F8F1] disabled:opacity-60"
        >
          {loading ? tx("Updating…") : tx("Refresh")}
        </button>
      </div>
      {!claims.length && !loading && (
        <p className="rounded-xl border border-dashed border-[#CFE0D0] p-4 text-sm">
          {tx("Claim a partner coupon in Browse All to use it at checkout.")}
        </p>
      )}
      <div className="grid items-start gap-3 md:grid-cols-2">
        {claims.map((item) => {
          const deadline = Date.parse(item.expires_at);
          const unknown =
            item.status === "active" && !Number.isFinite(deadline);
          const current = item.status === "active" && deadline > now;
          const active = current && hasCode(item);
          const missingCode = current && !active;
          const used = item.status === "redeemed";
          const expanded = open?.id === item.id;
          const cost = item.points_charged;
          return (
            <article
              key={item.id}
              className="min-w-0 overflow-hidden rounded-2xl border border-[#D8E8D9] bg-white shadow-sm"
            >
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="break-words text-sm font-semibold">
                    {item.partner_name}
                  </span>
                  <span
                    role="status"
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-[#E1F4E6] text-[#275837]" : "bg-[#EFF1EF] text-[#58665E]"}`}
                  >
                    {unknown || missingCode
                      ? tx("Check status")
                      : active
                        ? tx("Ready to use")
                        : used
                          ? tx("Used")
                          : tx("Expired")}
                  </span>
                </div>
                <p className="mt-3 break-words font-comfortaa text-xl font-bold">
                  {item.discount_label}
                </p>
                <h3 className="mt-1 break-words text-sm">{item.offer_title}</h3>
                {item.region && (
                  <p className="mt-1 break-words text-xs text-[#526B5B]">
                    {item.region}
                  </p>
                )}
                {Number(item.minimum_spend) > 0 && (
                  <p className="mt-1 text-sm font-semibold">
                    {tx("Minimum spend ${0} CAD", item.minimum_spend)}
                  </p>
                )}
                <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-[#526B5B]">
                  {used ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <Clock3 className="mt-0.5 size-4 shrink-0" />
                  )}
                  {used
                    ? item.redeemed_at
                      ? tx("Used on {0}", when(item.redeemed_at))
                      : tx("Used in store")
                    : unknown
                      ? tx("Couldn’t verify the expiry time. Refresh before using this coupon.")
                      : current
                        ? tx("Expires {0}", when(item.expires_at))
                        : tx("Expired {0}", when(item.expires_at))}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#526B5B]">
                  {cost
                    ? item.status === "expired"
                      ? item.points_return_status === "returned"
                        ? tx("{0} Paw Points returned", cost)
                        : (
                          <>
                            {tx("We couldn’t verify the return of {0} Paw Points.", cost)}{" "}
                            <a href="/account/rewards" className="font-semibold text-[#315B42] underline underline-offset-2">
                              {tx("Check your points or request a review")}
                            </a>
                          </>
                        )
                      : current || used || unknown
                        ? tx("{0} Paw Points spent", cost)
                        : tx("Refresh to check the points return.")
                    : tx("Free coupon")}
                </p>
                {missingCode && (
                  <p role="alert" className="mt-3 rounded-lg bg-[#F1F8F1] p-3 text-sm leading-5">
                    {tx("No coupon code is available. Refresh your wallet. If the code is still missing, contact support before using this coupon.")}
                  </p>
                )}
                {active && item.can_book_visit && (
                  <a className="mt-3 inline-flex rounded-lg bg-[#356845] px-3 py-2 text-sm font-bold text-white"
                    href={"/grooming/requests?tab=visit&claim=" + item.id}>{tx("Book with {0}", item.partner_name)}</a>
                )}
                {active && item.claim_code && (
                  <button
                    type="button"
                    disabled={!expanded && loading}
                    aria-expanded={expanded}
                    onClick={() => {
                      setOpen(expanded ? null : { id: item.id, refresh: onRefresh() });
                    }}
                    className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#356648] px-3 py-2 text-sm font-bold text-white hover:bg-[#264E36]"
                  >
                    <Ticket className="size-4" />
                    {expanded ? tx("Hide code") : tx("Show code at checkout")}
                    <ChevronDown
                      className={`size-4 ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                )}
              </div>
              {active && expanded && item.claim_code && (!verified || loading) && (
                <p role="status" className="border-t border-[#D8E8D9] p-4 text-center text-sm">
                  {tx("Checking this coupon…")}
                </p>
              )}
              {active && expanded && item.claim_code && verified && !loading && (
                <div className="border-t border-dashed border-[#AECBB3] bg-[#F1F8F1] p-4 text-center">
                  <p className="text-xs font-semibold">
                    {tx("Show this code to {0}", item.partner_name)}
                  </p>
                  <p className="my-3 select-all break-all font-mono text-xl font-bold tracking-wider sm:text-2xl">
                    {item.claim_code}
                  </p>
                  <p className="text-xs leading-5">
                    {tx("The partner applies the discount and marks this coupon used. Your wallet updates automatically.")}
                  </p>
                </div>
              )}
              {item.description && (
                <details className="border-t border-[#E3ECE3] px-4 py-3 text-xs leading-5">
                  <summary className="cursor-pointer font-semibold">
                    {tx("Offer terms")}
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap break-words">
                    {item.description}
                  </p>
                </details>
              )}
            </article>
          );
        })}
      </div>
      {(page > 0 || hasMore) && (
        <nav
          className="mt-3 flex items-center justify-center gap-3 text-sm"
          aria-label={tx("Coupon pages")}
        >
          <button
            className="min-h-11 px-3 disabled:opacity-50"
            disabled={!page || loading}
            onClick={() => onPage(page - 1)}
          >
            {tx("Previous")}
          </button>
          <span>{tx("Page") + " "}{page + 1}</span>
          <button
            className="min-h-11 px-3 disabled:opacity-50"
            disabled={!hasMore || loading}
            onClick={() => onPage(page + 1)}
          >
            {tx("Next")}
          </button>
        </nav>
      )}
    </section>
  );
}
