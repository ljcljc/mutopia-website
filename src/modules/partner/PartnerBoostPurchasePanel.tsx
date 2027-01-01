import { useSiteText, uiText } from "@/i18n/language";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, CreditCard, Gift } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { createPartnerBoostPurchase, getPartnerBoostPurchase, type PartnerBoostBalanceOut } from "@/lib/api";
import { HttpError } from "@/lib/http";
import { useAuthStore } from "@/components/auth/authStore";
import { checkoutKey, finishCheckout, recordCheckout, restrictCheckout, restrictedPurchase, savedCheckout } from "./boostCheckoutAttempt";

type Props = {
  balance: PartnerBoostBalanceOut | null;
  onPaid: () => void | Promise<void>;
};

export default function PartnerBoostPurchasePanel(props: Props) {
  const account = useAuthStore(state => state.userInfo?.id);
  if (!account) return null;
  return <Checkout key={account} account={account} {...props} />;
}

function Checkout({ account, balance, onPaid }: Props & { account: string }) {
  const tx = useSiteText();
  const [searchParams, setSearchParams] = useSearchParams();
  const [packId, setPackId] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pendingExit, setPendingExit] = useState<{ id: number; pack: number; credits: number } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const onPaidRef = useRef(onPaid);
  const busy = useRef(false);
  const changedPurchase = useRef<number | null>(null);
  const latestBalance = useRef(balance);
  useLayoutEffect(() => { latestBalance.current = balance; }, [balance]);
  const mounted = useRef(false);
  const returnedId = Number(searchParams.get("boost_purchase"));
  const purchaseId = Number.isSafeInteger(returnedId) && returnedId > 0 ? returnedId : null;
  const wasCancelled = searchParams.get("boost_cancelled") === "1";
  const packs = balance?.packs ?? [];
  const resume = wasCancelled && pendingExit && pendingExit.id === purchaseId && balance?.checkout_enabled
    ? packs.find(item => item.id === pendingExit.pack && item.credits === pendingExit.credits)
    : undefined;
  const selected = purchaseId ? resume?.id : packs.some(pack => pack.id === packId) ? packId : packs[0]?.id;
  const current = useCallback(() => mounted.current && useAuthStore.getState().userInfo?.id === account, [account]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { onPaidRef.current = onPaid; }, [onPaid]);

  useEffect(() => {
    if (wasCancelled && !purchaseId) {
      setNotice(uiText("You left checkout. Choose the same package to resume it."));
      const next = new URLSearchParams(searchParams);
      next.delete("boost_cancelled");
      setSearchParams(next, { replace: true });
    }
  }, [wasCancelled, purchaseId, searchParams, setSearchParams]);

  useEffect(() => {
    if (!purchaseId || !current()) return;
    let active = true;
    let timer: number | undefined;
    const refreshBalance = async () => {
      try {
        await onPaidRef.current();
      } catch {
        if (current()) setError(uiText("Payment confirmed. Refresh the page to update your balance."));
      }
    };

    const clearReturnParameter = () => {
      const next = new URLSearchParams(searchParams);
      next.delete("boost_purchase");
      next.delete("boost_cancelled");
      setSearchParams(next, { replace: true });
    };
    setError("");
    setPendingExit(null);
    setChecking(true);
    setNotice(uiText("Checking your Stripe payment…"));
    const checkPurchase = async (attempt: number) => {
      if (!active || !current()) return;
      try {
        const purchase = await getPartnerBoostPurchase(purchaseId);
        if (!active || !current()) return;
        if (purchase.id !== purchaseId ||
            !["paid", "pending", "review", "expired", "failed"].includes(purchase.status) ||
            (purchase.status === "paid" && (!Number.isSafeInteger(purchase.credits) || purchase.credits <= 0))) {
          // Keep the return link and original attempt intact until a read can verify them.
          throw new Error("Could not verify this purchase.");
        }
        if (["paid", "expired", "failed"].includes(purchase.status)) {
          finishCheckout(account, purchaseId);
          setChecking(false);
          clearReturnParameter();
          if (purchase.status === "paid") {
            setNotice(uiText("{0} Boost Credits were added to your balance.", purchase.credits.toLocaleString()));
            await refreshBalance();
          } else {
            setNotice("");
            setError(uiText("This checkout closed. Check your payment activity before starting a new purchase."));
          }
          return;
        }
        if (wasCancelled && purchase.status === "pending") {
          const saved = savedCheckout(account, purchaseId);
          if (changedPurchase.current === purchaseId || saved?.statusOnly) {
            setChecking(false);
            setNotice(uiText("The original checkout no longer matches this package. Do not pay from an old link. Check your balance or try again after it expires."));
            return;
          }
          if (saved && Number.isSafeInteger(purchase.credits) && purchase.credits > 0) {
            setPendingExit({ id: purchaseId, pack: saved.pack, credits: purchase.credits });
          }
          setChecking(false);
          setNotice(uiText("No payment has been confirmed. Check the original purchase before paying again."));
          return;
        }
        if (purchase.status === "review" || attempt >= 8) {
          setChecking(false);
          setNotice(purchase.status === "review"
            ? uiText("This payment needs review. Please contact support before paying again.")
            : uiText("Your payment is still processing. Check again before starting another purchase."));
          return;
        }
        timer = window.setTimeout(() => void checkPurchase(attempt + 1), 1500);
      } catch (failure) {
        if (!active || !current()) return;
        setChecking(false);
        setNotice("");
        if (failure instanceof HttpError && failure.status === 404) {
          // A return URL from a different account must not block this account's panel.
          clearReturnParameter();
          setError(uiText("This checkout is unavailable for the current account."));
          return;
        }
        setError(uiText("Could not verify this payment. Check its status before trying again."));
      }
    };
    void checkPurchase(1);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [account, current, purchaseId, retry, searchParams, setSearchParams, wasCancelled]);

  const trackPurchase = (id: number) => {
    const next = new URLSearchParams(searchParams);
    next.delete("boost_cancelled");
    next.set("boost_purchase", String(id));
    setSearchParams(next, { replace: true });
  };

  const beginPurchase = async () => {
    if (!selected || busy.current || !current() || !balance?.checkout_enabled || checking || (purchaseId && !resume)) return;
    const pack = packs.find(item => item.id === selected);
    if (!pack || pack.currency !== "CAD") {
      setError(tx("Checkout changed. Review the current package before continuing."));
      return;
    }
    const terms = { price: pack.price, credits: pack.credits, ...(purchaseId ? { resumePurchaseId: purchaseId } : {}) };
    busy.current = true;
    setStarting(true);
    setError("");
    setNotice("");
    try {
      const saved = purchaseId ? savedCheckout(account, purchaseId) : null;
      const restricted = restrictedPurchase(account, selected);
      if (restricted) {
        setPendingExit(null);
        trackPurchase(restricted);
        return;
      }
      if (purchaseId && saved?.pack !== selected) {
        setPendingExit(null);
        setError(tx("The original checkout is unavailable in this tab. Check payment status instead."));
        return;
      }
      const key = saved ? saved.key : checkoutKey(account, selected);
      const result = await createPartnerBoostPurchase(selected, key, terms).catch(error => {
        // A bare 409 can mean a package conflict. Only query an identified attempt,
        // and leave the key in place until the account-scoped read confirms its state.
        if (error instanceof HttpError && [409, 502].includes(error.status)) {
          const data = error.data as { purchase_id?: number; status?: string } | undefined;
          if (data?.purchase_id && data.status && ["review", "failed", "expired"].includes(data.status)) {
            return { purchase_id: data.purchase_id, status: data.status, url: undefined };
          }
        }
        throw error;
      });
      if (!current()) return;
      recordCheckout(account, selected, key, result.purchase_id);
      // A resumed checkout can already be paid. Let the account-scoped receipt
      // confirm the wallet credit before clearing this attempt or refreshing.
      if (result.status === "pending" && result.url) {
        // The catalog can refresh after the server checks it but before this reply arrives.
        const latest = latestBalance.current;
        const shown = latest?.packs.find(item => item.id === selected);
        if (!latest?.checkout_enabled || !shown || shown.currency !== "CAD" ||
            shown.price !== terms.price || shown.credits !== terms.credits) {
          setError(tx("Checkout changed. Review the current package before continuing."));
          return;
        }
        window.location.assign(result.url);
      } else {
        trackPurchase(result.purchase_id);
      }
    } catch (purchaseError) {
      if (!current()) return;
      if (purchaseId && purchaseError instanceof HttpError && purchaseError.status === 409) {
        const conflict = purchaseError.data as { code?: string; purchase_id?: number } | undefined;
        if (conflict?.code === "boost_pack_changed" && conflict.purchase_id === purchaseId) {
          // Checking a pending receipt again cannot make a rejected package valid.
          changedPurchase.current = purchaseId;
          restrictCheckout(account, selected, purchaseId);
          setPendingExit(null);
          setError(tx("The original checkout no longer matches this package. Do not pay from an old link. Check your balance or try again after it expires."));
          return;
        }
      }
      setError(purchaseError instanceof Error ? purchaseError.message : tx("Could not start Stripe checkout."));
    } finally {
      busy.current = false;
      if (current()) setStarting(false);
    }
  };

  return <section className="rounded-xl border border-[#D8E8D9] bg-[#FBFDFB] p-4" aria-labelledby="boost-purchase-title">
    <h3 id="boost-purchase-title" className="flex items-center gap-2 font-comfortaa text-sm font-bold text-[#315B42]"><CreditCard className="size-4" aria-hidden="true" />{tx("Add Boost Credits")}</h3>
    {notice && <p role="status" className="mt-3 rounded-lg bg-[#F1F8F1] px-3 py-2 text-xs leading-5 text-[#416B4A]">{tx(notice)}</p>}
    {error && <p role="alert" className="mt-3 rounded-lg bg-[#FFF5F1] px-3 py-2 text-xs leading-5 text-[#9B4E35]">{tx(error)}</p>}
    {purchaseId ? (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {resume && <button type="button" disabled={starting || checking} onClick={() => void beginPurchase()}
          className="min-h-11 rounded-lg bg-[#3F7652] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {starting ? tx("Opening checkout…") : tx("Resume checkout")}
        </button>}
        <button type="button" className="min-h-11 text-sm font-semibold text-[#315B42] underline"
          disabled={checking || starting} onClick={() => setRetry(value => value + 1)}>{tx("Check payment status")}</button>
      </div>
    ) : balance?.checkout_enabled ? <>
      <p className="mt-2 text-xs leading-5 text-[#718174]">{tx("Choose a package. Applicable tax is calculated by Stripe at checkout.")}</p>
      {packs.length ? <>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">{packs.map((pack) => <button key={pack.id} type="button" disabled={starting} onClick={() => { setPackId(pack.id); setError(""); setNotice(""); }} aria-pressed={selected === pack.id} className={`rounded-lg border p-3 text-left transition-colors ${selected === pack.id ? "border-[#6E9A74] bg-[#F1F8F1]" : "border-[#E1EAE1] bg-white hover:border-[#A9C8AD]"}`}><span className="block text-xs font-bold text-[#315B42]">{pack.name}</span><span className="mt-1 block text-sm font-semibold text-[#526B57]">{pack.credits.toLocaleString()}{" " + tx("credits")}</span><span className="mt-1 block text-xs text-[#718174]">C${Number(pack.price).toFixed(2)}</span></button>)}</div>
        <button type="button" disabled={starting || !selected} onClick={() => void beginPurchase()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-3 py-2.5 text-xs font-bold text-white disabled:cursor-wait disabled:opacity-60"><Gift className="size-4" aria-hidden="true" />{starting ? tx("Opening checkout…") : tx("Continue to secure checkout")}<ArrowUpRight className="size-3.5" aria-hidden="true" /></button>
      </> : <p className="mt-3 text-xs text-[#718174]">{tx("No Boost packages are available right now.")}</p>}
    </> : <p className="mt-2 text-xs leading-5 text-[#718174]">{tx("Paid top-ups are not available yet. Earn credits through verified partner activity and referrals.")}</p>}
  </section>;
}
