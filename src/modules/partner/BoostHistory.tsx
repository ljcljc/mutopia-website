import { useRef, useState } from "react";
import { getPartnerBoostBalance, type PartnerBoostBalanceOut } from "@/lib/api";

type Entry = PartnerBoostBalanceOut["items"][number];
type Page = Pick<PartnerBoostBalanceOut, "items" | "has_more" | "next_before_id">;
const pacific = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Vancouver", dateStyle: "medium", timeStyle: "short",
});
const filters = ["All", "Added", "Used"] as const;

function cursor(page: Page) {
  const id = page.next_before_id;
  return page.has_more && id && id > 0 && Number.isSafeInteger(id) && page.items[page.items.length - 1]?.id === id ? id : null;
}

// Keep the current balance and first page owned by the workspace. Older responses
// never overwrite a newer balance, even if the account has changed in the meantime.
export default function BoostHistory({ first, partnerId, theme }: {
  first: Page;
  partnerId: number;
  theme?: "green" | "purple";
}) {
  return <History key={partnerId + ":" + first.items[0]?.id} first={first} theme={theme} />;
}

function History({ first, theme }: { first: Page; theme?: "green" | "purple" }) {
  const [older, setOlder] = useState<Page[]>([]);
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const loading = useRef(false);
  const page = older[older.length - 1] ?? first;
  const before = cursor(page);
  const entries = [...first.items, ...older.flatMap(batch => batch.items)];
  const visible = entries.filter(entry => filter === "All" || (filter === "Added" ? entry.credits_delta > 0 : entry.credits_delta < 0));
  const added = entries.reduce((sum, item) => sum + Math.max(0, item.credits_delta), 0);
  const used = entries.reduce((sum, item) => sum - Math.min(0, item.credits_delta), 0);

  async function loadOlder() {
    if (!before || loading.current) return;
    loading.current = true;
    setState("loading");
    try {
      const next = await getPartnerBoostBalance(before);
      const ids = new Set(entries.map(item => item.id));
      const items: Entry[] = [];
      for (const item of next.items) {
        if (!ids.has(item.id)) {
          items.push(item);
          ids.add(item.id);
        }
      }
      const batch = { items, has_more: next.has_more, next_before_id: next.next_before_id };
      if (typeof batch.has_more !== "boolean" || (batch.has_more && !cursor(batch)) || (!items.length && next.items.length)) {
        throw new Error("Unexpected credit activity page");
      }
      setOlder(previous => [...previous, batch]);
      setState("idle");
    } catch {
      setState("error");
    } finally {
      loading.current = false;
    }
  }

  return <section className="min-w-0 self-start rounded-xl border border-slate-200 bg-white p-4 text-slate-800">
    <h2 className="font-comfortaa text-lg font-bold">Credit activity</h2>
    {!entries.length ? <p className="mt-3 text-sm">Credits earned from service reports and referrals will appear here.</p> : <>
      <p className="mt-2 text-sm font-semibold">{added} added · {used} used</p>
      <p className="mt-1 text-xs text-slate-600" aria-live="polite">
        {first.has_more === undefined && entries.length === 50 ? "Most recent 50 entries" :
          entries.length + (entries.length === 1 ? " entry loaded" : " entries loaded")} · Pacific time
      </p>
      <div className="my-3 flex flex-wrap gap-2" role="group" aria-label="Filter loaded activity">
        {filters.map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
          className={`rounded-full px-3 py-2.5 text-xs font-semibold ${filter !== value ? "bg-slate-100 text-slate-700" :
            theme === "purple" ? "bg-[#633479] text-white" : "bg-[#376347] text-white"}`}>{value}</button>)}
      </div>
      {!visible.length && <p className="text-xs text-slate-600">No matching entries in the activity loaded.</p>}
      <ul>{visible.map(item => {
        const date = new Date(item.created_at);
        return <li key={item.id} className="flex items-start justify-between gap-3 border-t border-slate-100 py-3 text-sm">
          <span className="min-w-0 [overflow-wrap:anywhere]">{item.description}
            {Number.isFinite(date.getTime()) && <time className="mt-1 block text-xs text-slate-600" dateTime={item.created_at}>{pacific.format(date)}</time>}
          </span>
          <strong className={item.credits_delta > 0 ? "text-[#366546]" : "text-[#913F2E]"}>{item.credits_delta > 0 ? "+" : ""}{item.credits_delta}</strong>
        </li>;
      })}</ul>
      {(state === "error" || (page.has_more && !before)) && <p role="alert" className="py-2 text-sm text-red-800">Older activity could not be loaded.</p>}
      {before && <button type="button" onClick={loadOlder} disabled={state === "loading"} className="mt-2 w-full rounded-xl border border-slate-300 py-3 text-sm font-semibold">
        {state === "loading" ? "Loading…" : state === "error" ? "Retry older activity" : "Load older activity"}
      </button>}
    </>}
  </section>;
}
