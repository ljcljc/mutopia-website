import { uiText } from "@/i18n/language";
import { useCallback, useEffect, useRef, useState } from "react";
import { useHistoryPage } from "@/hooks/useHistoryPage";
import { getPartnerBoostBalance, getPartnerOffers, type PartnerBoostBalanceOut, type PartnerOffersOut } from "@/lib/api";

// Keep the capabilities from the first page when loading older offers.
// Existing servers return neither field and should receive no new requests.
export function usePartnerOffers(
  partnerId: number | undefined,
  setBoost: (balance: PartnerBoostBalanceOut) => void,
  setError: (message: string) => void,
) {
  const current = useRef(0);
  const activePartner = useRef(partnerId);
  useEffect(() => {
    activePartner.current = partnerId;
    return () => {
      current.current += 1;
      activePartner.current = undefined;
    };
  }, [partnerId]);
  const { page, replace, setItems: setOffers, more: olderOffers } = useHistoryPage(getPartnerOffers, "offers");
  const [couponTools, setCouponTools] = useState({ canCheckStatus: false, canViewHistory: false });
  const replaceOffers = useCallback((result: PartnerOffersOut) => {
    current.current += 1;
    replace(result);
    setCouponTools({
      canCheckStatus: result.claim_status_available === true,
      canViewHistory: result.redemption_history_available === true,
    });
  }, [replace]);

  const refreshRedemptionMetrics = async () => {
    if (!partnerId || partnerId !== activePartner.current) return;
    const ticket = ++current.current;
    try {
      const [updatedOffers, updatedBoost] = await Promise.all([getPartnerOffers(), getPartnerBoostBalance()]);
      if (ticket !== current.current) return;
      replaceOffers(updatedOffers);
      setBoost(updatedBoost);
    } catch {
      if (ticket === current.current) setError(uiText("The coupon was used. Refresh this page to update your totals."));
    }
  };

  return { refreshRedemptionMetrics, offers: page.items, setOffers, replaceOffers, olderOffers, couponTools };
}
