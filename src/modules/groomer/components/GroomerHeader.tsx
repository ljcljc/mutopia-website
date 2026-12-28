import { useSiteText } from "@/i18n/language";
import { LanguagePicker } from "@/i18n/LanguagePicker";
import { useState } from "react";
import { Icon } from "@/components/common/Icon";
import { useAuthStore } from "@/components/auth/authStore";
import BaseAccountHeaderShell from "@/components/layout/BaseAccountHeaderShell";
import AccountDropdown from "@/components/layout/AccountDropdown";
import NotificationsPopover from "@/components/layout/NotificationsPopover";

function getPartnerDisplayName(firstName?: string | null, lastName?: string | null, email?: string | null) {
  return [firstName, lastName].filter(Boolean).join(" ").trim() || email?.split("@")[0] || "Partner";
}

function PartnerLogo({ name }: { name: string }) {
  const tx = useSiteText();
  return (
    <div className="flex items-center gap-[10px]">
      <Icon name="logo-mark" className="h-[36.84px] w-[35px] text-[#633479]" aria-hidden="true" />
      <div className="hidden sm:block max-w-48 truncate">
        <p className="font-comfortaa text-[14px] font-bold leading-[17.5px] text-[#633479]">{tx("Mutopia Partner")}</p>
        <p className="font-comfortaa text-[10px] font-normal leading-[15px] text-[#633479]">{name}</p>
      </div>
    </div>
  );
}

function TodayBadge() {
  const tx = useSiteText();
  const [isAmountVisible, setIsAmountVisible] = useState(false);

  return (
    <div className="flex h-8 min-w-0 sm:min-w-[122px] whitespace-nowrap items-center justify-center gap-2 rounded-[12px] bg-[#633479] px-2">
      <span className="font-comfortaa text-[12px] font-bold leading-4 text-white">
        {tx("Today $") + " "}{isAmountVisible ? "0.00" : "***"}
      </span>
      <button
        type="button"
        onClick={() => setIsAmountVisible((current) => !current)}
        className="flex items-center justify-center text-white"
        aria-label={isAmountVisible ? tx("Hide today's earnings amount") : tx("Show today's earnings amount")}
      >
        <Icon
          name={isAmountVisible ? "eye-visible" : "eye-invisible"}
          className="size-4 text-white"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

export default function GroomerHeader() {
  const userInfo = useAuthStore((state) => state.userInfo);
  const user = useAuthStore((state) => state.user);
  const partnerName = getPartnerDisplayName(
    userInfo?.first_name,
    userInfo?.last_name,
    userInfo?.email ?? user?.email ?? null
  );

  return (
    <BaseAccountHeaderShell
      wrapperClassName="pb-px shadow-[0px_10px_15px_rgba(0,0,0,0.1),0px_4px_6px_rgba(0,0,0,0.1)]"
      containerClassName="flex h-[63px] items-center justify-between relative shrink-0 w-full px-2 sm:px-8 md:px-12 lg:px-[57.5px] xl:px-[80px] 2xl:px-[120px]"
    >
      <PartnerLogo name={partnerName} />
      <div className="flex items-center gap-1 sm:gap-2">
        <LanguagePicker />
        <TodayBadge />
        <div className="hidden lg:block">
          <AccountDropdown
            userInfo={userInfo ?? undefined}
            fallbackName={partnerName}
            mode="groomer"
          />
        </div>
        <NotificationsPopover
          scope="groomer"
          navigateTo="/groomer/notifications"
          triggerClassName="size-6"
          iconClassName="text-[#633479]"
        />
      </div>
    </BaseAccountHeaderShell>
  );
}
