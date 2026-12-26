import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BoostHistory from "./BoostHistory";
import { OfferResults, PromotionSummary } from "./PromotionResults";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ getPartnerBoostBalance: load }));

const metrics = { unique_reach: 5, claims: 4, redemptions: 1, boost_credits_spent: 2 };
const entry = (id: number, credits_delta = 5) => ({
  id, credits_delta, description: "Activity " + id, event_type: "service", created_at: "2026-12-25T03:00:00Z",
});
const first = { items: [entry(10), entry(9, -2)], has_more: true, next_before_id: 9 };
const more = () => fireEvent.click(screen.getByRole("button", { name: "Load older activity" }));

afterEach(() => { cleanup(); load.mockReset(); });

describe("Partner promotion results", () => {
  it("keeps views distinct from people and charges on the existing endpoint", () => {
    render(<OfferResults metrics={metrics} />);
    expect(screen.getByText("Qualified views").parentElement?.textContent).toBe("Qualified views5");
    expect(screen.getByText("Boost Credits used").parentElement?.textContent).toBe("Boost Credits used2");
    expect(screen.queryByText("Unique viewers")).toBeNull();
    expect(screen.getByText("25%")).toBeTruthy();
    expect(screen.queryByText(/expired unused/)).toBeNull();
  });

  it("shows consistent optional counts for one offer, never sums people across offers", () => {
    const m = { ...metrics, active_claims: 2, expired_claims: 1, distinct_viewers: 3 };
    const { rerender } = render(<OfferResults metrics={m} />);
    expect(screen.getByText("2 still valid · 1 expired unused")).toBeTruthy();
    expect(screen.getByText("Unique viewers").parentElement?.textContent).toBe("Unique viewers3");
    rerender(<OfferResults metrics={{ ...m, expired_claims: 2, distinct_viewers: 12 }} />);
    expect(screen.queryByText(/expired unused|Unique viewers/)).toBeNull();
    rerender(<PromotionSummary offers={[{ metrics: m }, { metrics: { ...m, claims: 1, redemptions: 1 } }]} />);
    expect(screen.queryByText("Unique viewers")).toBeNull();
    expect(screen.getByText("2 of 5 claimed coupons used")).toBeTruthy();
    expect(screen.getByText("40%")).toBeTruthy();
  });

  it("does not fake zeroes, partial totals, or a rate for zero claims", () => {
    const { rerender } = render(<OfferResults />);
    expect(screen.getByText(/unavailable/)).toBeTruthy();
    rerender(<OfferResults metrics={{ ...metrics, claims: 0, redemptions: 0 }} />);
    expect(screen.getByText("No coupons claimed yet.")).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
    rerender(<OfferResults metrics={{ ...metrics, redemptions: 5 }} />);
    expect(screen.getByText(/unavailable/)).toBeTruthy();
    rerender(<PromotionSummary offers={[{}, { metrics }]} />);
    expect(screen.getByText(/Totals unavailable/)).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });
});

describe("Partner credit activity", () => {
  it("filters 50 legacy entries without implying an older page or changing totals", () => {
    const items = Array.from({ length: 50 }, (_, i) => entry(60 - i, i ? 1 : -5));
    render(<BoostHistory partnerId={1} first={{ items }} />);
    expect(screen.getByText(/Most recent 50 entries/)).toBeTruthy();
    expect(screen.queryByText("Load older activity")).toBeNull();
    fireEvent.click(screen.getByText("Used"));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("49 added · 5 used")).toBeTruthy();
    expect(screen.getByText("Activity 60").querySelector("time")?.textContent).toMatch(/24/);
    fireEvent.click(screen.getByText("Added"));
    expect(screen.getAllByRole("listitem")).toHaveLength(49);
  });

  it("retries a failed page, counts overlapping entries once and stops at the end", async () => {
    load.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
      items: [entry(9, -2), entry(8)], has_more: false, next_before_id: null,
    });
    render(<BoostHistory partnerId={1} first={first} theme="purple" />);
    more();
    fireEvent.click(await screen.findByText("Retry older activity"));
    expect(await screen.findByText("10 added · 2 used")).toBeTruthy();
    expect(load.mock.calls).toEqual([[9], [9]]);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByText("Load older activity")).toBeNull();
  });

  it("ignores a stale page after changing partners, and disallows overlapping requests", async () => {
    let finish!: (value: unknown) => void;
    load.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { rerender } = render(<BoostHistory partnerId={1} first={first} />);
    more();
    fireEvent.click(screen.getByText("Loading…"));
    expect(load).toHaveBeenCalledTimes(1);
    rerender(<BoostHistory partnerId={2} first={{ items: [entry(20)] }} />);
    await act(async () => finish({ items: [entry(7)], has_more: false }));
    expect(screen.queryByText("Activity 7")).toBeNull();
    expect(screen.getByText("Activity 20")).toBeTruthy();
  });

  it("stops when a cursor would repeat, preserving visible activity", async () => {
    load.mockResolvedValueOnce({ items: [entry(8)], has_more: true, next_before_id: 9 });
    render(<BoostHistory partnerId={1} first={first} />);
    more();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});
