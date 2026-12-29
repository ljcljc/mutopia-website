import { Navigate, useLocation } from "react-router-dom";
import BaseAccountLayoutShell from "./BaseAccountLayoutShell";
import { AccountSidebar } from "./AccountSidebar";
import HeaderApp from "./HeaderApp";
import Footer from "./Footer";
import AccountBottomNav from "./AccountBottomNav";
import { useAuthStore } from "@/components/auth/authStore";
import { STORAGE_KEYS } from "@/lib/storageKeys";

export default function AccountLayout() {
  const location = useLocation();
  // Keep the original booking and account pages on their existing header.
  const compactMobile = /^\/account\/(?:companion|reports|expenses|supplies|rewards|offers)\/?$/.test(location.pathname);
  const user = useAuthStore((state) => state.user);
  const userInfo = useAuthStore((state) => state.userInfo);
  const hasAccessToken =
    typeof window !== "undefined" &&
    !!window.localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);

  if (!hasAccessToken && !user && !userInfo) {
    return <Navigate to="/" replace state={{ from: location.pathname }} />;
  }

  return (
    <BaseAccountLayoutShell
      rootClassName="bg-[#FFFBEB]"
      contentBackgroundClassName="bg-[#FFFBEB]"
      themeColor="#FFFBEB"
      contentContainerClassName="w-full max-w-[1248px] mx-auto flex flex-1 overflow-hidden gap-6 my-6 lg:my-14"
      sidebar={<AccountSidebar className="hidden lg:block" />}
      header={<HeaderApp compactMobile={compactMobile} />}
      footer={<Footer />}
      footerClassName="hidden lg:block"
      bottomNav={<AccountBottomNav />}
      bottomNavClassName="lg:hidden"
      insetClassName="bg-[#FFFBEB] pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-0"
    />
  );
}
