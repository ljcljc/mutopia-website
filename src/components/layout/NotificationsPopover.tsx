import { useAuthStore } from "@/components/auth/authStore";
import { digestPreview } from "@/pages/account/digestMessage";
import { useSiteText } from "@/i18n/language";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getMessages, markMessageRead, type MessageOut, type MessageScope } from "@/lib/api";
import { cn } from "@/components/ui/utils";
import { formatNotificationDateTime } from "@/lib/localDateTime";
import { emitNotificationRead } from "@/lib/notificationEvents";
import { adjustUnreadCount, useUnreadSummary } from "@/components/layout/messageUnreadStore";

interface NotificationsPopoverProps {
  scope?: MessageScope;
  navigateTo?: string;
  triggerClassName?: string;
  iconClassName?: string;
}

export default function NotificationsPopover(props: NotificationsPopoverProps) {
  const owner = useAuthStore((state) => state.userInfo?.id);
  return <NotificationBell key={JSON.stringify([owner, props.scope ?? "user"])} {...props} />;
}

function NotificationBell({
  scope = "user",
  navigateTo = "/account/notifications",
  triggerClassName,
  iconClassName,
}: NotificationsPopoverProps) {
  const tx = useSiteText();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<MessageOut[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const { hasUnread } = useUnreadSummary(scope);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const handleNotificationClick = (item: MessageOut, target: string) => {
    if (!item.is_read) {
      const owner = useAuthStore.getState().userInfo?.id;
      void markMessageRead(item.id).then(({ ok }) => {
        if (!ok || useAuthStore.getState().userInfo?.id !== owner) return;
        adjustUnreadCount(scope, -1);
        emitNotificationRead({ id: item.id, scope });
      }).catch(() => {
        // Keep the unread flag until a later refresh confirms the server state.
      });
    }
    setOpen(false);
    navigate(target);
  };

  const handleTriggerClick = () => {
    if (window.innerWidth >= 640) return;
    setOpen(false);
    navigate(navigateTo);
  };

  useEffect(() => {
    if (!open) return;
    let isMounted = true;
    const load = async () => {
      setIsLoading(true);
      try {
        const response = await getMessages({ page: 1, page_size: 2, channel: "in_app", scope });
        if (isMounted) setItems(response.items || []);
      } catch {
        if (isMounted) setFailed(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, [open, scope, attempt]);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (window.innerWidth < 640) {
          setOpen(false);
          return;
        }
        if (nextOpen) {
          setFailed(false);
          setIsLoading(true);
        }
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger asChild>
        <button
          className={cn(
            "relative shrink-0 size-[20px] cursor-pointer before:absolute before:-inset-y-3 before:-inset-x-2 hover:opacity-80 transition-opacity",
            triggerClassName
          )}
          aria-label={tx("Notifications")}
          data-name="notifications"
          onClick={handleTriggerClick}
        >
          {hasUnread ? (
            <span
              data-testid={`notifications-unread-dot-${scope}`}
              className="absolute -right-[2px] -top-[2px] z-10 size-[8px] rounded-full bg-[#EF4444]"
            />
          ) : null}
          <div className="bg-clip-padding border-0 border-transparent border-solid overflow-clip relative rounded-[inherit] size-[20px]">
            <div className="relative size-[20px]" data-name="icon">
              <Icon
                name="notify"
                aria-label={tx("Notifications")}
                className={cn("block max-w-none size-full text-[#8b6357]", iconClassName)}
              />
            </div>
          </div>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="bg-white border border-[rgba(0,0,0,0.2)] rounded-[20px] shadow-[0px_4px_4px_0px_rgba(0,0,0,0.25)] p-0 w-[320px] max-w-[var(--radix-popover-content-available-width)]"
      >
        <div className="flex max-h-[var(--radix-popover-content-available-height)] flex-col pt-[12px] w-full">
          <div className="w-full shrink-0 px-[12px]">
            <div className="relative flex items-center mb-3">
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-lg opacity-70 hover:opacity-100 transition-opacity cursor-pointer z-10"
                aria-label={tx("Close notifications panel")}
                onClick={() => setOpen(false)}
              >
                <Icon name="close-arrow" size={16} className="text-[#717182]" />
              </button>
              <h2 className="absolute left-1/2 -translate-x-1/2 font-comfortaa font-semibold text-[#4A3C2A] text-lg">
                {tx("Notifications")}
              </h2>
            </div>
          </div>
          <div className="bg-[rgba(0,0,0,0.1)] h-px w-full shrink-0" />
          <div className="min-h-0 overflow-y-auto pt-[8px] w-full">
            {isLoading ? (
              <div className="px-[16px] py-[12px] text-[#64748B] text-[12px]">{tx("Loading...")}</div>
            ) : failed ? (
              <div className="px-4 py-2 text-center text-sm text-[#234732]">
                <p role="alert">{tx("Couldn’t load notifications.")}</p>
                <button
                  type="button"
                  className="mt-2 min-h-11 rounded-xl bg-[#316443] px-5 font-semibold text-white"
                  onClick={() => {
                    setFailed(false);
                    setIsLoading(true);
                    setAttempt((count) => count + 1);
                  }}
                >
                  {tx("Retry")}
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="px-[16px] py-[12px] text-[#64748B] text-[12px]">{tx("No notifications")}</div>
            ) : (
              items.map((item) => {
                const digest = scope === "user" ? digestPreview(item, tx) : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="relative flex flex-col gap-[4px] min-h-[64px] py-[12px] pl-[30px] pr-[16px] w-full text-left hover:bg-[rgba(0,0,0,0.03)] transition-colors"
                    onClick={() => handleNotificationClick(item, digest?.link_uri ?? navigateTo)}
                  >
                    {!item.is_read && (
                      <span aria-hidden="true" className="absolute left-[16px] top-[17px] size-[10px] rounded-full border-2 border-white bg-[#EF4444]" />
                    )}
                    <p className="font-comfortaa font-bold text-[14px] leading-[20px] text-[#0F172B] [overflow-wrap:anywhere]">
                      {digest?.title ?? item.title}
                    </p>
                    <p className="font-['Inter:Regular',sans-serif] font-normal text-[12px] leading-[16px] text-[#64748B]">
                      {formatNotificationDateTime(item.sent_at)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
          <button
            type="button"
            className="min-h-11 w-full shrink-0 border-t px-3 text-sm font-semibold text-[#316443] hover:bg-[#F6FAF5]"
            onClick={() => {
              setOpen(false);
              navigate(navigateTo);
            }}
          >
            {tx("View all notifications")}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
