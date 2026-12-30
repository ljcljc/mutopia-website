import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCurrentListings, type PublicWindow } from "./useCurrentListings";

const now = "2026-12-24T01:00:00Z";
const deal: PublicWindow = { kind: "deal", starts_at: null, ends_at: "2026-12-24T01:02:00Z" };
const walk: PublicWindow = { kind: "activity", starts_at: "2026-12-24T01:03:00Z", ends_at: null };

describe("fresh public listings", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });
  afterEach(() => vi.useRealTimers());

  it("removes each deal or activity at its own cutoff even without another response", () => {
    const { result } = renderHook(() => useCurrentListings([deal, walk]));
    expect(result.current).toEqual([deal, walk]);
    act(() => vi.advanceTimersByTime(120000));
    expect(result.current).toEqual([walk]);
    act(() => vi.advanceTimersByTime(60000));
    expect(result.current).toEqual([]);
  });

  it("honours a shorter verification window and uses its replacement after a refresh", () => {
    const early = { ...walk, visible_until: "2026-12-24T01:01:00Z" };
    const { result, rerender } = renderHook((items: PublicWindow[]) => useCurrentListings(items), {
      initialProps: [early] as PublicWindow[],
    });
    act(() => vi.advanceTimersByTime(60000));
    expect(result.current).toEqual([]);
    rerender([walk]);
    expect(result.current).toEqual([walk]);
    vi.setSystemTime(new Date(walk.starts_at!));
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(result.current).toEqual([]);
  });

  it.each(["focus", "pageshow"])("hides a started activity on %s after a suspended timer", event => {
    const { result } = renderHook(() => useCurrentListings([walk]));
    vi.setSystemTime(new Date(walk.starts_at!));
    act(() => { window.dispatchEvent(new Event(event)); });
    expect(result.current).toEqual([]);
  });

  it("rejects malformed windows and cannot extend an expired deal", () => {
    const { result } = renderHook(() => useCurrentListings([
      { ...deal, ends_at: now, visible_until: walk.starts_at! },
      { ...deal, ends_at: null },
      { ...walk, visible_until: "invalid" },
    ]));
    expect(result.current).toEqual([]);
  });
});
