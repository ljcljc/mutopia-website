import type { LocalOfferOut } from "@/lib/api";

type Metrics = NonNullable<LocalOfferOut["metrics"]>;
type Theme = { theme?: "green" | "purple" };

function count(value: number | undefined): value is number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0;
}

function valid(metrics?: Metrics): metrics is Metrics {
  return !!metrics && count(metrics.claims) && count(metrics.redemptions)
    && metrics.redemptions <= metrics.claims && count(metrics.unique_reach)
    && count(metrics.boost_credits_spent) && metrics.boost_credits_spent <= metrics.unique_reach;
}

function RedemptionRate({ claims, redemptions, theme }: Pick<Metrics, "claims" | "redemptions"> & Theme) {
  if (!claims) return <p className="text-xs text-slate-600">No coupons claimed yet.</p>;
  const rate = 100 * redemptions / claims;
  const percent = rate > 0 && rate < 1 ? "<1%" : rate > 99 && rate < 100 ? ">99%" : Math.round(rate) + "%";
  return <div>
    <p className="flex flex-wrap justify-between gap-x-2 text-xs">
      <span>{redemptions} of {claims} claimed {claims === 1 ? "coupon" : "coupons"} used</span>
      <strong>{percent}</strong>
    </p>
    <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
      <div className={theme === "purple" ? "h-full bg-[#82519C]" : "h-full bg-[#38774F]"} style={{ width: rate + "%" }} />
    </div>
  </div>;
}

function Results({ metrics, theme }: { metrics: Metrics } & Theme) {
  const { unique_reach, distinct_viewers, active_claims, expired_claims, claims, redemptions } = metrics;
  const breakdown = count(active_claims) && count(expired_claims) && active_claims + expired_claims + redemptions === claims;
  return <div className="space-y-3 text-slate-800">
    <dl className="flex flex-wrap justify-between gap-x-4 gap-y-2 text-xs">
      <div><dt>Qualified views</dt><dd className="text-base font-bold">{unique_reach}</dd></div>
      {count(distinct_viewers) && distinct_viewers <= unique_reach &&
        <div><dt>Unique viewers</dt><dd className="text-base font-bold">{distinct_viewers}</dd></div>}
      <div><dt>Boost Credits used</dt><dd className="text-base font-bold">{metrics.boost_credits_spent}</dd></div>
    </dl>
    <RedemptionRate claims={claims} redemptions={redemptions} theme={theme} />
    {breakdown && claims > 0 && <p className="text-xs">{active_claims} still valid · {expired_claims} expired unused</p>}
  </div>;
}

export function OfferResults({ metrics, theme }: { metrics?: Metrics } & Theme) {
  if (!valid(metrics)) return <p className="mt-3 text-xs text-slate-600">Results unavailable for this offer.</p>;
  return <div className="mt-3 border-t border-slate-200 pt-3"><Results metrics={metrics} theme={theme} /></div>;
}

export function PromotionSummary({ offers, theme }: { offers: Pick<LocalOfferOut, "metrics">[] } & Theme) {
  if (!offers.length) return null;
  const totals = { unique_reach: 0, boost_credits_spent: 0, claims: 0, redemptions: 0 };
  const complete = offers.every(({ metrics }) => {
    if (!valid(metrics)) return false;
    totals.unique_reach += metrics.unique_reach;
    totals.boost_credits_spent += metrics.boost_credits_spent;
    totals.claims += metrics.claims;
    totals.redemptions += metrics.redemptions;
    return true;
  });
  return <section className={`space-y-3 rounded-xl border p-4 ${theme === "purple" ? "border-purple-200 bg-purple-50" : "border-[#D8E8D9] bg-[#F2F8F1]"}`}>
    <h3 className="text-sm font-bold text-slate-800">Promotion results</h3>
    {offers.length > 1 && (complete && valid(totals)
      ? <><p className="text-xs text-slate-600">Across the {offers.length} offers shown</p><Results metrics={totals} theme={theme} /></>
      : <p className="text-xs text-slate-600">Totals unavailable until every offer has results.</p>)}
    <p className="text-xs leading-5 text-slate-600">Each account counts as one qualified view per offer in a 30-day window. Only boosted views can use credits.</p>
  </section>;
}
