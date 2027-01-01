import { siteLocale, useSiteText } from "@/i18n/language";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { getBoostCreditSources, type BoostCreditSources } from "@/lib/api";

type Props = { partnerId: number; balance: number; theme?: "green" | "purple" };

function breakdown(data: BoostCreditSources, balance: number) {
  const { status, earned, purchased } = data;
  if (!Number.isSafeInteger(data.balance)) throw new Error("Invalid balance");
  if (data.balance !== balance) return "changed";
  if (status === "unavailable") return "unavailable";
  if (status !== "verified" || earned === null || purchased === null ||
      !Number.isSafeInteger(earned) || !Number.isSafeInteger(purchased) ||
      earned < 0 || purchased < 0 || earned + purchased !== balance) {
    throw new Error("Inconsistent credit sources");
  }
  // Older servers may omit the estimate. Do not guess it from a displayed total.
  const expected = earned > 0 ? "reward" : purchased > 0 ? "purchase" : "insufficient_credits";
  const preview = data.next_view === expected ? data.next_view : null;
  return { earned, purchased, preview };
}

export default function BoostSources({ partnerId, balance, theme }: Props) {
  const tx = useSiteText();
  const id = useId();
  const [state, setState] = useState<"closed" | "loading" | "error" | ReturnType<typeof breakdown>>("closed");
  async function load() {
    setState("loading");
    try {
      setState(breakdown(await getBoostCreditSources(partnerId), balance));
    } catch {
      setState("error");
    }
  }
  const opened = state !== "closed";
  return <section className="mb-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-800">
    <button type="button" aria-expanded={opened} aria-controls={id} disabled={state === "loading"}
      onClick={() => opened ? setState("closed") : void load()}
      className={`flex w-full items-center justify-between gap-3 p-4 text-left font-semibold ${theme === "purple" ? "text-[#633479]" : "text-[#376347]"}`}>
      {tx("Where did my credits come from?")}
      <ChevronDown aria-hidden="true" className={`size-4 shrink-0 ${opened ? "rotate-180" : ""}`} />
    </button>
    <div id={id} hidden={!opened} aria-live="polite" className="px-4 pb-4 leading-5">
      {state === "loading" && <p>{tx("Checking your balance…")}</p>}
      {state === "changed" && <p>{tx("Your balance changed. Refresh this page to see the latest credits.")}</p>}
      {state === "unavailable" && <p>{tx("We can’t separate earned and purchased credits for this balance. You can review individual entries in Credit activity below.")}</p>}
      {state === "error" && <p>{tx("We couldn’t check your credit sources.") + " "}<button type="button" className="font-semibold underline" onClick={load}>{tx("Try again")}</button></p>}
      {typeof state === "object" && <>
        <p className="mb-2 text-xs text-slate-600">{tx("Credits in your current balance")}</p>
        <dl className="divide-y divide-slate-100">
          <div className="flex justify-between gap-3 py-2"><dt>{tx("Earned through activity")}</dt><dd className="font-semibold tabular-nums">{state.earned.toLocaleString(siteLocale())}</dd></div>
          <div className="flex justify-between gap-3 py-2"><dt>{tx("Purchased credits")}</dt><dd className="font-semibold tabular-nums">{state.purchased.toLocaleString(siteLocale())}</dd></div>
        </dl>
        {state.preview && (
          <div className="mt-2 border-t border-slate-200 pt-3">
            <h4 className="text-sm font-semibold">{tx("Next eligible promoted view")}</h4>
            {state.preview === "insufficient_credits" ? (
              <p className="mt-1 text-slate-600">{tx("No credits are available for another promoted view.")}</p>
            ) : (
              <>
                <p className="mt-1">
                  {state.preview === "reward" ? tx("This would use 1 earned credit.") : tx("This would use 1 purchased credit.")}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {tx("Repeat views of the same offer by the same pet owner within 30 days cost no extra credits.")}
                </p>
              </>
            )}
          </div>
        )}
      </>}
    </div>
  </section>;
}
