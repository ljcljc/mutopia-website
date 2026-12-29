import { useEffect } from "react";
import { create } from "zustand";
import { useAuthStore } from "@/components/auth/authStore";
import { getMessageUnreadSummary, type MessageScope } from "@/lib/api";

type ScopeState = {
  unreadCount: number;
  hasUnread: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  lastSyncedAt: number | null;
};

type MessageUnreadState = {
  summaries: Record<MessageScope, ScopeState>;
  setLoading: (scope: MessageScope, isLoading: boolean) => void;
  applySummary: (scope: MessageScope, unreadCount: number) => void;
  adjustUnreadCount: (scope: MessageScope, delta: number) => void;
  reset: () => void;
};

const POLL_INTERVAL_MS = 60_000;

const createScopeState = (): ScopeState => ({
  unreadCount: 0,
  hasUnread: false,
  isLoading: false,
  isInitialized: false,
  lastSyncedAt: null,
});

const initialSummaries = (): Record<MessageScope, ScopeState> => ({
  user: createScopeState(),
  groomer: createScopeState(),
  all: createScopeState(),
});

export const useMessageUnreadStore = create<MessageUnreadState>((set) => ({
  summaries: initialSummaries(),
  setLoading: (scope, isLoading) =>
    set((state) => ({
      summaries: {
        ...state.summaries,
        [scope]: {
          ...state.summaries[scope],
          isLoading,
        },
      },
    })),
  applySummary: (scope, unreadCount) =>
    set((state) => ({
      summaries: {
        ...state.summaries,
        [scope]: {
          ...state.summaries[scope],
          unreadCount,
          hasUnread: unreadCount > 0,
          isLoading: false,
          isInitialized: true,
          lastSyncedAt: Date.now(),
        },
      },
    })),
  adjustUnreadCount: (scope, delta) =>
    set((state) => {
      const nextSummaries = { ...state.summaries };
      const updateScope = (targetScope: MessageScope) => {
        const current = nextSummaries[targetScope];
        if (!current.isInitialized) {
          // No baseline yet. Invalidate the pending snapshot, without guessing
          // whether the server already counted this read.
          if (current.isLoading) nextSummaries[targetScope] = { ...current };
          return;
        }
        const unreadCount = Math.max(0, current.unreadCount + delta);
        nextSummaries[targetScope] = {
          ...current,
          unreadCount,
          hasUnread: unreadCount > 0,
          lastSyncedAt: Date.now(),
        };
      };
      updateScope(scope);
      if (scope !== "all") updateScope("all");
      return { summaries: nextSummaries };
    }),
  reset: () => set({ summaries: initialSummaries() }),
}));

let inFlightRequests = new Map<MessageScope, Promise<void>>();
const pollTimers = new Map<MessageScope, number>();
const subscribers = new Map<MessageScope, number>();
let visibilityListenerAttached = false;

function resetInboxSession() {
  // A late response, including one from an earlier sign-in to the same account,
  // must neither overwrite counts nor clear the next session's pending request.
  inFlightRequests = new Map();
  useMessageUnreadStore.getState().reset();
}

useAuthStore.subscribe((state, previous) => {
  if (state.userInfo?.id === previous.userInfo?.id) return;
  resetInboxSession();
  if (state.userInfo?.id) {
    for (const scope of subscribers.keys()) void refreshUnreadSummary(scope);
  }
});

async function refreshUnreadSummary(scope: MessageScope): Promise<void> {
  if (!useAuthStore.getState().userInfo?.id) return;
  const pending = inFlightRequests;
  const existing = pending.get(scope);
  if (existing) return existing;

  let refreshInitial = false;
  const request = (async () => {
    const store = useMessageUnreadStore;
    store.getState().setLoading(scope, true);
    const before = store.getState().summaries[scope];
    try {
      const summary = await getMessageUnreadSummary({ channel: "in_app", scope });
      if (pending !== inFlightRequests) return;
      // A confirmed read or dismissal while polling is newer than this snapshot.
      if (before === store.getState().summaries[scope] && summary.scope === scope) {
        store.getState().applySummary(scope, summary.unread_count);
      }
    } catch {
      // Keep the last confirmed value until the next poll.
    } finally {
      const current = store.getState().summaries[scope];
      if (pending === inFlightRequests && current.isLoading) {
        refreshInitial = !current.isInitialized && current !== before;
        store.getState().setLoading(scope, false);
      }
    }
  })();

  pending.set(scope, request);
  try {
    await request;
  } finally {
    pending.delete(scope);
    if (refreshInitial && pending === inFlightRequests && subscribers.has(scope)) {
      void refreshUnreadSummary(scope);
    }
  }
}

function startPolling(scope: MessageScope) {
  if (pollTimers.has(scope)) return;
  void refreshUnreadSummary(scope);
  const timerId = window.setInterval(() => {
    void refreshUnreadSummary(scope);
  }, POLL_INTERVAL_MS);
  pollTimers.set(scope, timerId);
}

function stopPolling(scope: MessageScope) {
  const timerId = pollTimers.get(scope);
  if (timerId !== undefined) {
    window.clearInterval(timerId);
    pollTimers.delete(scope);
  }
}

function handleVisibilityChange() {
  if (document.visibilityState !== "visible") return;
  for (const [scope, count] of subscribers.entries()) {
    if (count > 0) void refreshUnreadSummary(scope);
  }
}

function ensureVisibilityListener() {
  if (visibilityListenerAttached || typeof document === "undefined") return;
  document.addEventListener("visibilitychange", handleVisibilityChange);
  visibilityListenerAttached = true;
}

function cleanupVisibilityListener() {
  const hasActiveSubscribers = Array.from(subscribers.values()).some((count) => count > 0);
  if (!hasActiveSubscribers && visibilityListenerAttached && typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    visibilityListenerAttached = false;
  }
}

export function subscribeToUnreadSummary(scope: MessageScope): () => void {
  subscribers.set(scope, (subscribers.get(scope) ?? 0) + 1);
  ensureVisibilityListener();
  startPolling(scope);

  return () => {
    const currentCount = subscribers.get(scope) ?? 0;
    if (currentCount <= 1) {
      subscribers.delete(scope);
      stopPolling(scope);
    } else {
      subscribers.set(scope, currentCount - 1);
    }
    cleanupVisibilityListener();
  };
}

export function useUnreadSummary(scope: MessageScope) {
  const summary = useMessageUnreadStore((state) => state.summaries[scope]);

  useEffect(() => subscribeToUnreadSummary(scope), [scope]);

  return summary;
}

export function adjustUnreadCount(scope: MessageScope, delta: number) {
  useMessageUnreadStore.getState().adjustUnreadCount(scope, delta);
}

export function getUnreadCount(scope: MessageScope): number {
  return useMessageUnreadStore.getState().summaries[scope].unreadCount;
}

export function resetUnreadSummaries() {
  for (const timerId of pollTimers.values()) {
    window.clearInterval(timerId);
  }
  pollTimers.clear();
  subscribers.clear();
  cleanupVisibilityListener();
  resetInboxSession();
}
