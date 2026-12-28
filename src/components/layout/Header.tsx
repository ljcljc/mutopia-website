import { useSiteText } from "@/i18n/language";
import { LanguagePicker } from "@/i18n/LanguagePicker";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
// 使用实际图片替换占位图片
const imgIcon = "/images/logo.png";
import { Icon } from "@/components/common/Icon";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "motion/react";
import { OrangeButton } from "@/components/common";
import { LoginModal } from "@/components/auth/LoginModal";
import { useAuthStore } from "@/components/auth/authStore";
import AccountDropdown from "@/components/layout/AccountDropdown";
import NotificationsPopover from "@/components/layout/NotificationsPopover";
import { useLogout } from "@/hooks/useLogout";
import ApplyGroomerModal from "@/components/groomer/ApplyGroomerModal";
import { getEncryptedItem } from "@/lib/encryption";
import { STORAGE_KEYS } from "@/lib/storageKeys";
import { type MeOut } from "@/lib/api";

// Helper function to handle smooth scroll to anchor with header offset
const scrollToAnchor = (href: string) => {
  const targetId = href.replace("#", "");
  const targetElement = document.getElementById(targetId);

  if (targetElement) {
    // Use different offset for mobile vs desktop
    // Mobile: 100px (header + extra padding), Desktop: 80px
    const isMobile = window.innerWidth < 1024; // lg breakpoint
    const headerOffset = isMobile ? 100 : 80;
    const elementPosition = targetElement.getBoundingClientRect().top;
    const offsetPosition = elementPosition + window.scrollY - headerOffset;

    window.scrollTo({
      top: offsetPosition,
      behavior: "smooth",
    });
  }
};

function LogoIcon() {
  const tx = useSiteText();
  return (
    <div className="h-[39px] relative shrink-0 w-[35px]" data-name="Icon">
      <img
        alt={tx("Mutopia Logo")}
        className="absolute bg-clip-padding border-0 border-transparent border-solid inset-0 max-w-none object-50%-50% object-cover pointer-events-none size-full"
        src={imgIcon}
      />
      <div className="bg-clip-padding border-0 border-transparent border-solid h-[39px] w-[35px]" />
    </div>
  );
}

function Mutopia() {
  return (
    <div className="h-[28px] relative shrink-0 w-[92.82px]" data-name="Mutopia">
      <div className="bg-clip-padding border-0 border-transparent border-solid h-[28px] relative w-[92.82px]">
        <p className="absolute font-comfortaa font-bold leading-[28px] left-0 text-[#8b6357] text-[21px] text-nowrap -top-px whitespace-pre">
          Mutopia pet
        </p>
      </div>
    </div>
  );
}

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <div
      className="h-[35px] relative shrink-0"
      data-name="Logo"
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" || e.key === " ") onClick(); } : undefined}
      style={onClick ? { cursor: "pointer" } : undefined}
    >
      <div className="bg-clip-padding border-0 border-transparent border-solid flex gap-[10.5px] h-[35px] items-center relative w-full">
            <LogoIcon />
        <Mutopia />
      </div>
    </div>
  );
}

function NavigationLink({ href, children }: { href: string; children: string }) {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    scrollToAnchor(href);
  };

  return (
        <a
      href={href}
          onClick={handleClick}
      className="font-comfortaa font-normal leading-[21px] text-[#4a3c2a] text-[14px] hover:text-[#8b6357] transition-colors no-underline cursor-pointer whitespace-nowrap"
        >
      {children}
    </a>
  );
}

function Navigation() {
  const tx = useSiteText();
  return (
    <div
      className="h-[21px] relative shrink-0 hidden lg:flex items-center gap-3 xl:gap-[28px]"
      data-name="Navigation"
    >
      <NavigationLink href="#why-us">{tx("Why Us")}</NavigationLink>
      <NavigationLink href="#services">{tx("Services")}</NavigationLink>
      <NavigationLink href="#packages">{tx("Membership")}</NavigationLink>
      <NavigationLink href="#faq">{tx("FAQ")}</NavigationLink>
      <NavigationLink href="#contact">{tx("Contact")}</NavigationLink>
    </div>
  );
}

function ApplyAsGroomerButton() {
  const tx = useSiteText();
  const user = useAuthStore((state) => state.user);
  const userInfo = useAuthStore((state) => state.userInfo);
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const isLoggedIn = Boolean(userInfo?.email ?? user?.email);

  const handleApplyClick = () => {
    if (!isLoggedIn) {
      setIsLoginModalOpen(true);
      return;
    }

    setIsApplyOpen(true);
  };

  return (
    <>
      <OrangeButton
        variant="secondary"
        size="compact"
        showArrow={false}
        className="shrink-0"
        type="button"
        onClick={handleApplyClick}
      >
        {tx("Apply as groomer")}
      </OrangeButton>
      <ApplyGroomerModal open={isApplyOpen} onOpenChange={setIsApplyOpen} />
      <LoginModal
        open={isLoginModalOpen}
        onOpenChange={setIsLoginModalOpen}
        onSuccess={() => {
          setIsLoginModalOpen(false);
          setIsApplyOpen(true);
        }}
      >
        <div />
      </LoginModal>
    </>
  );
}

function LoginSignUpButton() {
  const tx = useSiteText();
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <LoginModal
      open={isLoginModalOpen}
      onOpenChange={setIsLoginModalOpen}
      onSuccess={() => navigate("/account/dashboard")}
    >
      <OrangeButton size="compact" showArrow={false} className="shrink-0">
        {tx("Log in/sign up")}
      </OrangeButton>
    </LoginModal>
  );
}

// User info component for logged-in users
function UserInfo() {
  const user = useAuthStore((state) => state.user);
  const userInfo = useAuthStore((state) => state.userInfo);

  if (!user) return null;

  return (
    <div className="flex gap-[10.5px] items-center">
      <AccountDropdown
        userInfo={userInfo ?? undefined}
        fallbackName={user.name || user.email}
      />

      <NotificationsPopover scope="user" navigateTo="/account/notifications" />
    </div>
  );
}

function DesktopActions() {
  const user = useAuthStore((state) => state.user);
  const userInfo = useAuthStore((state) => state.userInfo);
  const isResolvingUserInfo = useAuthStore((state) => state.isResolvingUserInfo);
  const isWaitingForUserInfo = Boolean(user) && isResolvingUserInfo && !userInfo;

  return (
    <div
      className="h-[28px] relative shrink-0 hidden lg:flex items-center gap-[10.5px]"
      data-name="Buttons"
    >
      {isWaitingForUserInfo ? <div className="h-7 w-[142px] shrink-0" aria-hidden="true" /> : null}
      {!isWaitingForUserInfo && !userInfo?.is_groomer && <ApplyAsGroomerButton />}
      {user ? <UserInfo /> : <LoginSignUpButton />}
    </div>
  );
}

// Mobile menu link component
function MobileLink({
  children,
  href,
  onClick,
}: {
  children: string;
  href: string;
  onClick: () => void;
}) {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    onClick();
    setTimeout(() => {
      scrollToAnchor(href);
    }, 300);
  };

  return (
    <div className="h-[48px] relative shrink-0 w-full" data-name="Link">
      <a
        href={href}
        onClick={handleClick}
        className="absolute flex flex-col font-comfortaa font-normal h-[48px] justify-center leading-0 left-1/2 text-[#4a3c2a] text-[14px] text-center top-1/2 -translate-x-1/2 -translate-y-1/2 w-full hover:text-[#8b6357] transition-colors no-underline cursor-pointer"
      >
        <p className="leading-[21px]">{children}</p>
      </a>
    </div>
  );
}

// Mobile buttons
function MobileButton1() {
  const tx = useSiteText();
  const user = useAuthStore((state) => state.user);
  const userInfo = useAuthStore((state) => state.userInfo);
  const isResolvingUserInfo = useAuthStore((state) => state.isResolvingUserInfo);
  const isWaitingForUserInfo = Boolean(user) && isResolvingUserInfo && !userInfo;

  if (isWaitingForUserInfo || userInfo?.is_groomer) {
    return null;
  }

  return (
    <div
      className="bg-[#f8f7f1] h-[48px] relative rounded-[2.47134e+07px] shrink-0 w-full cursor-pointer hover:bg-[#f0efe8] transition-colors"
      data-name="Button"
    >
      <div
        aria-hidden="true"
        className="absolute border-[0.737px] border-[rgba(0,0,0,0.1)] border-solid inset-0 pointer-events-none rounded-[2.47134e+07px]"
      />
      <div className="flex flex-row items-center justify-center size-full">
        <div className="bg-clip-padding border-0 border-transparent border-solid flex gap-[5.25px] h-[48px] items-center justify-center px-[11.237px] py-[0.737px] relative w-full">
          <p className="font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[#4a3c2a] text-[12.25px] text-nowrap whitespace-pre">
            {tx("Apply as groomer")}
          </p>
        </div>
      </div>
    </div>
  );
}

function MobileUserSummary() {
  const tx = useSiteText();
  const user = useAuthStore((state) => state.user);
  if (!user) return null;

  return (
    <div className="flex gap-[16px] items-center justify-center w-full">
      <div className="flex gap-[12px] items-center justify-center w-full">
        <div className="bg-[#8b6357] overflow-clip relative rounded-[100px] shrink-0 size-[20px] flex items-center justify-center" data-name="Icons/Avatar/Brown/Default/Rempli">
          <Icon
            name="user"
            aria-label={tx("User")}
            className="block size-full text-white"
          />
        </div>
        <div className="flex flex-col items-center text-center">
          <p className="font-comfortaa font-semibold text-[#4a3c2a] text-[14px]">
            {tx("Welcome, {0}", user.name)}
          </p>
        </div>
      </div>
    </div>
  );
}

function MobileButton2() {
  const tx = useSiteText();
  const user = useAuthStore((state) => state.user);
  const { handleLogout } = useLogout();
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const navigate = useNavigate();

  if (user) {
    return (
      <a
        href="/logout"
        onClick={(event) => {
          event.preventDefault();
          handleLogout();
        }}
        className="w-full py-[12px] text-center font-comfortaa font-normal leading-[21px] text-[#4a3c2a] text-[14px] hover:text-[#8b6357] transition-colors no-underline cursor-pointer"
      >
        {tx("Log out")}
      </a>
    );
  }

  return (
    <LoginModal
      open={isLoginModalOpen}
      onOpenChange={setIsLoginModalOpen}
      onSuccess={() => navigate("/account/dashboard")}
    >
      <div
        className="bg-[#8b6357] h-[48px] relative rounded-[2.47134e+07px] shrink-0 w-full cursor-pointer hover:bg-[#6f4e44] transition-colors"
        data-name="Button"
      >
        <div className="flex flex-row items-center justify-center size-full">
          <div className="bg-clip-padding border-0 border-transparent border-solid flex gap-[5.25px] h-[48px] items-center justify-center px-[10.5px] py-0 relative w-full">
          <p className="font-comfortaa font-medium leading-[17.5px] relative shrink-0 text-[12.25px] text-nowrap text-white whitespace-pre">
            {tx("Login / Sign Up")}
          </p>
          </div>
        </div>
      </div>
    </LoginModal>
  );
}

function MobileMenu({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const tx = useSiteText();
  const user = useAuthStore((state) => state.user);
  const handleLinkClick = () => {
    setTimeout(() => {
      onClose();
    }, 100);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{
            duration: 0.3,
            ease: [0.4, 0, 0.2, 1],
          }}
          className="w-full lg:hidden overflow-hidden"
        >
          <div className="w-full pb-[20px] pt-0 px-[20px]">
            <div className="pt-[12px] pb-[8px]">
              <MobileUserSummary />
            </div>
            {user ? (
              <div className="pb-[8px]">
                <a
                  href="/account/dashboard"
                  className="w-full py-[8px] mt-[8px] text-center font-comfortaa font-normal leading-[21px] text-[#4a3c2a] text-[14px] hover:text-[#8b6357] transition-colors no-underline cursor-pointer block"
                >
                  {tx("Dashboard")}
                </a>
              </div>
            ) : null}
            {/* Navigation Links */}
            <motion.div
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.1, duration: 0.3 }}
              className="flex flex-col items-start relative shrink-0 w-full"
            >
              <MobileLink href="#why-us" onClick={handleLinkClick}>
                {tx("Why Us")}
              </MobileLink>
              <MobileLink href="#services" onClick={handleLinkClick}>
                {tx("Services")}
              </MobileLink>
              <MobileLink href="#packages" onClick={handleLinkClick}>
                {tx("Membership")}
              </MobileLink>
              <MobileLink href="#faq" onClick={handleLinkClick}>
                {tx("FAQ")}
              </MobileLink>
              <MobileLink href="#contact" onClick={handleLinkClick}>
                {tx("Contact")}
              </MobileLink>
            </motion.div>

            {/* Buttons */}
            <motion.div
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.3 }}
              className="flex flex-col gap-[16px] items-start pb-0 pt-[13.994px] px-0 relative shrink-0 w-full"
            >
              <MobileButton1 />
              <MobileButton2 />
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// Mobile close button
function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      className="relative shrink-0 size-[23.994px] cursor-pointer"
      data-name="Button"
    >
      <div className="bg-clip-padding border-0 border-transparent border-solid flex flex-col items-start relative size-[23.994px]">
        <div
          className="h-[23.994px] overflow-clip relative shrink-0 w-full"
          data-name="Icon"
        >
          <div className="absolute inset-1/4" data-name="Vector">
            <div className="absolute inset-[-8.33%]">
              <svg
                className="block size-full"
                fill="none"
                preserveAspectRatio="none"
                viewBox="0 0 14 14"
              >
                <path
                  d="M12.9972 1L1 12.9972"
                  id="Vector"
                  stroke="#8B6357"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.99953"
                />
              </svg>
            </div>
          </div>
          <div className="absolute inset-1/4" data-name="Vector">
            <div className="absolute inset-[-8.33%]">
              <svg
                className="block size-full"
                fill="none"
                preserveAspectRatio="none"
                viewBox="0 0 14 14"
              >
                <path
                  d="M1 1L12.9972 12.9972"
                  id="Vector"
                  stroke="#8B6357"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.99953"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Header() {
  const tx = useSiteText();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const userInfo = useAuthStore((state) => state.userInfo);
  const setUserInfo = useAuthStore((state) => state.setUserInfo);
  const setIsResolvingUserInfo = useAuthStore((state) => state.setIsResolvingUserInfo);
  const toggleMenu = () => {
    setIsMenuOpen(!isMenuOpen);
  };

  useEffect(() => {
    let isCancelled = false;

    const loadUserInfoFromStorage = async () => {
      if (userInfo || !user) {
        setIsResolvingUserInfo(false);
        return;
      }

      setIsResolvingUserInfo(true);

      try {
        const userInfoStr = await getEncryptedItem(STORAGE_KEYS.USER_INFO);
        if (!userInfoStr || isCancelled) return;
        const parsed = JSON.parse(userInfoStr);
        if (parsed && typeof parsed === "object" && parsed.email) {
          if (parsed.first_name !== undefined || !parsed.name) {
            if (!isCancelled) {
              setUserInfo(parsed as MeOut);
            }
          } else {
            const converted: MeOut = {
              id: "",
              email: parsed.email,
              first_name: parsed.name.split(" ")[0] || null,
              last_name: parsed.name.split(" ").slice(1).join(" ") || null,
              birthday: null,
              address: null,
              receive_marketing_message: false,
              role: "user",
              is_email_verified: true,
              invite_code: null,
              is_member: false,
              is_groomer: false,
            };
            if (!isCancelled) {
              setUserInfo(converted);
            }
          }
        }
      } catch (e) {
        console.warn("Failed to load userInfo from localStorage:", e);
      } finally {
        if (!isCancelled) {
          setIsResolvingUserInfo(false);
        }
      }
    };

    loadUserInfoFromStorage();

    return () => {
      isCancelled = true;
    };
  }, [user, userInfo, setIsResolvingUserInfo, setUserInfo]);

  // 滚动检测和智能阴影显示
  useEffect(() => {
    const handleScroll = () => {
      const scrollTop =
        window.pageYOffset || document.documentElement.scrollTop;
      setIsScrolled(scrollTop > 0);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  // 智能阴影显示：滚动时或菜单打开时显示阴影
  const shouldShowShadow = isScrolled || isMenuOpen;
  const shadowStyle = shouldShowShadow
    ? "0 10px 15px -3px rgba(0, 0, 0, 0.10), 0 4px 6px -4px rgba(0, 0, 0, 0.10)"
    : "none";

  return (
    <div
      className="bg-[rgba(255,255,255,0.95)] sticky top-0 w-full z-50 rounded-bl-[21px] rounded-br-[21px]"
      style={{
        boxShadow: shadowStyle,
        transition: "box-shadow 0.3s ease-in-out",
      }}
      data-name="Header"
    >
      {/* 移除 max-w-7xl 限制，使用 padding 控制内容区域 */}
      <div className="w-full">
        <div className="flex flex-col items-start min-w-inherit pb-px lg:pb-px pt-0 px-4 sm:px-8 md:px-12 lg:px-[57.5px] xl:px-[80px] 2xl:px-[120px] relative w-full">
          {/* Desktop Header Container */}
          <div className="flex flex-row items-center justify-between w-full h-[62.984px] lg:h-[63px]">
            {/* Left: Logo */}
            <Logo onClick={() => navigate(userInfo ? "/account/dashboard" : "/")} />

            {/* Center: Navigation (Desktop only) */}
            <Navigation />

            {/* Right: Actions (Desktop only) */}
            <LanguagePicker />
            <DesktopActions />

            {/* Mobile Menu Button */}
            <motion.div
              animate={{ rotate: isMenuOpen ? 90 : 0 }}
              transition={{ duration: 0.2 }}
              className="lg:hidden"
            >
              {isMenuOpen ? (
                <CloseButton onClick={toggleMenu} />
              ) : (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={toggleMenu}
                  className="text-[#8b6357] hover:text-[#6f4e44] hover:bg-[#8b6357]/5 cursor-pointer"
                  aria-label={tx("Toggle menu")}
                >
                  <Icon name="menu" aria-label={tx("Menu")} className="size-[24px] text-[#8b6357]" />
                </Button>
              )}
            </motion.div>
          </div>

          {/* Mobile Menu */}
            <MobileMenu
              isOpen={isMenuOpen}
              onClose={() => setIsMenuOpen(false)}
            />
        </div>
      </div>
    </div>
  );
}
