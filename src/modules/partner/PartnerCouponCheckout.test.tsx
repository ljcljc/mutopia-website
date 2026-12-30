import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkPartnerOfferCode,
  redeemPartnerOfferCode,
  type PartnerCouponReview,
} from "@/lib/api";
import PartnerCouponCheckout from "./PartnerCouponCheckout";

vi.mock("@/lib/api", () => ({
  checkPartnerOfferCode: vi.fn(),
  redeemPartnerOfferCode: vi.fn(),
}));

const review: PartnerCouponReview = {
  id: 11,
  offer_id: 7,
  partner_name: "Shop",
  offer_title: "Weekend walk",
  discount_label: "$5 off",
  description: "One per customer",
  minimum_spend: "15.00",
  status: "active",
  expires_at: "2027-01-20T11:00:00Z",
  redeemed_at: null,
};
function start(onRedeemed = vi.fn()) {
  render(<PartnerCouponCheckout onRedeemed={onRedeemed} />);
  fireEvent.change(screen.getByLabelText("Customer coupon code"), {
    target: { value: "  test code  " },
  });
  fireEvent.click(screen.getByText("Check code"));
  return onRedeemed;
}
describe("Partner coupon checkout", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(checkPartnerOfferCode).mockResolvedValue({
      ...review,
      expires_at: new Date(Date.now() + 86400000).toISOString(),
    });
  });
  describe("checkout deadlines", () => {
    const now = new Date("2026-12-25T18:59:59Z");
    const deadline = new Date(now.getTime() + 1000);
    const expiring = { ...review, expires_at: deadline.toISOString() };

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(now);
      vi.mocked(checkPartnerOfferCode).mockResolvedValue(expiring);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("retires an open review at the deadline without confirming a discount", async () => {
      start();
      await act(async () => {});
      expect(screen.getByText(/Valid coupon/)).toBeVisible();
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole("alert")).toHaveTextContent(/expired/i);
      expect(screen.queryByText(/Valid coupon/)).toBeNull();
      expect(screen.queryByText(/Discount applied/)).toBeNull();
      expect(redeemPartnerOfferCode).not.toHaveBeenCalled();
      fireEvent.click(screen.getByText("Check another coupon"));
      expect(screen.getByLabelText("Customer coupon code")).toHaveValue("");
    });

    it("checks the time again on click even if the browser delayed the timer", async () => {
      start();
      await act(async () => {});
      vi.setSystemTime(deadline);
      await act(async () => {
        fireEvent.click(screen.getByText(/Discount applied/));
      });
      expect(redeemPartnerOfferCode).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent(/expired/i);
    });

    it("rechecks the deadline when returning from another app", async () => {
      start();
      await act(async () => {});
      vi.setSystemTime(deadline);
      fireEvent.focus(window);
      expect(screen.queryByText(/Discount applied/)).toBeNull();
      expect(screen.getByRole("alert")).toHaveTextContent(/expired/i);
    });

    it.each(["invalid", "2026-12-24T12:00:00Z"])(
      "never offers an unusable deadline (%s)",
      async (expires_at) => {
        vi.mocked(checkPartnerOfferCode).mockResolvedValueOnce({
          ...review,
          expires_at,
        });
        start();
        await act(async () => {});
        expect(screen.queryByText(/Valid coupon/)).toBeNull();
        expect(screen.queryByText(/Discount applied/)).toBeNull();
        expect(screen.getByRole("alert")).toBeVisible();
      }
    );

    it("waits for the server when a confirmation crosses the cutoff", async () => {
      let complete!: (value: PartnerCouponReview) => void;
      vi.mocked(redeemPartnerOfferCode).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          })
      );
      const done = vi.fn();
      start(done);
      await act(async () => {});
      fireEvent.click(screen.getByText(/Discount applied/));
      act(() => vi.advanceTimersByTime(1100));
      expect(screen.getByText("Confirming…")).toBeVisible();
      expect(screen.queryByRole("alert")).toBeNull();
      await act(async () => complete({ ...expiring, status: "redeemed", redeemed_at: now.toISOString() }));
      expect(screen.getByText("Coupon redeemed")).toBeVisible();
      expect(done).toHaveBeenCalledTimes(1);
    });

    it("does not accept a confirmation for a different claim", async () => {
      vi.mocked(redeemPartnerOfferCode).mockResolvedValue({
        ...review,
        status: "redeemed",
        id: 12,
      });
      const done = vi.fn();
      start(done);
      await act(async () => {});
      await act(async () => {
        fireEvent.click(screen.getByText(/Discount applied/));
      });
      expect(done).not.toHaveBeenCalled();
      expect(screen.queryByText("Coupon redeemed")).toBeNull();
      expect(screen.getByRole("alert")).toBeVisible();
    });
  });
  it("shows original terms before redemption and lets the cashier back out", async () => {
    const onRedeemed = start();
    expect(await screen.findByText("Minimum spend $15.00 CAD")).toBeVisible();
    expect(checkPartnerOfferCode).toHaveBeenCalledWith("TESTCODE");
    expect(screen.getByText("One per customer")).toBeVisible();
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByLabelText("Customer coupon code")).toHaveValue("");
    expect(redeemPartnerOfferCode).not.toHaveBeenCalled();
    expect(onRedeemed).not.toHaveBeenCalled();
  });
  it("confirms the checked coupon once and updates partner totals", async () => {
    const snapshot = { ...review, expires_at: new Date(Date.now() + 86400000).toISOString() };
    vi.mocked(checkPartnerOfferCode).mockResolvedValueOnce(snapshot);
    vi.mocked(redeemPartnerOfferCode).mockResolvedValue({
      ...snapshot,
      status: "redeemed",
      redeemed_at: new Date().toISOString(),
    });
    const onRedeemed = start();
    const confirm = await screen.findByText("Discount applied · mark used");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(await screen.findByText("Coupon redeemed")).toBeVisible();
    expect(redeemPartnerOfferCode).toHaveBeenCalledWith("TESTCODE", 11);
    expect(redeemPartnerOfferCode).toHaveBeenCalledTimes(1);
    expect(onRedeemed).toHaveBeenCalledTimes(1);
  });
  it("requires another check if the coupon expires while the bill is being adjusted", async () => {
    vi.mocked(redeemPartnerOfferCode).mockRejectedValue(
      new Error("This coupon has expired.")
    );
    const onRedeemed = start();
    fireEvent.click(await screen.findByText("Discount applied · mark used"));
    expect(await screen.findByRole("alert")).toHaveTextContent("expired");
    expect(
      screen.queryByText("Discount applied · mark used")
    ).not.toBeInTheDocument();
    expect(onRedeemed).not.toHaveBeenCalled();
  });
  it("does not expose a coupon from another business", async () => {
    vi.mocked(checkPartnerOfferCode).mockRejectedValue(
      new Error("Check the code and business.")
    );
    start();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Check the code"
    );
    expect(screen.queryByText(review.discount_label)).not.toBeInTheDocument();
    expect(redeemPartnerOfferCode).not.toHaveBeenCalled();
  });
});
