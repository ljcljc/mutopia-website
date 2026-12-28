import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { useBookingRequestClock } from "./useBookingRequestClock";
import { bookingRequestExpiry } from "./bookingRequestExpiry";

const created_at = "2026-12-01T00:00:00Z";
const deadline = Date.parse("2026-12-04T00:00:00Z");

it("expires at exactly 72 hours with a legacy invitation", () => {
  expect(bookingRequestExpiry({ created_at }, deadline - 1).label).toBe("Expire in 1 hour");
  expect(bookingRequestExpiry({ created_at }, deadline).expired).toBe(true);
});

it("uses the original server deadline after redispatch", () => {
  const request = { created_at: "2026-12-03T00:00:00Z", expires_at: new Date(deadline).toISOString() };
  expect(bookingRequestExpiry(request, deadline).expired).toBe(true);
});

it("keeps valid proposals awaiting client confirmation", () => {
  expect(bookingRequestExpiry({ created_at, invitation_status: "accepted", expires_at: null }, deadline).expired).toBe(false);
});

it("removes a request at its deadline without waiting for the minute tick", () => {
  vi.useFakeTimers();
  vi.setSystemTime(deadline - 1000);
  const { result, unmount } = renderHook(() => {
    const [now, setNow] = useState(() => new Date());
    const expiry = bookingRequestExpiry({ created_at }, now.getTime());
    useBookingRequestClock(expiry.deadline ?? Infinity, now, setNow);
    return expiry.expired;
  });
  try {
    expect(result.current).toBe(false);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(result.current).toBe(true);
  } finally {
    unmount();
    vi.useRealTimers();
  }
});
