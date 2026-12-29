import { useLayoutEffect, useRef } from "react";
import { recordLocalOfferReach } from "@/lib/api";

// The server owns audience checks, the 30-day window and the credit ledger.
// The browser only reports a card visible at least halfway for one continuous second.
export function useOfferReach(
  offerId: number | undefined, petId: number | undefined, enabled: boolean, updatedAt?: string,
  promoted?: boolean, onSponsored?: (id: number, revision: string) => void,
) {
  const element = useRef<HTMLElement | null>(null);
  const reported = useRef<string | null>(null);

  useLayoutEffect(() => {
    // A new revision needs its own continuous second of visibility.
    if (!updatedAt || typeof promoted !== "boolean") return;
    const revision = JSON.stringify([offerId, updatedAt, promoted]);
    const card = element.current;
    if (!enabled || !offerId || reported.current === revision || !card || typeof IntersectionObserver === "undefined") return;

    let observer: IntersectionObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const readable = () => !document.hidden && document.visibilityState === "visible" &&
      card.isConnected && !card.closest('[hidden], [inert], [aria-hidden="true"], details:not([open])');

    function cancel() {
      clearTimeout(timer);
      timer = undefined;
    }

    function pause() {
      cancel();
      observer?.disconnect();
      observer = null;
    }

    const resume = () => {
      if (observer || document.hidden || reported.current === revision) return;
      const current = new IntersectionObserver(entries => {
        // A disconnected observer can still have a queued callback.
        if (current !== observer) return;
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < 0.5 || !readable()) {
            cancel();
          } else if (timer === undefined) {
            timer = setTimeout(() => {
              timer = undefined;
              if (current !== observer || !readable()) return;
              // A threshold change may be queued for the next observer callback.
              const pending = current.takeRecords();
              if (pending.some(item => !item.isIntersecting || item.intersectionRatio < 0.5)) {
                pause();
                resume();
                return;
              }
              reported.current = revision;
              pause();
              void recordLocalOfferReach(offerId, petId, updatedAt, promoted).then(receipt => {
                // Only a verified paid debit (or its recovery) identifies a sponsor.
                if (!promoted || receipt.sponsored !== true) return;
                const paid = receipt.counted === true && receipt.charged_credit === true;
                const replay = receipt.counted === false && receipt.reason === "seen_within_30_days";
                if (paid || replay) onSponsored?.(offerId, updatedAt);
              }).catch(() => undefined);
            }, 1000);
          }
        }
      }, { threshold: [0.5] });
      observer = current;
      current.observe(card);
    };

    function visibilityChanged() {
      if (document.hidden) pause();
      else resume();
    }
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", resume);
    resume();
    return () => {
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", resume);
      pause();
    };
  }, [offerId, petId, enabled, updatedAt, promoted, onSponsored]);
  return element;
}
