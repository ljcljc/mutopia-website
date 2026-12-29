import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAuthStore } from "@/components/auth/authStore";
import { getMessageUnreadSummary, type MeOut, type MessageUnreadSummaryOut } from "@/lib/api";
import {
  adjustUnreadCount, getUnreadCount, resetUnreadSummaries,
  subscribeToUnreadSummary, useMessageUnreadStore,
} from "./messageUnreadStore";

vi.mock("@/lib/api", () => ({ getMessageUnreadSummary: vi.fn() }));

function login(id: string | null) {
  useAuthStore.setState({ userInfo: id ? { id } as MeOut : null });
}

function pendingCount() {
  let resolve!: (summary: MessageUnreadSummaryOut) => void;
  const promise = new Promise<MessageUnreadSummaryOut>((done) => { resolve = done; });
  vi.mocked(getMessageUnreadSummary).mockReturnValueOnce(promise);
  return async (count: number) => {
    resolve({ unread_count: count, scope: "user", has_unread: count > 0 });
    await promise;
    await Promise.resolve();
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  login("owner-one");
});

afterEach(() => {
  resetUnreadSummaries();
  login(null);
  vi.useRealTimers();
});

it("does not restore a previous household's red dot after signing out", async () => {
  const old = pendingCount();
  subscribeToUnreadSummary("user");
  login(null);
  resetUnreadSummaries();
  await old(4);
  expect(getUnreadCount("user")).toBe(0);
  expect(useMessageUnreadStore.getState().summaries.user.isInitialized).toBe(false);
});

it("clears all scopes on a direct switch and keeps the new poll in flight", async () => {
  const old = pendingCount();
  const current = pendingCount();
  subscribeToUnreadSummary("user");
  const { applySummary } = useMessageUnreadStore.getState();
  applySummary("groomer", 3);
  applySummary("all", 4);
  login("owner-two");
  expect(getUnreadCount("groomer")).toBe(0);
  expect(getUnreadCount("all")).toBe(0);
  expect(getMessageUnreadSummary).toHaveBeenCalledTimes(2);
  await old(11);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(getMessageUnreadSummary).toHaveBeenCalledTimes(2);
  expect(getUnreadCount("user")).toBe(0);
  expect(useMessageUnreadStore.getState().summaries.user.isLoading).toBe(true);
  await current(2);
  expect(getUnreadCount("user")).toBe(2);
});

it("does not restore a dot from a poll started before the user read the last message", async () => {
  const { applySummary } = useMessageUnreadStore.getState();
  applySummary("user", 1);
  applySummary("all", 3);
  const old = pendingCount();
  subscribeToUnreadSummary("user");
  adjustUnreadCount("user", -1);
  await old(1);
  expect(getUnreadCount("user")).toBe(0);
  expect(getUnreadCount("all")).toBe(2);
  expect(useMessageUnreadStore.getState().summaries.user.isLoading).toBe(false);
});

it("shares one poll per scope and resumes polling after a switch back to the same id", async () => {
  vi.useFakeTimers();
  const old = pendingCount();
  const current = pendingCount();
  const later = pendingCount();
  const one = subscribeToUnreadSummary("user");
  const two = subscribeToUnreadSummary("user");
  expect(getMessageUnreadSummary).toHaveBeenCalledTimes(1);
  login(null);
  login("owner-one");
  await current(1);
  await old(5);
  expect(getUnreadCount("user")).toBe(1);
  one();
  await vi.advanceTimersByTimeAsync(60_000);
  await later(0);
  expect(getMessageUnreadSummary).toHaveBeenCalledTimes(3);
  expect(getUnreadCount("user")).toBe(0);
  two();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(getMessageUnreadSummary).toHaveBeenCalledTimes(3);
});
