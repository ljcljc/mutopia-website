import { siteLocale, useSiteText } from "@/i18n/language";
import { useMemo, useState, type ReactNode } from "react";
import { walletDescription, type WalletEntry as Entry } from "./walletEntry";

const filters = ["All", "Added", "Used"] as const;

function delta(entry: Entry) {
  return "points_delta" in entry ? entry.points_delta : entry.credits_delta;
}

export default function WalletActivity({ entries, wallet, limited, more, theme }: {
  entries: Entry[];
  wallet: "points" | "boost";
  limited: boolean;
  more: ReactNode;
  theme?: "green" | "purple";
}) {
  const tx = useSiteText();
  const locale = siteLocale();
  const pacific = useMemo(() => new Intl.DateTimeFormat(locale, {
    timeZone: "America/Vancouver", dateStyle: "medium", timeStyle: "short",
  }), [locale]);
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const visible = entries.filter(entry => filter === "All" || (filter === "Added" ? delta(entry) > 0 : delta(entry) < 0));
  const added = entries.reduce((sum, item) => sum + Math.max(0, delta(item)), 0);
  const used = entries.reduce((sum, item) => sum - Math.min(0, delta(item)), 0);

  return <section className="mt-4 min-w-0 self-start rounded-xl border border-slate-200 bg-white p-4 text-slate-800">
    <h2 className="font-comfortaa text-lg font-bold">{wallet === "points" ? tx("Paw Points activity") : tx("Credit activity")}</h2>
    {!entries.length ? <p className="mt-3 text-sm">{wallet === "points" ? tx("Your points activity will appear here.") : tx("Credits earned from service reports and referrals will appear here.")}</p> : <>
      <p className="mt-2 text-sm font-semibold">{tx("{0} added · {1} used", added, used)}</p>
      <p className="mt-1 text-xs text-slate-600" aria-live="polite">
        {limited ? tx("Most recent 50 entries") :
          entries.length + (entries.length === 1 ? (" " + tx("entry loaded")) : (" " + tx("entries loaded")))}{" " + tx("· Pacific time")}
      </p>
      <div className="my-3 flex flex-wrap gap-2" role="group" aria-label={tx("Filter loaded activity")}>
        {filters.map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
          className={`rounded-full px-3 py-2.5 text-xs font-semibold ${filter !== value ? "bg-slate-100 text-slate-700" :
            theme === "purple" ? "bg-[#633479] text-white" : "bg-[#376347] text-white"}`}>{tx(value)}</button>)}
      </div>
      {!visible.length && <p className="text-xs text-slate-600">{tx("No matching entries in the activity loaded.")}</p>}
      <ul>{visible.map(item => {
        const date = new Date(item.created_at);
        const source = wallet === "boost" && "credits_delta" in item && item.credits_delta === -1 &&
          item.event_type === "offer_reach" ? item.credit_source : undefined;
        const sourceLabel = source === "reward" ? tx("Used 1 earned credit") :
          source === "purchase" ? tx("Used 1 purchased credit") : null;
        return <li key={item.id} className="flex items-start justify-between gap-3 border-t border-slate-100 py-3 text-sm">
          <span className="min-w-0 [overflow-wrap:anywhere]">{walletDescription(item, tx)}
            {sourceLabel && <span className="mt-1 block text-xs font-semibold text-slate-700">{sourceLabel}</span>}
            {Number.isFinite(date.getTime()) && <time className="mt-1 block text-xs text-slate-600" dateTime={item.created_at}>{pacific.format(date)}</time>}
          </span>
          <strong className={delta(item) > 0 ? "text-[#366546]" : "text-[#913F2E]"}>{delta(item) > 0 ? "+" : ""}{delta(item)}</strong>
        </li>;
      })}</ul>
      {more}
    </>}
  </section>;
}
