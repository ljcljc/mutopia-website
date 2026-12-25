import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PartnerOfferClaimOut } from "@/lib/api";
import CouponWallet from "./CouponWallet";

const coupon: PartnerOfferClaimOut = {
  id: 19,
  offer_id: 3,
  partner_name: "Example",
  offer_title: "Walk",
  description: "Saturday only",
  discount_label: "$10 off",
  minimum_spend: "30.00",
  claim_code: "FIXTUREONLY",
  pet_id: null,
  points_charged: 5,
  status: "active",
  claimed_at: "2026-01-01T12:00:00Z",
  expires_at: "2026-01-31T12:00:00Z",
  redeemed_at: null,
};
const props = () => ({
  claims: [coupon],
  loading: false,
  onRefresh: vi.fn(),
  page: 0,
  onPage: vi.fn(),
  hasMore: false,
});

afterEach(() => vi.useRealTimers());

describe("My Coupons", () => {
  it("keeps the code hidden until checkout and stops polling once the partner uses it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-12T12:00:00Z"));
    const input = props();
    const view = render(<CouponWallet {...input} />);
    expect(screen.queryByText(coupon.claim_code)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Show code at checkout"));
    expect(screen.getByText(coupon.claim_code)).toBeVisible();
    act(() => vi.advanceTimersByTime(15000));
    expect(input.onRefresh).toHaveBeenCalledTimes(2);
    view.rerender(<CouponWallet {...input} claims={[{ ...coupon, status: "redeemed" }]} />);
    expect(screen.getByText("Used", { selector: "span" })).toBeVisible();
    expect(screen.queryByText(coupon.claim_code)).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(20000));
    expect(input.onRefresh).toHaveBeenCalledTimes(2);
  });

  it("hides expired codes on an open screen and waits for the server to confirm a refund", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-31T11:59:59Z"));
    const input = props();
    const view = render(<CouponWallet {...input} />);
    fireEvent.click(screen.getByText("Show code at checkout"));
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.getByText("Expired")).toBeVisible();
    expect(screen.queryByText(coupon.claim_code)).not.toBeInTheDocument();
    expect(screen.queryByText(/Points returned/)).not.toBeInTheDocument();
    view.rerender(<CouponWallet {...input} claims={[{ ...coupon, status: "expired" }]} />);
    expect(screen.getByText("5 Paw Points returned")).toBeVisible();
  });

  it("never offers a code or a return of points for a free expired coupon", () => {
    const input = props();
    render(
      <CouponWallet {...input} hasMore claims={[{ ...coupon, points_charged: 0, status: "expired" }]} />
    );
    expect(screen.getByText("Free coupon")).toBeVisible();
    expect(screen.queryByText("Show code at checkout")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Next"));
    expect(input.onPage).toHaveBeenCalledWith(1);
  });
});
