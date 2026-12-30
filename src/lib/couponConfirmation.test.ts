import { beforeEach, expect, it, vi } from "vitest";
import { claimLocalOffer, redeemPartnerOfferCode } from "./api";

const post = vi.hoisted(() => vi.fn());
vi.mock("./http", () => ({ http: { post } }));

const receipt = {
  id: 12, offer_id: 9, pet_id: 4, offer_title: "Walking club", partner_name: "Park",
  discount_label: "10% off", minimum_spend: null, claim_code: "TEST-ONLY",
  claimed_at: "2026-12-28T18:00:00.567891+00:00", expires_at: "2027-01-03T19:00:00+00:00",
  status: "active", redeemed_at: null, points_charged: 5,
};

beforeEach(() => { post.mockReset(); });

it("keeps the original coupon confirmation single-use across authentication refresh", async () => {
  post.mockResolvedValueOnce({ data: receipt });
  await expect(claimLocalOffer(9, 4, 5)).resolves.toEqual(receipt);
  expect(post.mock.calls[0][2]).toMatchObject({ retry: 0, replayAfterRefresh: false });
  post.mockResolvedValueOnce({ data: { ...receipt, status: "redeemed", redeemed_at: "2026-12-29T19:03:00Z" } });
  await redeemPartnerOfferCode("TEST-ONLY", 12);
  expect(post.mock.calls[1][2]).toMatchObject({ retry: 0, replayAfterRefresh: false });
  expect(post).toHaveBeenCalledTimes(2);
});

it.each([
  { id: 0 }, { offer_id: 10 }, { pet_id: 2 }, { status: "expired" }, { points_charged: 15 },
  { claim_code: "  " }, { redeemed_at: "2026-12-29T13:00:00Z" }, { expires_at: "bad" },
  { claimed_at: "2027-02-01T00:00:00Z" },
])("does not confirm a mismatched owner coupon receipt %o", async override => {
  post.mockResolvedValueOnce({ data: { ...receipt, ...override } });
  await expect(claimLocalOffer(9, 4, 5)).rejects.toThrow(/wallet/i);
  expect(post).toHaveBeenCalledTimes(1);
});

it("accepts a household coupon with no pet or point cost", async () => {
  const free = { ...receipt, pet_id: null, points_charged: 0 };
  post.mockResolvedValueOnce({ data: free });
  await expect(claimLocalOffer(9, undefined, 0)).resolves.toEqual(free);
});
