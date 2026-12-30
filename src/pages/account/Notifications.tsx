import { Ellipsis } from "lucide-react";
import { useAuthStore } from "@/components/auth/authStore";
import { localizeDigest } from "./digestMessage";
import { useSiteText, uiText } from "@/i18n/language";
import { DigestSettings } from "@/components/account/DigestSettings";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Icon, type IconName } from "@/components/common/Icon";
import { Spinner } from "@/components/common/Spinner";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { cn } from "@/components/ui/utils";
import { formatNotificationDateTime } from "@/lib/localDateTime";
import { onNotificationRead } from "@/lib/notificationEvents";
import {
  deleteMessage,
  getMessages,
  markAllMessagesRead,
  markMessageRead,
  type MessageOut,
  type MessagePageOut,
  type MessageScope,
} from "@/lib/api";
import { adjustUnreadCount, getUnreadCount } from "@/components/layout/messageUnreadStore";

type NotificationItem = {
  id: number;
  title: string;
  body: ReactNode;
  time: string;
  iconName: IconName;
  iconBg: string;
  iconSize: number;
  showUnreadDot: boolean;
  dotTop: string;
  dotLeft: string;
  showCheck: boolean;
  showClose: boolean;
};

const NOTIFICATIONS_MAX_AGE_MS = 10000;
const NOTIFICATIONS_PAGE_SIZE = 20;
type NotificationsScope = MessageScope;
type NotificationsVariant = "customer" | "groomer";

type NotificationsCacheEntry = {
  lastFetchedAt: number;
  items: MessageOut[];
  total: number;
  nextPage: number;
  hasMore: boolean;
};

// Keep warm navigation within one sign-in. After an account change, late
// requests can only write to the old inbox, even if the next scope is identical.
function createInbox() {
  const empty = (): NotificationsCacheEntry => ({
    lastFetchedAt: 0, items: [], total: 0, nextPage: 1, hasMore: true,
  });
  return {
    cache: { user: empty(), all: empty(), groomer: empty() },
    pending: {} as Partial<Record<NotificationsScope, Promise<MessagePageOut> | null>>,
  };
}

let currentInbox = createInbox();
useAuthStore.subscribe((state, previous) => {
  if (state.userInfo?.id !== previous.userInfo?.id) currentInbox = createInbox();
});

function markCachedMessageRead(cache: NotificationsCacheEntry, id: number) {
  const target = cache.items.find((item) => item.id === id);
  if (!target || target.is_read) return;
  cache.items = cache.items.map((item) => item.id === id ? { ...item, is_read: true } : item);
  return cache.items;
}

const linkClassName = "text-[#DE6A07] underline hover:text-[#C15A05]";

function TimeStamp({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[#9CA3AF]">
      <Icon name="clock" size={12} className="text-[#9CA3AF]" />
      <span className="font-comfortaa text-[10.5px] leading-[14px]">
        {text}
      </span>
    </div>
  );
}

function EmptyState() {
  const tx = useSiteText();
  return (
    <div className="flex w-full flex-col items-center justify-center py-8">
      <div className="flex size-14 items-center justify-center rounded-full bg-[#F3F4F6]">
        <Icon name="notification-empty" size={28} className="text-[#9CA3AF]" />
      </div>
      <div className="mt-3.5 text-center">
        <p className="font-comfortaa font-bold text-[14px] leading-[22px] text-[#4A3C2A]">
          {tx("No notifications")}
        </p>
        <p className="font-comfortaa font-normal text-[12.25px] leading-[17.5px] text-[#6A7282]">
          {tx("You're all caught up!")}
        </p>
      </div>
    </div>
  );
}

function getNotificationStyle(type: string): {
  iconName: IconName;
  iconBg: string;
  iconSize: number;
} {
  const normalized = type.toLowerCase();
  if (normalized.includes("confirm")) {
    return { iconName: "notification-confirmed", iconBg: "#DCFCE7", iconSize: 20 };
  }
  if (normalized.includes("reminder")) {
    return { iconName: "notification-reminder", iconBg: "#FEF3C7", iconSize: 20 };
  }
  if (normalized.includes("refer") || normalized.includes("benefit")) {
    return { iconName: "notification-refer", iconBg: "#FEE2E2", iconSize: 16 };
  }
  if (normalized.includes("refund")) {
    return { iconName: "notification-refund", iconBg: "#DBEAFE", iconSize: 20 };
  }
  return { iconName: "notification-refund", iconBg: "#DBEAFE", iconSize: 20 };
}

function buildNotificationBody(message: MessageOut, onRead: (id: number) => void): ReactNode {
  if (message.link_text && message.link_uri) {
    const isCopyReferCode = message.link_text.toLowerCase().includes("copy unique refer code");
    const linkUri = message.link_uri;
    return (
      <>
        {message.content}{" "}
        <Link
          to={message.link_uri}
          className={linkClassName}
          onClick={(event) => {
            if (!isCopyReferCode) {
              onRead(message.id);
              return;
            }
            event.preventDefault();
            const clipboard = (
              globalThis as unknown as {
                navigator?: { clipboard?: { writeText: (text: string) => Promise<void> } };
              }
            ).navigator?.clipboard;
            if (!clipboard?.writeText) {
              toast.error(uiText("Copy failed. Please try again."));
              return;
            }
            clipboard
              .writeText(linkUri)
              .then(() => {
                toast.success(uiText("Copied to clipboard"));
              })
              .catch(() => {
                toast.error(uiText("Copy failed. Please try again."));
              });
          }}
        >
          {message.link_text}
        </Link>
      </>
    );
  }
  return message.content;
}

interface NotificationsProps {
  scope?: NotificationsScope;
  variant?: NotificationsVariant;
}

export default function Notifications(props: NotificationsProps) {
  const owner = useAuthStore((state) => state.userInfo?.id);
  const resolving = useAuthStore((state) => !state.userInfo?.id && !!state.initialUserInfoRequest);
  const tx = useSiteText();
  if (resolving) return <p role="status" className="p-5 text-sm">{tx("Loading notifications...")}</p>;
  return <Inbox key={JSON.stringify([owner, props.scope ?? "user"])} session={currentInbox} {...props} />;
}

function Inbox({
  session,
  scope = "user",
  variant = "customer",
}: NotificationsProps & { session: ReturnType<typeof createInbox> }) {
  const { cache: notificationsCache, pending: notificationsInFlight } = session;
  const tx = useSiteText();
  const [messages, setMessages] = useState<MessageOut[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [failedPage, setFailedPage] = useState<"first" | "older" | "refresh" | null>(null);
  const [retry, setRetry] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [refreshingHead, setRefreshingHead] = useState(false);
  const waitingForHead = refreshingHead || failedPage === "refresh";
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const mobileActions = useRef<HTMLDivElement>(null);
  const touchStartXRef = useRef(0);
  const touchStartYRef = useRef(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const isLoadingMoreRef = useRef(false);
  const pausePaging = useRef(false);
  const hasAutoFilledRef = useRef(false);
  const hasUserScrolledRef = useRef(false);
  const channel = "in_app" as const;
  const scopeParam = scope;
  const isGroomerVariant = variant === "groomer";
  const loadMoreStatusClassName = cn(
    "w-full py-2 text-center font-comfortaa text-[12px] leading-[16px]",
    isGroomerVariant ? "text-white/85" : "text-[#9CA3AF]"
  );

  useEffect(() => {
    // Keep the open controls above the fixed mobile navigation, including on shorter screens.
    if (expandedId !== null) mobileActions.current?.scrollIntoView?.({ block: "nearest" });
  }, [expandedId]);

  const syncCache = useCallback((items: MessageOut[], total: number, upcomingPage: number, more: boolean) => {
    notificationsCache[scope] = {
      items,
      total,
      nextPage: upcomingPage,
      hasMore: more,
      lastFetchedAt: Date.now(),
    };
  }, [notificationsCache, scope]);

  useEffect(() => onNotificationRead(({ id, scope: eventScope }) => {
    if (eventScope !== scope) return;
    const items = markCachedMessageRead(notificationsCache[scope], id);
    if (items) setMessages(items);
  }), [notificationsCache, scope]);

  const readVersion = useRef(0);
  const reloadFirst = useCallback(() => {
    // An unfinished read may predate a scheduled delivery. Supersede it
    // without clearing the cards the owner can already see.
    ++readVersion.current;
    setRefreshingHead(true);
    // The next page of the old list cannot supply rows for the new head.
    // Release its loading state now, even if its request never finishes.
    pausePaging.current = true;
    isLoadingMoreRef.current = false;
    setIsLoadingMore(false);
    notificationsInFlight[scope] = null;
    setRetry((count) => count + 1);
  }, [notificationsInFlight, scope]);

  useEffect(() => {
    if (scope !== "user" || isGroomerVariant) return;
    const list = scrollContainerRef.current;
    let away = document.hidden;
    let deferred = false;
    const leave = () => { away = true; };
    const refreshAtTop = () => {
      if (!deferred || away || document.hidden) return;
      // On mobile, the account page can scroll instead of the inbox itself.
      for (let area: HTMLElement | null = list; area; area = area.parentElement) {
        if (area.scrollTop > 0) return;
      }
      deferred = false;
      reloadFirst();
    };
    const resume = () => {
      if (document.hidden) return leave();
      if (!away) return;
      away = false;
      deferred = true;
      refreshAtTop();
    };
    const reconnect = () => { leave(); resume(); };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", resume);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", resume);
    window.addEventListener("offline", leave);
    window.addEventListener("online", reconnect);
    document.addEventListener("scroll", refreshAtTop, { passive: true, capture: true });
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("offline", leave);
      window.removeEventListener("online", reconnect);
      document.removeEventListener("scroll", refreshAtTop, true);
    };
  }, [isGroomerVariant, reloadFirst, scope]);

  useEffect(() => {
    const before = notificationsCache[scope];
    if (!retry && before.lastFetchedAt && Date.now() - before.lastFetchedAt < NOTIFICATIONS_MAX_AGE_MS) {
      setIsInitialLoading(false);
      setMessages(before.items);
      setTotalCount(before.total);
      setHasMore(before.hasMore);
      return;
    }
    let mounted = true;
    const refreshing = retry > 0 && before.items.length > 0;
    if (!refreshing) setIsInitialLoading(true);
    setFailedPage(null);
    pausePaging.current = true;
    const snapshot = before.items;
    const request = notificationsInFlight[scope] ??= getMessages({
      page: 1, page_size: NOTIFICATIONS_PAGE_SIZE, channel, scope: scopeParam,
    });
    const version = readVersion.current;
    const current = () => mounted && version === readVersion.current;
    const loadMessages = async () => {
      try {
        const response = await request;
        // A dismissal or a page append changes page boundaries. Read actions
        // only replace the items, so keep those flags AND show newly delivered cards.
        if (!current() || before !== notificationsCache[scope]) return;
        const read = snapshot === before.items ? null
          : new Set(before.items.filter((item) => item.is_read).map((item) => item.id));
        const items = read?.size
          ? response.items.map((item) => read.has(item.id) ? { ...item, is_read: true } : item)
          : response.items;
        const more = response.page * response.page_size < response.total;
        syncCache(items, response.total, response.page + 1, more);
        hasAutoFilledRef.current = false;
        hasUserScrolledRef.current = false;
        setMessages(items);
        setTotalCount(response.total);
        setHasMore(more);
      } catch {
        if (!current() || before !== notificationsCache[scope]) return;
        setFailedPage(refreshing ? "refresh" : "first");
        if (!refreshing) setHasMore(false);
      } finally {
        if (current()) {
          pausePaging.current = false;
          setIsInitialLoading(false);
          setRefreshingHead(false);
        }
        if (notificationsInFlight[scope] === request) notificationsInFlight[scope] = null;
      }
    };
    void loadMessages();
    return () => { mounted = false; };
  }, [retry, notificationsCache, notificationsInFlight, scope, scopeParam, syncCache]);

  const loadOlderMessages = useCallback(async () => {
    const before = notificationsCache[scope];
    if (waitingForHead || isLoadingMoreRef.current || !before.hasMore) return;
    const version = readVersion.current;
    const current = () => version === readVersion.current && before === notificationsCache[scope];
    isLoadingMoreRef.current = true;
    pausePaging.current = false;
    setFailedPage(null);
    setIsLoadingMore(true);
    try {
      const response = await getMessages({
        page: before.nextPage,
        page_size: NOTIFICATIONS_PAGE_SIZE,
        channel,
        scope: scopeParam,
      });
      // Both a dismissal and a refresh can move page boundaries.
      if (!current()) return;
      const known = new Set(before.items.map((item) => item.id));
      const mergedItems = [...before.items, ...response.items.filter((item) => !known.has(item.id))];
      const upcomingPage = response.page + 1;
      const more = response.page * response.page_size < response.total;
      setMessages(mergedItems);
      setTotalCount(response.total);
      setHasMore(more);
      syncCache(mergedItems, response.total, upcomingPage, more);
    } catch {
      if (current()) {
        // Momentum scroll events can arrive before React renders the retry button.
        pausePaging.current = true;
        setFailedPage("older");
      }
    } finally {
      if (version === readVersion.current) {
        isLoadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [notificationsCache, scope, scopeParam, syncCache, waitingForHead]);

  const maybeLoadOlderMessages = useCallback((requireUserScroll: boolean) => {
    if (pausePaging.current || isInitialLoading || isLoadingMoreRef.current || !hasMore) return;
    if (requireUserScroll && !hasUserScrolledRef.current) return;

    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel) return;

    const { top } = sentinel.getBoundingClientRect();
    if (top > window.innerHeight + 120) return;

    void loadOlderMessages();
  }, [hasMore, isInitialLoading, loadOlderMessages]);

  useEffect(() => {
    const handleScrollActivity = () => {
      hasUserScrolledRef.current = true;
      maybeLoadOlderMessages(true);
    };

    const container = scrollContainerRef.current;
    container?.addEventListener("scroll", handleScrollActivity, { passive: true });
    document.addEventListener("scroll", handleScrollActivity, { passive: true, capture: true });

    return () => {
      container?.removeEventListener("scroll", handleScrollActivity);
      document.removeEventListener("scroll", handleScrollActivity, true);
    };
  }, [isInitialLoading, messages.length, hasMore, maybeLoadOlderMessages]);

  useEffect(() => {
    if (isInitialLoading) return;
    const container = scrollContainerRef.current;
    if (!container || !hasMore || isLoadingMoreRef.current) return;
    if (hasAutoFilledRef.current) return;
    if (container.scrollHeight <= container.clientHeight + 24) {
      hasAutoFilledRef.current = true;
      maybeLoadOlderMessages(false);
    }
  }, [messages.length, hasMore, isInitialLoading, maybeLoadOlderMessages]);

  const notifications: NotificationItem[] = messages.map((source) => {
    const message = localizeDigest(source, tx);
    const style = getNotificationStyle(message.type);
    return {
      id: message.id,
      title: message.title,
      body: buildNotificationBody(message, handleMarkRead),
      time: formatNotificationDateTime(message.sent_at),
      iconName: style.iconName,
      iconBg: style.iconBg,
      iconSize: style.iconSize,
      showUnreadDot: !message.is_read,
      dotTop: "2px",
      dotLeft: "32.5px",
      showCheck: !message.is_read,
      showClose: true,
    };
  });

  const retryButton = (
    <div className="flex shrink-0 flex-col items-center gap-2 rounded-xl border bg-white px-3 py-4 text-center text-sm text-[#234732]">
      <p role="alert">
        {failedPage === "older" ? tx("Couldn’t load older notifications.") : tx("Couldn’t load notifications.")}
      </p>
      <button
        type="button"
        className="min-h-11 scroll-my-28 rounded-xl bg-[#316443] px-5 font-semibold text-white hover:bg-[#245237]"
        onClick={() => {
          if (failedPage === "older") {
            void loadOlderMessages();
            return;
          }
          reloadFirst();
        }}
      >
        {tx("Retry")}
      </button>
    </div>
  );

  const handleMarkAllAsRead = () => {
    markAllMessagesRead({ channel, scope: scopeParam }).then(({ ok }) => {
      if (!ok || session !== currentInbox) return;
      const current = notificationsCache[scope];
      current.items = current.items.map((item) => ({ ...item, is_read: true }));
      const unreadCount = getUnreadCount(scope);
      if (unreadCount > 0) adjustUnreadCount(scope, -unreadCount);
      setMessages(current.items);
    }).catch((error) => {
      console.error("Failed to mark all as read:", error);
    });
  };

  function handleMarkRead(id: number) {
    setExpandedId(null);
    if (notificationsCache[scope].items.find((item) => item.id === id)?.is_read) return;
    markMessageRead(id).then(({ ok }) => {
      if (!ok || session !== currentInbox) return;
      const items = markCachedMessageRead(notificationsCache[scope], id);
      if (!items) return;
      adjustUnreadCount(scope, -1);
      setMessages(items);
    }).catch((error) => {
      console.error("Failed to mark message read:", error);
    });
  }

  const handleDelete = async (id: number) => {
    if (deletingId === id) return;
    setExpandedId(null);
    setDeletingId(id);
    try {
      const result = await deleteMessage(id);
      if (result.ok && session === currentInbox) {
        const current = notificationsCache[scope];
        const target = current.items.find((item) => item.id === id);
        if (!target) return;
        const nextItems = current.items.filter((item) => item.id !== id);
        const nextTotal = Math.max(0, current.total - 1);
        const more = nextItems.length < nextTotal;
        // Reload the last incomplete page so its newly shifted final row is not skipped.
        const upcomingPage = more ? Math.floor(nextItems.length / NOTIFICATIONS_PAGE_SIZE) + 1 : current.nextPage;
        syncCache(nextItems, nextTotal, upcomingPage, more);
        if (!target.is_read) adjustUnreadCount(scope, -1);
        setMessages(nextItems);
        setTotalCount(nextTotal);
        setHasMore(more);
      } else {
        console.error("Failed to delete message: ok=false");
      }
    } catch (error) {
      console.error("Failed to delete message:", error);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className={cn(
        "flex h-full min-h-0 w-full flex-col overflow-hidden",
        isGroomerVariant
          ? "bg-[#633479] px-[calc(20*var(--px393))] pb-[calc(112*var(--px393))] pt-[calc(8*var(--px393))] sm:px-5 sm:pb-28 sm:pt-2 lg:pb-0"
          : ""
      )}
    >
      <AccountContentContainer
        className={cn(
          "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden pb-8 lg:pb-0",
          isGroomerVariant ? "" : "px-6"
        )}
      >
        <div
          className={cn(
            "mb-3 flex shrink-0 flex-wrap items-center justify-between gap-x-2",
            isGroomerVariant && "sticky top-0 z-10 bg-[#633479]"
          )}
        >
            <h1 className={cn(
              "font-comfortaa text-[20px] font-bold text-[#4A3C2A]",
              isGroomerVariant && "leading-[22px] text-white"
            )}>
              {tx("Notifications")}
            </h1>
            {totalCount > 0 ? (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className={cn(
                  "group flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-transparent px-3 py-1 text-[#00A63E] hover:border-[#00A63E]",
                  isGroomerVariant && "text-[#6CC04A] hover:border-[#6CC04A]"
                )}
              >
                <Icon name="check-green" size={16} className="text-current" />
                <span className="font-comfortaa font-medium text-[12.25px] leading-[17.5px] text-current">
                  {tx("Mark all as read")}
                </span>
              </button>
            ) : null}
          </div>

          {!isGroomerVariant && <DigestSettings compact />}

          <div
            ref={scrollContainerRef}
            className="flex min-h-0 flex-1 w-full flex-col gap-4 overflow-y-auto pr-1"
          >
            {failedPage === "refresh" && retryButton}
            {isInitialLoading ? (
              <div className={cn("text-[#4A3C2A] text-sm py-4", isGroomerVariant && "text-white")}>{tx("Loading notifications...")}</div>
            ) : failedPage === "first" ? (
              retryButton
            ) : notifications.length === 0 && !hasMore ? (
              <div className={cn(
                "w-full rounded-xl border border-[rgba(0,0,0,0.10)] bg-[rgba(255,255,255,0.7)] px-[21px] py-[21px] shadow-[0px_1px_3px_0px_rgba(0,0,0,0.10),0px_1px_2px_-1px_rgba(0,0,0,0.10)]",
                isGroomerVariant && "border-[rgba(255,255,255,0.18)] bg-white"
              )}>
                <EmptyState />
              </div>
            ) : (
              <>
                {notifications.map((item) => {
                const isRead = messages.find((m) => m.id === item.id)?.is_read ?? true;
                const showReadAction = item.showCheck && !isRead;
                const showDeleteAction = item.showClose;
                const expanded = expandedId === item.id;
                return (
                  <div key={item.id} className="w-full shrink-0 [overflow-wrap:anywhere]">
                    <div className="hidden rounded-xl border border-[rgba(0,0,0,0.1)] bg-white px-[21px] py-[21px] shadow-[0px_1px_3px_0px_rgba(0,0,0,0.1),0px_1px_2px_0px_rgba(0,0,0,0.1)] sm:block">
                      <div className="flex gap-3.5">
                        <div className="relative size-10">
                          <div
                            className="flex size-10 items-center justify-center rounded-full"
                            style={{ backgroundColor: item.iconBg }}
                          >
                            <Icon name={item.iconName} size={item.iconSize} />
                          </div>
                          {item.showUnreadDot && !isRead && (
                            <span
                              className="absolute size-[7.2px] bg-[#EF4444] rounded-full"
                              style={{ top: item.dotTop, left: item.dotLeft }}
                            />
                          )}
                        </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h2 className="font-comfortaa font-bold text-[14px] leading-[17.5px] text-[#4A3C2A]">
                                  {item.title}
                                </h2>
                                <p className="mt-1 font-comfortaa text-[12.25px] leading-[17.5px] text-[#6A7282]">
                                  {tx(item.body)}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                              {item.showCheck && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkRead(item.id)}
                                  className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-[#00A63E] hover:text-[#008A2E]"
                                  aria-label={tx("Mark as read")}
                                >
                                  <Icon
                                    name="check-green"
                                    size={16}
                                    className="text-current"
                                  />
                                </button>
                              )}
                              {item.showClose && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(item.id)}
                                  disabled={deletingId === item.id}
                                  className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-[#EF4444] hover:text-[#D1202B]"
                                  aria-label={tx("Dismiss")}
                                >
                                  <Icon
                                    name="trash"
                                    size={16}
                                    className="text-current"
                                  />
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="mt-1.5">
                            <TimeStamp text={item.time} />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      className="sm:hidden relative"
                      onTouchStart={(event) => {
                        const touch = event.touches[0];
                        touchStartXRef.current = touch?.clientX ?? 0;
                        touchStartYRef.current = touch?.clientY ?? 0;
                      }}
                      onTouchEnd={(event) => {
                        const touch = event.changedTouches[0];
                        const endX = touch?.clientX ?? 0;
                        const endY = touch?.clientY ?? 0;
                        const deltaX = touchStartXRef.current - endX;
                        const deltaY = Math.abs(touchStartYRef.current - endY);
                        if (deltaX > 30 && deltaX > deltaY) {
                          setExpandedId(item.id);
                          return;
                        }
                        if (deltaX < -20 && -deltaX > deltaY) {
                          setExpandedId(null);
                        }
                      }}
                    >
                      <div className="rounded-[14px] border border-[rgba(0,0,0,0.08)] bg-white px-3 shadow-[0px_2px_8px_rgba(0,0,0,0.08)]">
                        <div className="flex gap-3 pt-3">
                          <div className="relative size-9">
                            <div
                              className="flex size-9 items-center justify-center rounded-full"
                              style={{ backgroundColor: item.iconBg }}
                            >
                              <Icon name={item.iconName} size={item.iconSize} />
                            </div>
                            {item.showUnreadDot && !isRead && (
                              <span
                                className="absolute size-1.5 rounded-full bg-[#EF4444]"
                                style={{ top: "2px", right: "2px" }}
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h2 className="font-comfortaa font-bold text-[14px] leading-[18px] text-[#4A3C2A]">
                              {item.title}
                            </h2>
                            <p className="mt-[3px] font-comfortaa text-[12px] leading-[16px] text-[#6A7282]">
                              {tx(item.body)}
                            </p>
                            <div className="flex items-center justify-between gap-1">
                              <TimeStamp text={item.time} />
                              <button
                                type="button"
                                aria-label={tx("Notification actions")}
                                aria-expanded={expanded}
                                onClick={() => setExpandedId(expanded ? null : item.id)}
                                className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-[#316443] aria-expanded:bg-[#EEF7EF]"
                              >
                                <Ellipsis size={20} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                        {expanded && (
                          <div
                            ref={mobileActions}
                            className="flex scroll-mt-20 scroll-mb-[calc(100px+env(safe-area-inset-bottom))] flex-wrap justify-end gap-x-2 border-t py-1 text-xs font-semibold"
                          >
                            {showReadAction && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(item.id)}
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[#316443]"
                              >
                                <Icon name="check-green" size={16} />
                                {tx("Mark as read")}
                              </button>
                            )}
                            {showDeleteAction && (
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                disabled={deletingId === item.id}
                                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[#B42318]"
                              >
                                <Icon name="trash" size={16} />
                                {tx("Delete")}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
                <div className="flex min-h-8 w-full shrink-0 items-center justify-center">
                  {isLoadingMore ? (
                    <div className={cn(loadMoreStatusClassName, "flex items-center justify-center gap-2")}>
                      <Spinner size={16} color="#DE6A07" showTrack trackOpacity={0.18} />
                      <div>{tx("Loading more notifications...")}</div>
                    </div>
                  ) : failedPage === "older" ? (
                    retryButton
                  ) : hasMore ? (
                    <button
                      type="button"
                      className="min-h-11 rounded-xl border border-[#CFDFD3] bg-white px-4 text-sm font-semibold text-[#316443] hover:bg-[#F6FAF5] disabled:cursor-wait disabled:opacity-50"
                      disabled={waitingForHead}
                      onClick={() => void loadOlderMessages()}
                    >
                      {tx("Load older notifications")}
                    </button>
                  ) : (
                    <div className={loadMoreStatusClassName}>{tx("No more notifications")}</div>
                  )}
                </div>
                <div ref={loadMoreSentinelRef} className="h-px w-full" aria-hidden="true" />
              </>
            )}
          </div>
      </AccountContentContainer>
    </div>
  );
}
