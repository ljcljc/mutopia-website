import { useSiteText } from "@/i18n/language";
import { useEffect, useMemo, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { OrangeButton, AccordionChevron } from "@/components/common";
import { Icon } from "@/components/common/Icon";
import { useAccountStore } from "../accountStore";
import { bindInvitation } from "@/lib/api";
import type { CouponOut } from "@/lib/api";

/** 邀请码校验：非空、8 位、仅数字与大写字母 */
function isValidPromoCode(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length === 8 && /^[A-Z0-9]{8}$/.test(trimmed);
}

function CreditRow({
  title,
  amount,
  subtitle,
  statusText,
  statusColor,
  dotColor,
  faded,
  showStatusIcon,
  count,
  isPending,
}: {
  title: string;
  amount: string;
  subtitle: string;
  statusText: string;
  statusColor: string;
  dotColor: string;
  faded?: boolean;
  showStatusIcon?: boolean;
  count?: number;
  /** 仅 pending 时金额为 #8B6357 */
  isPending?: boolean;
}) {
  const tx = useSiteText();
  const isCountXAmount = count != null && count > 1;
  const amountColor = isPending ? "text-[#8B6357]" : "text-[#DE6A07]";
  return (
    <div
      className={`flex justify-between rounded-xl border border-[#E5E7EB] p-4 ${
        faded ? "bg-[#F3F4F6]" : "bg-white"
      }`}
    >
      <div>
        <p className="font-comfortaa font-medium text-[14px] leading-[21px] text-[#8B6357]">
          {tx(title)}
        </p>
        <div className="mt-1 flex items-center gap-1.5">
          <span className={`text-[12.5px] leading-[17.5px] font-bold font-comfortaa ${statusColor}`}>
            {tx(statusText)}
          </span>
          {showStatusIcon ? <Icon name="alert-info" className={`size-3 ${dotColor.replace('bg-', 'text-')}`} /> : null}
        </div>
      </div>
      <div className="flex justify-start text-right">
        <p className={`font-comfortaa font-bold text-[24px] leading-[21px] ${amountColor}`}>
          {isCountXAmount ? (
            <>
              <span className={`font-comfortaa font-medium text-[14px] leading-[21px] ${amountColor}`}>{count} x </span>
              {amount}
            </>
          ) : (
            amount
          )}
        </p>
        <p className="font-comfortaa font-medium text-[14px] leading-[21px] text-[#8B6357]">
          {tx(subtitle)}
        </p>
      </div>
    </div>
  );
}

/** 与 Cash credit 条目一致：状态、图标、数量 x 金额、faded；仅 pending 时金额 #8B6357 */
function SpecialOfferCard({
  title,
  subtitle,
  amount,
  statusText,
  statusColor,
  dotColor,
  faded,
  showStatusIcon,
  count,
  isPending,
}: {
  title: string;
  subtitle: string;
  amount: string;
  statusText: string;
  statusColor: string;
  dotColor: string;
  faded?: boolean;
  showStatusIcon?: boolean;
  count?: number;
  isPending?: boolean;
}) {
  const tx = useSiteText();
  const isCountXAmount = count != null && count > 1;
  const amountColor = isPending ? "text-[#8B6357]" : "text-[#DE6A07]";
  return (
    <div
      className={`flex justify-between rounded-xl border border-[#E5E7EB] p-4 ${
        faded ? "bg-[#F3F4F6]" : "bg-white"
      }`}
    >
      <div>
        <p className="font-comfortaa font-medium text-[14px] leading-[21px] text-[#8B6357]">
          {tx(title)}
        </p>
        <div className="mt-1 flex items-center gap-1.5">
          <span className={`text-[12.5px] leading-[17.5px] font-bold font-comfortaa ${statusColor}`}>
            {tx(statusText)}
          </span>
          {showStatusIcon ? <Icon name="alert-info" className={`size-3 ${dotColor.replace('bg-', 'text-')}`} /> : null}
        </div>
      </div>
      <div className="flex justify-start text-right">
        <p className={`font-comfortaa font-bold text-[24px] leading-[21px] ${amountColor}`}>
          {isCountXAmount ? (
            <>
              <span className={`font-comfortaa font-medium text-[14px] leading-[21px] ${amountColor}`}>{count} x </span>
              {amount}
            </>
          ) : (
            amount
          )}
        </p>
        <p className="font-comfortaa font-medium text-[14px] leading-[21px] text-[#8B6357]">
          {tx(subtitle)}
        </p>
      </div>
    </div>
  );
}

// 格式化金额
function formatAmount(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === "") return "$0";
  if (typeof value === "number") return `$${value.toFixed(2)}`;
  const trimmed = String(value).trim();
  return trimmed.startsWith("$") ? trimmed : `$${trimmed}`;
}

// 格式化日期
function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return "";
  try {
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}.${month}.${day}`;
  } catch {
    return dateString;
  }
}

// 判断优惠券状态（正常有效时不显示 icon）
function getCouponStatus(coupon: CouponOut): {
  statusText: string;
  statusColor: string;
  dotColor: string;
  faded: boolean;
  showStatusIcon: boolean;
  isPending: boolean;
} {
  const statusLower = coupon.status?.toLowerCase() ?? "";
  const totalCount = coupon.count ?? 1;
  const activeCount = coupon.active_count ?? (statusLower === "active" ? totalCount : 0);
  const lockedCount = coupon.locked_count ?? (statusLower === "locked" || statusLower === "pending" ? totalCount : 0);
  const now = new Date();
  const expiresAt = coupon.expires_at ? new Date(coupon.expires_at) : null;

  if (totalCount > 1 && activeCount > 0 && lockedCount > 0) {
    return {
      statusText: `${activeCount} active, ${lockedCount} pending`,
      statusColor: "text-[#4A5565]",
      dotColor: "text-[#2374FF]",
      faded: false,
      showStatusIcon: true,
      isPending: false,
    };
  }
  
  // 已过期（优先检查 status，然后检查 expires_at）
  if (statusLower === "expired" || statusLower === "used" || (expiresAt && expiresAt < now)) {
    return {
      statusText: expiresAt ? `Expired at ${formatDate(coupon.expires_at)}` : "Expired",
      statusColor: "text-[#DE6A07]",
      dotColor: "text-[#DE1507]",
      faded: false,
      showStatusIcon: true,
      isPending: false,
    };
  }
  
  // 待激活（Pending 状态：文字与金额 #8B6357，参考 Figma node-id=2509-25554）
  if (statusLower === "pending" || statusLower === "locked") {
    return {
      statusText: "Pending",
      statusColor: "text-[#8B6357]",
      dotColor: "text-[#2374FF]",
      faded: true,
      showStatusIcon: true,
      isPending: true,
    };
  }
  
  // 有效（有过期日期）：剩余不足 30 天显示 "Expires at xxx" + 红色 icon，否则 "Valid until xxx" 不显示 icon
  if (expiresAt) {
    const msPerDay = 24 * 60 * 60 * 1000;
    const daysLeft = Math.ceil((expiresAt.getTime() - now.getTime()) / msPerDay);
    const lessThan30Days = daysLeft < 30;
    return {
      statusText: lessThan30Days ? `Expires at ${formatDate(coupon.expires_at)}` : `Valid until ${formatDate(coupon.expires_at)}`,
      statusColor: lessThan30Days ? "text-[#DE6A07]" : "text-[#4A5565]",
      dotColor: lessThan30Days ? "text-[#DE1507]" : "text-[#2374FF]",
      faded: false,
      showStatusIcon: lessThan30Days,
      isPending: false,
    };
  }
  
  // 默认（active 状态且无过期日期）：不显示 icon
  return {
    statusText: "Active",
    statusColor: "text-[#4A5565]",
    dotColor: "text-[#2374FF]",
    faded: false,
    showStatusIcon: false,
    isPending: false,
  };
}

function shouldSplitMixedStatusCoupon(coupon: CouponOut): boolean {
  const totalCount = coupon.count ?? 1;
  const statusLower = coupon.status?.toLowerCase() ?? "";
  const activeCount = coupon.active_count ?? (statusLower === "active" ? totalCount : 0);
  const lockedCount = coupon.locked_count ?? (statusLower === "locked" || statusLower === "pending" ? totalCount : 0);

  return activeCount > 0 && lockedCount > 0;
}

function splitCouponByStatus(coupon: CouponOut, title: string, subtitle: string) {
  const amount = formatAmount(coupon.amount);
  const totalCount = coupon.count ?? 1;
  const statusLower = coupon.status?.toLowerCase() ?? "";
  const activeCount = coupon.active_count ?? (statusLower === "active" ? totalCount : 0);
  const lockedCount = coupon.locked_count ?? (statusLower === "locked" || statusLower === "pending" ? totalCount : 0);

  const buildCredit = (sourceCoupon: CouponOut, count?: number) => {
    const status = getCouponStatus(sourceCoupon);
    return {
      title,
      amount,
      subtitle,
      statusText: status.statusText,
      statusColor: status.statusColor,
      dotColor: status.dotColor,
      faded: status.faded,
      showStatusIcon: status.showStatusIcon,
      count: count != null && count > 0 ? count : undefined,
      isPending: status.isPending,
    };
  };

  if (!shouldSplitMixedStatusCoupon(coupon)) {
    return [buildCredit(coupon, coupon.count)];
  }

  const splitCredits = [];

  if (activeCount > 0) {
    splitCredits.push(
      buildCredit(
        {
          ...coupon,
          status: "active",
          count: activeCount,
          active_count: activeCount,
          locked_count: 0,
        },
        activeCount
      )
    );
  }

  if (lockedCount > 0) {
    splitCredits.push(
      buildCredit(
        {
          ...coupon,
          status: "pending",
          count: lockedCount,
          active_count: 0,
          locked_count: lockedCount,
        },
        lockedCount
      )
    );
  }

  return splitCredits;
}

export default function DashboardMyCreditCard() {
  const tx = useSiteText();
  const navigate = useNavigate();
  const { cashCoupons, specialCoupons, isLoadingCashCoupons, isLoadingSpecialCoupons, fetchCashCoupons, fetchSpecialCoupons } = useAccountStore();
  const [showAllCashCredits, setShowAllCashCredits] = useState(false);
  const [showAllSpecialOffers, setShowAllSpecialOffers] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoError, setPromoError] = useState<string | null>(null);
  const [isBinding, setIsBinding] = useState(false);
  const hasFetchedCashRef = useRef(false);
  const hasFetchedSpecialRef = useRef(false);

  const normalizedPromo = promoCode.trim().toUpperCase();
  const canApplyPromo = isValidPromoCode(normalizedPromo) && !isBinding;

  const handleApplyPromo = async () => {
    if (!canApplyPromo) return;
    setPromoError(null);
    setIsBinding(true);
    try {
      await bindInvitation({ invite_code: normalizedPromo });
      setPromoCode("");
      await Promise.all([fetchCashCoupons(), fetchSpecialCoupons()]);
    } catch (err) {
      const message = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Failed to apply code";
      setPromoError(message);
    } finally {
      setIsBinding(false);
    }
  };

  // 加载 Cash credit 优惠券
  useEffect(() => {
    if (!hasFetchedCashRef.current) {
      hasFetchedCashRef.current = true;
      fetchCashCoupons().catch((error) => {
        console.error("Error fetching cash coupons:", error);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 加载 Special offer 优惠券
  useEffect(() => {
    if (!hasFetchedSpecialRef.current) {
      hasFetchedSpecialRef.current = true;
      fetchSpecialCoupons().catch((error) => {
        console.error("Error fetching special coupons:", error);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 转换 Cash credit 数据
  const cashCredits = useMemo(() => {
    return cashCoupons.flatMap((coupon) => {
      const title = coupon.template_name || coupon.type || "Cash credit";
      return splitCouponByStatus(coupon, title, "");
    });
  }, [cashCoupons]);

  // 转换 Special offer 数据（与 Cash credit 一致：使用 getCouponStatus）
  const specialOffers = useMemo(() => {
    return specialCoupons.flatMap((coupon) => {
      const title = coupon.template_name || coupon.type || "Special offer";
      const subtitle = coupon.notes || "";
      return splitCouponByStatus(coupon, title, subtitle);
    });
  }, [specialCoupons]);

  const cashCreditsToShow = showAllCashCredits ? cashCredits : cashCredits.slice(0, 2);
  const specialOffersToShow = showAllSpecialOffers ? specialOffers : specialOffers.slice(0, 2);
  const shouldShowCashToggle = cashCredits.length > 2;
  const shouldShowSpecialOfferToggle = specialOffers.length > 2;

  return (
    <div className="rounded-xl bg-white p-5 shadow-[0px_8px_12px_0px_rgba(0,0,0,0.1)]">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-comfortaa font-medium text-[16px] leading-[24px] text-[#4A3C2A]">
          {tx("My credit")}
        </p>
        <OrangeButton
          type="button"
          variant="outline"
          size="medium"
          onClick={() => navigate("/booking")}
          className="w-full self-start sm:w-auto sm:self-auto"
        >
          <span className="flex items-center gap-1">
            {tx("Book with credit")}
            <Icon name="button-arrow" className="size-4 text-[#DE6A07]" />
          </span>
        </OrangeButton>
      </div>

      <div className="mb-5">
        <p className="font-comfortaa font-normal text-[14px] leading-[22.5px] text-[#4A5565] mb-[6px]">
          {tx("Add promo code")}
        </p>
        <div className="flex items-center gap-5">
          <input
            className="w-[215px] rounded-[10px] border border-[#E5E7EB] px-2.5 py-1.5 font-comfortaa text-[12.25px] leading-[17.5px] text-[#4A5565] placeholder:text-[#9CA3AF]"
            placeholder={tx("Enter your code")}
            value={promoCode}
            maxLength={8}
            onChange={(e) => {
              const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
              setPromoCode(v);
              if (promoError) setPromoError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && canApplyPromo && handleApplyPromo()}
            aria-invalid={promoCode.length > 0 && !isValidPromoCode(normalizedPromo)}
            aria-describedby={promoError ? "promo-error" : undefined}
          />
          <OrangeButton
            type="button"
            size="compact"
            className="px-4"
            disabled={!canApplyPromo}
            loading={isBinding}
            onClick={handleApplyPromo}
          >
            {tx("Apply")}
          </OrangeButton>
        </div>
        {promoError ? (
          <p id="promo-error" className="mt-1.5 text-[12px] text-[#DE1507] font-comfortaa">
            {promoError}
          </p>
        ) : promoCode.length > 0 && !isValidPromoCode(normalizedPromo) ? (
          <p className="mt-1.5 text-[12px] text-[#4A5565] font-comfortaa">
            {tx("Code must be 8 characters, letters and numbers only.")}
          </p>
        ) : null}
      </div>

      <div className="mb-3">
        <p className="mb-3 font-comfortaa text-[14px] font-bold leading-[20px] text-[#DE6A07]">
          {tx("Cash credit")}
        </p>
        {isLoadingCashCoupons && cashCredits.length === 0 ? (
          <div className="text-[#4A3C2A] text-sm py-4">{tx("Loading cash credits...")}</div>
        ) : cashCredits.length === 0 ? (
          <div className="text-[#4A3C2A] text-sm py-4">{tx("No cash credits available.")}</div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {cashCreditsToShow.map((credit, index) => (
              <CreditRow
                key={`cash-${index}-${credit.title}-${credit.amount}`}
                title={credit.title}
                amount={credit.amount}
                subtitle={credit.subtitle}
                statusText={credit.statusText}
                statusColor={credit.statusColor}
                dotColor={credit.dotColor}
                faded={credit.faded}
                showStatusIcon={credit.showStatusIcon}
                count={credit.count}
                isPending={credit.isPending}
              />
            ))}
          </div>
        )}
      </div>

      {shouldShowCashToggle ? (
        <button
          type="button"
          onClick={() => setShowAllCashCredits((value) => !value)}
          className="mb-5 flex w-full items-center justify-center gap-1.5 font-comfortaa text-[12px] font-bold leading-[17.5px] text-[#8B6357]"
        >
          <AccordionChevron
            open={showAllCashCredits}
            className="size-[16px] text-[#8B6357]"
          />
          {showAllCashCredits ? tx("Show less cash credits") : tx("Show all cash credits")}
        </button>
      ) : null}

      <div>
        <p className="mb-3 font-comfortaa text-[14px] font-bold leading-[20px] text-[#DE6A07]">
          {tx("Special offer")}
        </p>
        {isLoadingSpecialCoupons && specialOffers.length === 0 ? (
          <div className="text-[#4A3C2A] text-sm py-4">{tx("Loading special offers...")}</div>
        ) : specialOffers.length === 0 ? (
          <div className="text-[#4A3C2A] text-sm py-4">{tx("No special offers available.")}</div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {specialOffersToShow.map((offer, index) => (
              <SpecialOfferCard
                key={`special-${index}-${offer.title}-${offer.amount}`}
                title={offer.title}
                subtitle={offer.subtitle}
                amount={offer.amount}
                statusText={offer.statusText}
                statusColor={offer.statusColor}
                dotColor={offer.dotColor}
                faded={offer.faded}
                showStatusIcon={offer.showStatusIcon}
                count={offer.count}
                isPending={offer.isPending}
              />
            ))}
          </div>
        )}
      </div>

      {shouldShowSpecialOfferToggle ? (
        <button
          type="button"
          onClick={() => setShowAllSpecialOffers((value) => !value)}
          className="mt-5 flex w-full items-center justify-center gap-1.5 font-comfortaa text-[12px] font-bold leading-[17.5px] text-[#8B6357]"
        >
          <AccordionChevron
            open={showAllSpecialOffers}
            className="size-[16px] text-[#8B6357]"
          />
          {showAllSpecialOffers ? tx("Show less special offers") : tx("Show all special offers")}
        </button>
      ) : null}
    </div>
  );
}
