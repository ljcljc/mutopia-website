import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recordLocalOfferReach } from "@/lib/api";
import { useOfferReach } from "./useOfferReach";

vi.mock("@/lib/api", () => ({ recordLocalOfferReach: vi.fn().mockResolvedValue({ counted: true }) }));

const oldStamp = "2026-12-27T12:00:00.123456Z";
const newStamp = "2026-12-27T12:00:00.123457Z";
const callbacks: Array<() => void> = [];

function Card({ stamp, promoted }: { stamp?: string; promoted?: boolean }) {
  const ref = useOfferReach(8, 4, true, stamp, promoted);
  return <article ref={ref}>New offer</article>;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: (entries: Partial<IntersectionObserverEntry>[]) => void) {
      callbacks.push(() => cb([{ isIntersecting: true, intersectionRatio: 0.5 }]));
    }
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  });
});

afterEach(() => {
  cleanup();
  callbacks.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("discards queued visibility and requires a fresh second after a promotion changes", () => {
  const { rerender } = render(<Card stamp={oldStamp} promoted={false} />);
  callbacks[0]();
  vi.advanceTimersByTime(800);
  rerender(<Card stamp={newStamp} promoted />);
  callbacks[0]();
  callbacks[1]();
  vi.advanceTimersByTime(999);
  expect(recordLocalOfferReach).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(recordLocalOfferReach).toHaveBeenCalledExactlyOnceWith(8, 4, newStamp, true);
});

it("does not report an incomplete snapshot, and observes edits to a reported card", () => {
  const { rerender } = render(<Card stamp={oldStamp} />);
  rerender(<Card promoted />);
  expect(callbacks).toHaveLength(0);
  rerender(<Card stamp={oldStamp} promoted />);
  callbacks[0]();
  vi.advanceTimersByTime(1000);
  rerender(<Card stamp={newStamp} promoted />);
  callbacks[1]();
  vi.advanceTimersByTime(1000);
  expect(recordLocalOfferReach).toHaveBeenCalledTimes(2);
  expect(recordLocalOfferReach).toHaveBeenLastCalledWith(8, 4, newStamp, true);
});
