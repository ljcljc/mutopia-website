import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PartnerCouponReview, PartnerRedemptionsPage } from "@/lib/api";
import PartnerCouponCheckout from "./PartnerCouponCheckout";
import DailyRedemptions from "./DailyRedemptions";

const api = vi.hoisted(() => ({
  checkPartnerOfferCode: vi.fn(),
  getPartnerClaimStatus: vi.fn(),
  redeemPartnerOfferCode: vi.fn(),
  getPartnerRedemptions: vi.fn(),
}));
vi.mock("@/lib/api", () => api);

const original: PartnerCouponReview = {
  id: 11, offer_id: 8, offer_title: "Original terms", partner_name: "Salon",
  discount_label: "15% off", minimum_spend: null, status: "active",
  expires_at: "2099-03-10T09:00:00Z", redeemed_at: null,
};
const used = { ...original, status: "redeemed", redeemed_at: "2026-02-02T04:00:00Z" };
const refresh = vi.fn();
const click = (name: string) => fireEvent.click(screen.getByText(name));
beforeEach(() => {
  vi.resetAllMocks();
  api.checkPartnerOfferCode.mockResolvedValue(original);
  api.redeemPartnerOfferCode.mockRejectedValue(new Error("Connection lost"));
});
afterEach(cleanup);

async function loseReply(enabled = true) {
  render(<PartnerCouponCheckout canCheckStatus={enabled} onRedeemed={refresh} />);
  fireEvent.change(screen.getByLabelText("Customer coupon code"), { target: { value: " fake 11 " } });
  click("Check code");
  fireEvent.click(await screen.findByText("Discount applied · mark used"));
  await screen.findByText("Redemption not confirmed");
  expect(screen.queryByText(/Discount applied/)).toBeNull();
  expect(refresh).not.toHaveBeenCalled();
}

it("recovers a confirmed redemption with a read only, even after a failed status lookup", async () => {
  api.getPartnerClaimStatus.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(used);
  await loseReply();
  click("Check status");
  await screen.findByText("Offline");
  click("Check status");
  await screen.findByText("Coupon redeemed");
  expect(screen.getByText("Ref #11")).toBeTruthy();
  expect(api.redeemPartnerOfferCode).toHaveBeenCalledTimes(1);
  expect(api.getPartnerClaimStatus.mock.calls).toEqual([["FAKE11", 11], ["FAKE11", 11]]);
  expect(refresh).toHaveBeenCalledTimes(1);
  click("Check another coupon");
  expect(screen.getByLabelText("Customer coupon code")).toHaveValue("");
});

it.each([{ id: 44 }, { offer_id: 88 }, { redeemed_at: null }, { redeemed_at: "invalid" }])(
  "never confirms a different or malformed receipt %o", async override => {
    await loseReply();
    api.getPartnerClaimStatus.mockResolvedValue({ ...used, ...override });
    click("Check status");
    await screen.findByText("Check status");
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.queryByText("Coupon redeemed")).toBeNull();
    expect(api.redeemPartnerOfferCode).toHaveBeenCalledTimes(1);
  },
);

it("uses only the original check on legacy servers and requires explicit reconfirmation", async () => {
  await loseReply(false);
  expect(screen.queryByText("Redemption history")).toBeNull();
  click("Check status");
  await screen.findByText(/Still active/);
  expect(api.getPartnerClaimStatus).not.toHaveBeenCalled();
  expect(api.checkPartnerOfferCode).toHaveBeenCalledTimes(2);
  expect(api.redeemPartnerOfferCode).toHaveBeenCalledTimes(1);
  api.redeemPartnerOfferCode.mockResolvedValueOnce(used);
  click("Discount applied · mark used");
  await screen.findByText("Coupon redeemed");
  expect(api.redeemPartnerOfferCode).toHaveBeenCalledTimes(2);
});

it("retires expired claims and clears uncertain codes on close", async () => {
  await loseReply();
  api.getPartnerClaimStatus.mockResolvedValue({ ...original, status: "expired" });
  click("Check status");
  await screen.findByText(/has expired/);
  expect(screen.getByLabelText("Customer coupon code")).toHaveValue("");
  expect(api.redeemPartnerOfferCode).toHaveBeenCalledTimes(1);
});

const day = "2025-01-01";
const row = (id: number) => ({
  id, offer_id: 8, offer_title: "Terms " + id, discount_label: "15% off",
  redeemed_at: "2025-01-02T07:59:59Z", // Jan 1 in Vancouver.
});
const changeDate = (value: string) => fireEvent.change(screen.getByLabelText("Date (Vancouver)"), { target: { value } });
const empty = (date: string) => ({ day: date, total: 0, items: [], has_more: false, next_before_id: null });

it("loads history only on demand and ignores stale days, including after a refresh", async () => {
  let late!: (page: PartnerRedemptionsPage) => void;
  api.getPartnerRedemptions.mockImplementationOnce(() => new Promise(resolve => { late = resolve; }))
    .mockResolvedValueOnce({ ...empty(day), items: [row(33)], total: 1 })
    .mockResolvedValueOnce(empty(day));
  const { rerender } = render(<DailyRedemptions revision={0} />);
  expect(api.getPartnerRedemptions).not.toHaveBeenCalled();
  click("Redemption history");
  const initialDay = api.getPartnerRedemptions.mock.calls[0][0];
  changeDate(day);
  await screen.findByText("Terms 33");
  await act(async () => late(empty(initialDay)));
  expect(screen.getByText("Terms 33")).toBeTruthy();
  rerender(<DailyRedemptions revision={1} />);
  expect(await screen.findByText("No coupons redeemed this day.")).toBeTruthy();
  expect(screen.queryByText("Terms 33")).toBeNull();
});

it("uses a Vancouver day and an exclusive cursor, preserving rows on retry", async () => {
  api.getPartnerRedemptions.mockImplementationOnce(async date => empty(date))
    .mockResolvedValueOnce({ day, items: [row(11)], total: 2, has_more: true, next_before_id: 11 })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ...empty(day), items: [row(10)], total: 2 });
  render(<DailyRedemptions revision={0} />);
  click("Redemption history");
  changeDate(day);
  await screen.findByText("Terms 11");
  click("Load older redemptions");
  await screen.findByText("Retry older redemptions");
  expect(screen.getByText("Terms 11")).toBeTruthy();
  click("Retry older redemptions");
  await screen.findByText("Terms 10");
  expect(screen.getByText("2 coupons redeemed · 2 shown")).toBeTruthy();
  expect(api.getPartnerRedemptions).toHaveBeenLastCalledWith(day, 11);
  expect(screen.queryByText("Load older redemptions")).toBeNull();
});

it("rejects a different Vancouver day and malformed cursors without displaying their data", async () => {
  api.getPartnerRedemptions.mockImplementationOnce(async date => empty(date))
    .mockResolvedValueOnce({ ...empty(day), total: 1, items: [{ ...row(8), redeemed_at: "2025-01-02T08:00:00Z" }] })
    .mockResolvedValueOnce({ day, items: [row(8)], total: 2, has_more: true, next_before_id: 9 });
  render(<DailyRedemptions revision={0} />);
  click("Redemption history");
  changeDate(day);
  await screen.findByText("Retry history");
  click("Retry history");
  await screen.findByText("Retry history");
  expect(screen.queryByText("Terms 8")).toBeNull();
});
