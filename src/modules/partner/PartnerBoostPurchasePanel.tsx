import { siteLocale, useSiteText } from "@/i18n/language";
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

function packagePrice(price: string) {
  const amount = Number(price);
  return siteLocale() === "fr-CA"
    ? amount.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $ CA"
    : "C$" + amount.toFixed(2);
}

function Checkout({ account, balance, onPaid }: Props & { account: string }) {
  const tx = useSiteText();
  const [searchParams, setSearchParams] = useSearchParams();
  const [packId, setPackId] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [pausedCatalog, setPausedCatalog] = useState<PartnerBoostBalanceOut | null>(null);
  const paused = !!balance && pausedCatalog === balance;
  const [cleanupWarning, setCleanupWarning] = useState("");
  const [retry, setRetry] = useState(0);
  const [pendingExit, setPendingExit] = useState<{ id: number; pack: number; credits: number } | null>(null);
  const [error, setError] = useState("");
  // Keep the message key or confirmed credit count until render. A language
  // change must not restart receipt checks or trigger another wallet refresh.
  const [notice, setNotice] = useState<string | { credits: number }>("");
  const onPaidRef = useRef(onPaid);
  const busy = useRef(false);
  const changedPurchase = useRef<number | null>(null);
  const latestBalance = useRef(balance);
  useLayoutEffect(() => { latestBalance.current = balance; }, [balance]);
  const mounted = useRef(false);
  const returnedId = Number(searchParams.get("boost_purchase"));
  const purchaseId = Number.isSafeInteger(returnedId) && returnedId > 0 ? returnedId : null;
  const wasCancelled = searchParams.get("boost_cancelled") === "1";
  // Browser history can change the receipt without remounting the wallet.
  // An earlier checkout must not navigate away from the newly selected receipt.
  const flow = useRef(0);
  const viewingReceipt = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (purchaseId) {
      flow.current += 1;
      viewingReceipt.current = purchaseId;
    } else if (viewingReceipt.current) {
      flow.current += 1;
      viewingReceipt.current = null;
      setChecking(false);
      setPendingExit(null);
      setNotice("");
      setError("");
    }
  }, [purchaseId, wasCancelled]);

  const packs = balance?.packs ?? [];
  const resume = wasCancelled && pendingExit && pendingExit.id === purchaseId && balance?.checkout_enabled && !paused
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
      setNotice("You left checkout. Choose the same package to resume it.");
      const next = new URLSearchParams(searchParams);
      next.delete("boost_cancelled");
      setSearchParams(next, { replace: true });
    }
  }, [wasCancelled, purchaseId, searchParams, setSearchParams]);

  // Both payment and cancellation returns can be suspended mid-request.
  // Pause polling and discard stale replies until this receipt is visible again.
  const suspended = useRef(false);
  useEffect(() => {
    // A terminal receipt with blocked storage only needs an explicit cleanup retry.
    if (!purchaseId || cleanupWarning) return;
    const leave = () => {
      if (suspended.current || !viewingReceipt.current) return;
      suspended.current = true;
      flow.current += 1;
      setPendingExit(null);
      setChecking(true);
    };
    const resume = () => {
      if (!suspended.current || document.hidden) return;
      suspended.current = false;
      if (viewingReceipt.current && current()) setRetry(value => value + 1);
    };
    const visibility = () => document.hidden ? leave() : resume();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", resume);
    visibility();
    return () => {
      suspended.current = false;
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", resume);
    };
  }, [current, purchaseId, cleanupWarning]);

  useEffect(() => {
    if (!purchaseId || !current() || suspended.current) return;
    const receiptFlow = flow.current;
    let active = true;
    let timer: number | undefined;
    const refreshBalance = async () => {
      try {
        await onPaidRef.current();
      } catch {
        if (current() && receiptFlow === flow.current) setError("Payment confirmed. Refresh the page to update your balance.");
      }
    };

    const clearReturnParameter = () => {
      // Keep the confirmed result when we remove our own return parameters.
      viewingReceipt.current = null;
      const next = new URLSearchParams(searchParams);
      next.delete("boost_purchase");
      next.delete("boost_cancelled");
      setSearchParams(next, { replace: true });
    };
    setError("");
    setPendingExit(null);
    setChecking(true);
    setCleanupWarning("");
    setNotice("Checking your Stripe payment…");
    const checkPurchase = async (attempt: number) => {
      if (!active || !current() || receiptFlow !== flow.current) return;
      try {
        const purchase = await getPartnerBoostPurchase(purchaseId);
        if (!active || !current() || receiptFlow !== flow.current) return;
        if (purchase.id !== purchaseId ||
            (purchase.package_matches !== undefined && typeof purchase.package_matches !== "boolean") ||
            !["paid", "pending", "review", "expired", "failed"].includes(purchase.status) ||
            (purchase.status === "paid" && (!Number.isSafeInteger(purchase.credits) || purchase.credits <= 0))) {
          // Keep the return link and original attempt intact until a read can verify them.
          throw new Error("Could not verify this purchase.");
        }
        if (["paid", "expired", "failed"].includes(purchase.status)) {
          // The server has already verified this receipt. If the tab cannot
          // forget its old key, allow reads only until cleanup succeeds.
          let cleared = false;
          try {
            cleared = finishCheckout(account, purchaseId);
            if (!cleared) setCleanupWarning("This payment needs review. Please contact support before paying again.");
          } catch {
            setCleanupWarning("Your browser couldn’t clear this checkout. Allow site storage, then check payment status again.");
          }
          setChecking(false);
          if (cleared) clearReturnParameter();
          if (purchase.status === "paid") {
            setNotice({ credits: purchase.credits });
            await refreshBalance();
          } else {
            setNotice("");
            setError("This checkout closed. Check your payment activity before starting a new purchase.");
          }
          return;
        }
        if (wasCancelled && purchase.status === "pending") {
          const saved = savedCheckout(account, purchaseId);
          // A package can keep the same credits but change price. This read
          // may be refreshed. A previously rejected resume stays read-only.
          if (changedPurchase.current === purchaseId || saved?.statusOnly || purchase.package_matches === false) {
            setChecking(false);
            setNotice("The original checkout no longer matches this package. Do not pay from an old link. Check your balance or try again after it expires.");
            return;
          }
          if (saved && Number.isSafeInteger(purchase.credits) && purchase.credits > 0) {
            setPendingExit({ id: purchaseId, pack: saved.pack, credits: purchase.credits });
          }
          setChecking(false);
          setNotice("No payment has been confirmed. Check the original purchase before paying again.");
          return;
        }
        if (purchase.status === "review" || attempt >= 8) {
          setChecking(false);
          setNotice(purchase.status === "review"
            ? "This payment needs review. Please contact support before paying again."
            : "Your payment is still processing. Check again before starting another purchase.");
          return;
        }
        timer = window.setTimeout(() => void checkPurchase(attempt + 1), 1500);
      } catch (failure) {
        if (!active || !current() || receiptFlow !== flow.current) return;
        setChecking(false);
        setNotice("");
        if (failure instanceof HttpError && failure.status === 404) {
          // A return URL from a different account must not block this account's panel.
          clearReturnParameter();
          setError("This checkout is unavailable for the current account.");
          return;
        }
        setError("Could not verify this payment. Check its status before trying again.");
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
    if (!selected || paused || busy.current || suspended.current || !current() || !balance?.checkout_enabled || checking || (purchaseId && !resume)) return;
    const pack = packs.find(item => item.id === selected);
    if (!pack || pack.currency !== "CAD") {
      setError("Checkout changed. Review the current package before continuing.");
      return;
    }
    const terms = { price: pack.price, credits: pack.credits, ...(purchaseId ? { resumePurchaseId: purchaseId } : {}) };
    const checkoutFlow = ++flow.current;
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
        setError("The original checkout is unavailable in this tab. Check payment status instead.");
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
      if (!current() || checkoutFlow !== flow.current) return;
      recordCheckout(account, selected, key, result.purchase_id);
      // A resumed checkout can already be paid. Let the account-scoped receipt
      // confirm the wallet credit before clearing this attempt or refreshing.
      if (result.status === "pending" && result.url) {
        // The catalog can refresh after the server checks it but before this reply arrives.
        const latest = latestBalance.current;
        const shown = latest?.packs.find(item => item.id === selected);
        if (!latest?.checkout_enabled || !shown || shown.currency !== "CAD" ||
            shown.price !== terms.price || shown.credits !== terms.credits) {
          setError("Checkout changed. Review the current package before continuing.");
          return;
        }
        window.location.assign(result.url);
      } else {
        trackPurchase(result.purchase_id);
      }
    } catch (purchaseError) {
      if (!current()) return;
      // A delayed rejection can still restrict this same receipt after a
      // return. Never apply a stale link or a failure to a different order.
      if (purchaseId && viewingReceipt.current === purchaseId && purchaseError instanceof HttpError && purchaseError.status === 409) {
        const conflict = purchaseError.data as { code?: string; purchase_id?: number } | undefined;
        if (conflict?.code === "boost_pack_changed" && conflict.purchase_id === purchaseId) {
          // Checking a pending receipt again cannot make a rejected package valid.
          changedPurchase.current = purchaseId;
          restrictCheckout(account, selected, purchaseId);
          setPendingExit(null);
          setNotice("");
          setError("The original checkout no longer matches this package. Do not pay from an old link. Check your balance or try again after it expires.");
          return;
        }
      }
      if (checkoutFlow !== flow.current) return;
      // Hide stale controls for this wallet snapshot only. A generic 503 may
      // just be an interrupted lookup and must remain retryable with the same key.
      if (purchaseError instanceof HttpError && purchaseError.status === 503) {
        const code = (purchaseError.data as { code?: string } | null)?.code;
        if (code === "boost_checkout_disabled" ||
            (!code && purchaseError.message === "Paid Boost top-ups are not enabled for this environment.")) {
          setPausedCatalog(balance);
          return;
        }
      }
      setError(purchaseError instanceof Error ? purchaseError.message : "Could not start Stripe checkout.");
    } finally {
      busy.current = false;
      if (current()) setStarting(false);
    }
  };

  return <section className="rounded-xl border border-[#D8E8D9] bg-[#FBFDFB] p-4" aria-labelledby="boost-purchase-title">
    <h3 id="boost-purchase-title" className="flex items-center gap-2 font-comfortaa text-sm font-bold text-[#315B42]"><CreditCard className="size-4" aria-hidden="true" />{tx("Add Boost Credits")}</h3>
    {notice && <p role="status" className="mt-3 rounded-lg bg-[#F1F8F1] px-3 py-2 text-xs leading-5 text-[#416B4A]">
      {typeof notice === "string" ? tx(notice) :
        tx("{0} Boost Credits were added to your balance.", notice.credits.toLocaleString(siteLocale()))}
    </p>}
    {error && <p role="alert" className="mt-3 rounded-lg bg-[#FFF5F1] px-3 py-2 text-xs leading-5 text-[#9B4E35]">{tx(error)}</p>}
    {paused && <p role="alert" className="mt-3 rounded-lg bg-[#FFF5F1] px-3 py-2 text-xs leading-5 text-[#9B4E35]">
      {tx("Top-ups are paused. Refresh the page to check availability. You can still check earlier purchases.")}
    </p>}
    {purchaseId && cleanupWarning && (
      <p role="status" className="mt-3 text-xs leading-5 text-[#5F5264]">
        {tx(cleanupWarning)}
      </p>
    )}
    {purchaseId ? (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {resume && <button type="button" disabled={starting || checking} onClick={() => void beginPurchase()}
          className="min-h-11 rounded-lg bg-[#3F7652] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {starting ? tx("Opening checkout…") : tx("Resume checkout")}
        </button>}
        <button type="button" className="min-h-11 text-sm font-semibold text-[#315B42] underline"
          disabled={checking || starting} onClick={() => setRetry(value => value + 1)}>{tx("Check payment status")}</button>
      </div>
    ) : paused ? null : balance?.checkout_enabled ? <>
      <p className="mt-2 text-xs leading-5 text-[#718174]">{tx("Choose a package. Applicable tax is calculated by Stripe at checkout.")}</p>
      {packs.length ? <>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">{packs.map((pack) => <button key={pack.id} type="button" disabled={starting} onClick={() => { setPackId(pack.id); setError(""); setNotice(""); }} aria-pressed={selected === pack.id} className={`rounded-lg border p-3 text-left transition-colors ${selected === pack.id ? "border-[#6E9A74] bg-[#F1F8F1]" : "border-[#E1EAE1] bg-white hover:border-[#A9C8AD]"}`}><span className="block text-xs font-bold text-[#315B42]">{pack.name}</span><span className="mt-1 block text-sm font-semibold text-[#526B57]">{pack.credits === 1 ? tx("1 credit") : tx("{0} credits", pack.credits.toLocaleString(siteLocale()))}</span><span className="mt-1 block text-xs text-[#718174]">{packagePrice(pack.price)}</span></button>)}</div>
        <button type="button" disabled={starting || !selected} onClick={() => void beginPurchase()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-3 py-2.5 text-xs font-bold text-white disabled:cursor-wait disabled:opacity-60"><Gift className="size-4" aria-hidden="true" />{starting ? tx("Opening checkout…") : tx("Continue to secure checkout")}<ArrowUpRight className="size-3.5" aria-hidden="true" /></button>
      </> : <p className="mt-3 text-xs text-[#718174]">{tx("No Boost packages are available right now.")}</p>}
    </> : <p className="mt-2 text-xs leading-5 text-[#718174]">{tx("Paid top-ups are not available yet. Earn credits through verified partner activity and referrals.")}</p>}
  </section>;
}
