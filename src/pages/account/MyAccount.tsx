import { DigestSettings } from "@/components/account/DigestSettings";
import { useEffect, useRef } from "react";
import { useAccountStore } from "@/components/account/accountStore";
import { useAuthStore } from "@/components/auth/authStore";
import { getCurrentUser } from "@/lib/api";
import PageHeader from "@/components/account/PageHeader";
import PersonalInfoCard from "@/components/account/PersonalInfoCard";
import AddressesCard from "@/components/account/AddressesCard";
import PaymentMethodCard from "@/components/account/PaymentMethodCard";
import ShareAndEarnCard from "@/components/account/ShareAndEarnCard";
import MembershipCard from "@/components/account/MembershipCard";
import AccountContentContainer from "@/components/layout/AccountContentContainer";

export default function MyAccount() {
  const { fetchAddresses, fetchMembershipPlans } = useAccountStore();
  const { userInfo, setUserInfo } = useAuthStore();
  const hasFetchedRef = useRef(false);

  // 组件挂载时加载数据（只执行一次）
  useEffect(() => {
    // 防止重复请求（包括 React.StrictMode 的双重执行）
    if (hasFetchedRef.current) return;
    
    hasFetchedRef.current = true;

    // 如果 userInfo 不存在或缺少 is_member，先获取用户信息
    if (!userInfo || userInfo.is_member === undefined) {
      getCurrentUser()
        .then((info) => {
          setUserInfo(info);
        })
        .catch((error) => {
          console.error("Failed to load user info:", error);
        });
    }

    // 加载地址和会员套餐数据
    fetchAddresses();
    fetchMembershipPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // 空依赖数组，只在组件挂载时执行一次

  return (
    <div className="flex min-h-full w-full flex-col">
      <AccountContentContainer className="flex-1 px-5 pb-5 sm:px-6 sm:pb-8">
        {/* Page Header */}
        <PageHeader />

        {/* Personal Information Card */}
        <div className="mb-5 sm:mb-6">
          <PersonalInfoCard />
        </div>

        <DigestSettings />

        {/* Addresses Card */}
        <div className="mb-5 sm:mb-6">
          <AddressesCard />
        </div>

        {/* Payment Method Card */}
        <PaymentMethodCard />

        {/* Bottom Cards Section - Share & Earn and Membership */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 sm:gap-6">
          <ShareAndEarnCard />
          <MembershipCard />
        </div>
      </AccountContentContainer>
    </div>
  );
}
