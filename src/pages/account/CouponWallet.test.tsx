import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PartnerOfferClaimOut } from "@/lib/api";
import { setLanguage } from "@/i18n/language";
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
  confirmedRefresh: 0,
  onRefresh: vi.fn().mockReturnValue(1),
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
    expect(screen.queryByText(coupon.claim_code)).toBeNull();
    view.rerender(<CouponWallet {...input} confirmedRefresh={1} />);
    expect(screen.getByText(coupon.claim_code)).toBeVisible();
    act(() => vi.advanceTimersByTime(15000));
    expect(input.onRefresh).toHaveBeenCalledTimes(2);
    view.rerender(
      <CouponWallet {...input} claims={[{ ...coupon, status: "redeemed" }]} />
    );
    expect(screen.getByText("Used", { selector: "span" })).toBeVisible();
    expect(screen.queryByText(coupon.claim_code)).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(20000));
    expect(input.onRefresh).toHaveBeenCalledTimes(2);
  });

  it("waits for the requested check and never reveals an old response after hiding the wallet", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-12T12:00:00Z"));
    const input = props();
    input.onRefresh.mockReturnValue(4);
    const view = render(<CouponWallet {...input} />);
    fireEvent.click(screen.getByText("Show code at checkout"));
    view.rerender(<CouponWallet {...input} confirmedRefresh={3} />);
    expect(screen.queryByText(coupon.claim_code)).toBeNull();
    expect(screen.getByText("Checking this coupon…")).toBeVisible();
    act(() => vi.advanceTimersByTime(31000));
    expect(input.onRefresh).toHaveBeenCalledOnce();
    fireEvent(window, new Event("pagehide"));
    view.rerender(<CouponWallet {...input} confirmedRefresh={4} />);
    expect(screen.queryByText(coupon.claim_code)).toBeNull();
    expect(screen.getByText("Show code at checkout")).toBeVisible();
  });

  it.each(["offline", "pagehide", "visibilitychange"])("closes a confirmed code on %s", (event) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-12T12:00:00Z"));
    const input = props();
    const view = render(<CouponWallet {...input} />);
    fireEvent.click(screen.getByText("Show code at checkout"));
    view.rerender(<CouponWallet {...input} confirmedRefresh={1} />);
    expect(screen.getByText(coupon.claim_code)).toBeVisible();
    if (event === "visibilitychange") {
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      try { fireEvent(document, new Event(event)); } finally { hidden.mockRestore(); }
    } else fireEvent(window, new Event(event));
    expect(screen.queryByText(coupon.claim_code)).toBeNull();
    act(() => vi.advanceTimersByTime(30000));
    expect(input.onRefresh).toHaveBeenCalledOnce();
  });

  it("keeps the partner name intact and localizes checkout and disputed points", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-12T12:00:00Z"));
    const input = props();
    input.claims[0] = { ...coupon, partner_name: "For You" };
    const view = render(<CouponWallet {...input} />);
    fireEvent.click(screen.getByText("Show code at checkout"));
    view.rerender(<CouponWallet {...input} confirmedRefresh={1} />);
    try {
      act(() => setLanguage("zh"));
      expect(screen.getByText("请向 For You 出示此券码")).toBeVisible();
      view.rerender(<CouponWallet {...input} claims={[{ ...coupon, status: "expired", points_return_status: "review" }]} />);
      expect(screen.getByText(/尚未确认 5 爪印积分是否已退回/)).toBeVisible();
      act(() => setLanguage("fr"));
      expect(screen.getByText(/retour de 5 points Patte/)).toBeVisible();
    } finally {
      act(() => setLanguage("en"));
    }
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
    view.rerender(
      <CouponWallet {...input} claims={[{ ...coupon, status: "expired", points_return_status: "returned" }]} />
    );
    expect(screen.getByText("5 Paw Points returned")).toBeVisible();
  });

  it.each([undefined, "review"] as const)("only claims a return with a matching receipt (%s)", (state) => {
    render(
      <CouponWallet
        {...props()}
        claims={[{ ...coupon, status: "expired", points_return_status: state }]}
      />
    );
    expect(screen.queryByText(/Paw Points returned/)).not.toBeInTheDocument();
    expect(screen.getByText(/couldn’t verify the return of 5 Paw Points/)).toBeVisible();
    expect(screen.getByRole("link", { name: /request a review/ })).toHaveAttribute("href", "/account/rewards");
    expect(screen.queryByText(/Show code at checkout/)).toBeNull();
  });

  it("requests one server refresh for a batch expiring together, even on a stale response", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-31T11:59:59Z"));
    const input = props();
    input.claims.push({ ...coupon, id: 22, points_charged: 0 });
    const view = render(<CouponWallet {...input} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(input.onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Ready to use")).toBeNull();
    expect(screen.queryByText(/Paw Points returned/)).toBeNull();
    view.rerender(<CouponWallet {...input} claims={[...input.claims]} />);
    fireEvent.focus(window);
    expect(input.onRefresh).toHaveBeenCalledTimes(1);
    view.rerender(
      <CouponWallet
        {...input}
        claims={input.claims.map((item) => ({ ...item, status: "expired", points_return_status: "returned" }))}
      />
    );
    expect(screen.getByText("5 Paw Points returned")).toBeVisible();
    expect(screen.getByText("Free coupon")).toBeVisible();
  });

  it("reschedules a long-lived coupon and checks again on focus", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
    const input = props();
    render(<CouponWallet {...input} />);
    act(() => vi.advanceTimersByTime(2147483647));
    expect(screen.getByText("Ready to use")).toBeVisible();
    expect(input.onRefresh).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2026-02-01T12:00:00Z"));
    fireEvent.focus(window);
    expect(screen.queryByText("Show code at checkout")).toBeNull();
    expect(input.onRefresh).toHaveBeenCalledTimes(1);
  });
  it.each(["", "   "])("does not present an unverified coupon as ready when its code is %j", (code) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-12T12:00:00Z"));
    const input = props();
    const view = render(<CouponWallet {...input} />);
    fireEvent.click(screen.getByText("Show code at checkout"));
    view.rerender(<CouponWallet {...input} confirmedRefresh={1} />);
    expect(screen.getByText(coupon.claim_code)).toBeVisible();

    const unavailable = { ...coupon, claim_code: code, can_book_visit: true };
    view.rerender(<CouponWallet {...input} claims={[unavailable]} confirmedRefresh={2} />);
    expect(screen.getByText("Check status")).toBeVisible();
    expect(screen.getByText(/No coupon code is available/)).toBeVisible();
    expect(screen.queryByText(/Ready to use|Show code at checkout|Expired|Paw Points returned/)).toBeNull();
    expect(screen.queryByText(coupon.claim_code)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    try {
      act(() => setLanguage("zh"));
      expect(screen.getByText(/暂时无法显示券码/)).toBeVisible();
      act(() => setLanguage("fr"));
      expect(screen.getByText(/Le code du coupon est indisponible/)).toBeVisible();
    } finally {
      act(() => setLanguage("en"));
    }
    view.rerender(<CouponWallet {...input} confirmedRefresh={3} />);
    expect(screen.getByText("Ready to use")).toBeVisible();
    expect(screen.queryByText(coupon.claim_code)).toBeNull();
  });

  it("keeps an invalid deadline unavailable without falsely claiming a refund", () => {
    render(
      <CouponWallet
        {...props()}
        claims={[{ ...coupon, expires_at: "invalid" }]}
      />
    );
    expect(screen.getByText("Check status")).toBeVisible();
    expect(
      screen.queryByText(
        /Invalid Date|Expired|Paw Points returned|Show code at checkout/
      )
    ).toBeNull();
  });

  it("accepts a completed redemption instead of promising points after the deadline", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-31T11:59:59Z"));
    const input = props();
    const view = render(<CouponWallet {...input} />);
    act(() => vi.advanceTimersByTime(1100));
    view.rerender(
      <CouponWallet {...input} claims={[{ ...coupon, status: "redeemed" }]} />
    );
    expect(screen.getByText("Used", { selector: "span" })).toBeVisible();
    expect(screen.getByText("5 Paw Points spent")).toBeVisible();
    expect(screen.queryByText(/Paw Points returned/)).toBeNull();
  });

  it("never offers a code or a return of points for a free expired coupon", () => {
    const input = props();
    render(
      <CouponWallet
        {...input}
        hasMore
        claims={[{ ...coupon, points_charged: 0, status: "expired" }]}
      />
    );
    expect(screen.getByText("Free coupon")).toBeVisible();
    expect(screen.queryByText("Show code at checkout")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Next"));
    expect(input.onPage).toHaveBeenCalledWith(1);
  });
});
