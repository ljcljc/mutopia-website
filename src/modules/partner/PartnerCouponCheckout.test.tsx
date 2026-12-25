import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkPartnerOfferCode, redeemPartnerOfferCode, type PartnerCouponReview } from "@/lib/api";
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
function start() {
  const onRedeemed = vi.fn();
  render(<PartnerCouponCheckout onRedeemed={onRedeemed} />);
  fireEvent.change(screen.getByLabelText("Customer coupon code"), { target: { value: "  test code  " } });
  fireEvent.click(screen.getByText("Check code"));
  return onRedeemed;
}
describe("Partner coupon checkout", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(checkPartnerOfferCode).mockResolvedValue(review);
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
    vi.mocked(redeemPartnerOfferCode).mockResolvedValue({ ...review, status: "redeemed" });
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
    vi.mocked(redeemPartnerOfferCode).mockRejectedValue(new Error("This coupon has expired."));
    const onRedeemed = start();
    fireEvent.click(await screen.findByText("Discount applied · mark used"));
    expect(await screen.findByRole("alert")).toHaveTextContent("expired");
    expect(screen.queryByText("Discount applied · mark used")).not.toBeInTheDocument();
    expect(onRedeemed).not.toHaveBeenCalled();
  });
  it("does not expose a coupon from another business", async () => {
    vi.mocked(checkPartnerOfferCode).mockRejectedValue(new Error("Check the code and business."));
    start();
    expect(await screen.findByRole("alert")).toHaveTextContent("Check the code");
    expect(screen.queryByText(review.discount_label)).not.toBeInTheDocument();
    expect(redeemPartnerOfferCode).not.toHaveBeenCalled();
  });
});
