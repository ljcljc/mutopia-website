import { useSiteText } from "@/i18n/language";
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
  const tx = useSiteText();
  if (!claims) return <p className="text-xs text-slate-600">{tx("No coupons claimed yet.")}</p>;
  const rate = 100 * redemptions / claims;
  const percent = rate > 0 && rate < 1 ? "<1%" : rate > 99 && rate < 100 ? ">99%" : Math.round(rate) + "%";
  return <div>
    <p className="flex flex-wrap justify-between gap-x-2 text-xs">
      <span>{redemptions}{" " + tx("of") + " "}{claims}{" " + tx("claimed") + " "}{claims === 1 ? tx("coupon") : tx("coupons")}{" " + tx("used")}</span>
      <strong>{percent}</strong>
    </p>
    <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
      <div className={theme === "purple" ? "h-full bg-[#82519C]" : "h-full bg-[#38774F]"} style={{ width: rate + "%" }} />
    </div>
  </div>;
}

function Results({ metrics, theme }: { metrics: Metrics } & Theme) {
  const tx = useSiteText();
  const { unique_reach, distinct_viewers, active_claims, expired_claims, claims, redemptions } = metrics;
  const breakdown = count(active_claims) && count(expired_claims) && active_claims + expired_claims + redemptions === claims;
  return <div className="space-y-3 text-slate-800">
    <dl className="flex flex-wrap justify-between gap-x-4 gap-y-2 text-xs">
      <div><dt>{tx("Qualified views")}</dt><dd className="text-base font-bold">{unique_reach}</dd></div>
      {count(distinct_viewers) && distinct_viewers <= unique_reach &&
        <div><dt>{tx("Unique viewers")}</dt><dd className="text-base font-bold">{distinct_viewers}</dd></div>}
      <div><dt>{tx("Boost Credits used")}</dt><dd className="text-base font-bold">{metrics.boost_credits_spent}</dd></div>
    </dl>
    <RedemptionRate claims={claims} redemptions={redemptions} theme={theme} />
    {breakdown && claims > 0 && <p className="text-xs">{active_claims}{" " + tx("still valid ·") + " "}{expired_claims}{" " + tx("expired unused")}</p>}
  </div>;
}

export function OfferResults({ metrics, theme }: { metrics?: Metrics } & Theme) {
  const tx = useSiteText();
  if (!valid(metrics)) return <p className="mt-3 text-xs text-slate-600">{tx("Results unavailable for this offer.")}</p>;
  return <div className="mt-3 border-t border-slate-200 pt-3"><Results metrics={metrics} theme={theme} /></div>;
}

export function PromotionSummary({ offers, theme }: { offers: Pick<LocalOfferOut, "metrics">[] } & Theme) {
  const tx = useSiteText();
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
    <h3 className="text-sm font-bold text-slate-800">{tx("Promotion results")}</h3>
    {offers.length > 1 && (complete && valid(totals)
      ? <><p className="text-xs text-slate-600">{tx("Across the") + " "}{offers.length}{" " + tx("offers shown")}</p><Results metrics={totals} theme={theme} /></>
      : <p className="text-xs text-slate-600">{tx("Totals unavailable until every offer has results.")}</p>)}
    <p className="text-xs leading-5 text-slate-600">{tx("Each account counts as one qualified view per offer in a 30-day window. Only boosted views can use credits.")}</p>
  </section>;
}
