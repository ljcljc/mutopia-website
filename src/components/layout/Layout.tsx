import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Header from "@/components/layout/Header";
import HeaderApp from "@/components/layout/HeaderApp";
import Footer from "@/components/layout/Footer";
import { ScrollToTop } from "@/components/common";
import { Toaster } from "@/components/ui/sonner";
import HealthReportDeepLinkHandler from "@/components/account/HealthReportDeepLinkHandler";
import AutoLoginGate from "@/components/auth/AutoLoginGate";

export default function Layout() {
  const location = useLocation();
  const isPetHome = location.pathname === "/";
  const isCompanionPreview = location.pathname === "/preview/pet-companion";
  // The booked groomer flow has an extra booking ID in its path.
  const compactNav = /^\/grooming\/store-qr\/?$/.test(location.pathname)
    || /^\/partner\/(?:setup|join|workspace)\/?$/.test(location.pathname)
    || /^\/grooming\/check-in(?:\/(?:inspection|complete))?\/?$/.test(location.pathname);
  const workspace = /^\/partner\/workspace\/?$/.test(location.pathname);
  const usesOwnChrome = isPetHome || isCompanionPreview;

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [location.pathname, location.hash]);

  return (
    <div className={workspace ? "min-h-screen flex flex-col pb-[calc(80px+env(safe-area-inset-bottom))] lg:pb-0" : "min-h-screen flex flex-col"}>
      <HealthReportDeepLinkHandler />
      <AutoLoginGate />
      {/* The mirrored mutopia.pet homepage and full-height companion preview ship their own chrome. */}
      {usesOwnChrome ? null : location.pathname === "/grooming" ? <Header /> : <HeaderApp compactMobile={compactNav} />}
      <main className="flex-1">
        <Outlet />
      </main>
      {usesOwnChrome ? null : <Footer compactMobile={compactNav} />}
      {!isCompanionPreview && <ScrollToTop desktopOnly={workspace} />}
      <Toaster />
    </div>
  );
}
