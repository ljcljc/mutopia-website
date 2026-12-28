import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { getPartnerRedemptions, type PartnerRedemptionsPage } from "@/lib/api";

const timeZone = "America/Vancouver";
const dayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone });
const timeFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone, hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
});
const button = "min-h-11 rounded-lg border border-[#CFE0D0] bg-white px-3 text-sm font-semibold disabled:opacity-50";

function verify(page: PartnerRedemptionsPage, day: string) {
  const last = page.items[page.items.length - 1];
  if (new Set(page.items.map(item => item.id)).size !== page.items.length ||
    page.day !== day || !Number.isSafeInteger(page.total) || page.total < page.items.length ||
    typeof page.has_more !== "boolean" ||
    (page.has_more ? !last || page.next_before_id !== last.id : page.next_before_id !== null) ||
    page.items.some(row => !Number.isSafeInteger(row.id) || row.id <= 0 ||
      typeof row.offer_title !== "string" || typeof row.discount_label !== "string" ||
      typeof row.redeemed_at !== "string" || dayFormat.format(new Date(row.redeemed_at)) !== day)) {
    throw new Error("Invalid coupon history");
  }
}

function History({ day }: { day: string }) {
  const tx = useSiteText();
  const [result, setResult] = useState<PartnerRedemptionsPage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);

  useEffect(() => {
    let current = true;
    getPartnerRedemptions(day).then(first => {
      if (!current) return;
      verify(first, day);
      setResult(first);
      setState("ready");
    }).catch(() => { if (current) setState("error"); });
    return () => { current = false; };
  }, [day, attempt]);

  async function more() {
    const before = result?.next_before_id;
    if (!before || !result.has_more || busy.current) return;
    busy.current = true;
    setState("loading");
    try {
      const page = await getPartnerRedemptions(day, before);
      verify(page, day);
      const seen = new Set(result.items.map(row => row.id));
      const older = page.items.filter(row => !seen.has(row.id));
      if (page.has_more && (!older.length || page.next_before_id === null || seen.has(page.next_before_id))) throw new Error("Repeated history page");
      setResult({ ...page, items: [...result.items, ...older] });
      setState("ready");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }

  return <div className="mt-3 space-y-3 text-sm">
    {result && <>
      <p aria-live="polite" className="font-semibold">
        {result.total === 0 ? tx("No coupons redeemed this day.") :
          result.total + (result.total === 1 ? (" " + tx("coupon redeemed")) : (" " + tx("coupons redeemed"))) + " · " + result.items.length + (" " + tx("shown"))}
      </p>
      <ol>{result.items.map(item =>
        <li key={item.id} className="space-y-1 border-t border-[#D8E8D9] py-3 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap justify-between gap-x-2 text-xs text-[#526B57]">
            <time dateTime={item.redeemed_at}>{timeFormat.format(new Date(item.redeemed_at))}</time>
            <span>{tx("Ref #")}{item.id}</span>
          </div>
          <p className="font-semibold">{item.offer_title}</p>
          <p>{item.discount_label}</p>
        </li>)}</ol>
      {!result.has_more && result.total > result.items.length &&
        <p>{tx("More coupons were redeemed. Refresh to see the latest entries.")}</p>}
    </>}
    {state === "loading" && <p role="status">{tx("Loading redemptions…")}</p>}
    {state === "error" && <p role="alert">{tx("Couldn’t load") + " "}{result ? tx("older redemptions") : tx("redemptions")}.</p>}
    {state !== "loading" && result?.has_more && <button type="button" className={button} onClick={more}>
      {state === "error" ? tx("Retry older redemptions") : tx("Load older redemptions")}
    </button>}
    {state === "error" && !result && <button type="button" className={button} onClick={() => {
      setState("loading");
      setAttempt(n => n + 1);
    }}>{tx("Retry history")}</button>}
  </div>;
}

export default function DailyRedemptions({ revision }: { revision: number }) {
  const tx = useSiteText();
  const [day, setDay] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const today = dayFormat.format(new Date());
  return <div className="mt-4 border-t border-[#D8E8D9] pt-2">
    <button type="button" aria-expanded={day !== null} className="flex min-h-11 w-full items-center justify-between text-sm font-bold"
      onClick={() => setDay(day === null ? today : null)}>
      {tx("Redemption history") + " "}<ChevronDown aria-hidden className={day !== null ? "size-4 rotate-180" : "size-4"} />
    </button>
    {day !== null && <>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 text-xs font-semibold">{tx("Date (Vancouver)")}
          <input type="date" className="mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-[#B7D1BC] bg-white px-2 text-base"
            value={day} max={today} onChange={event => setDay(event.target.value)} />
        </label>
        <button type="button" className={button} onClick={() => {
          if (!day || day > today) setDay(today);
          setRefresh(n => n + 1);
        }}>{!day || day > today ? tx("Today") : tx("Refresh")}</button>
      </div>
      {day && day <= today
        ? <History key={day + ":" + revision + ":" + refresh} day={day} />
        : <p className="mt-2 text-sm">{tx("Choose today or an earlier date.")}</p>}
    </>}
  </div>;
}
