import { beforeEach, expect, it, vi } from "vitest";
import { changePartnerOfferStatus, updatePartnerOffer, type PartnerOfferCreateIn } from "./api";

const requests = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn() }));
vi.mock("./http", () => ({ http: requests }));
const item = { id: 7, title: "Old", discount_label: "Old terms", updated_at: "2026-12-28T10:02:25.123456+00:00" };
const draft: PartnerOfferCreateIn = {
  title: "New", category: "service", discount_label: "10% off", points_cost: 0, status: "live", promoted: false,
};

beforeEach(() => vi.resetAllMocks());

it.each(["paused", "live"] as const)("sends just the exact version and %s for a status change", async status => {
  requests.post.mockResolvedValue({ data: { id: item.id } });
  await changePartnerOfferStatus(item, status);
  expect(requests.post).toHaveBeenCalledExactlyOnceWith("/api/local-offers/partner/7/status", {
    revision: item.updated_at, status,
  });
  expect(requests.put).not.toHaveBeenCalled();
});

it("keeps the original revision at full precision on a content edit", async () => {
  requests.put.mockResolvedValue({ data: item });
  await updatePartnerOffer(item, draft);
  expect(requests.put).toHaveBeenCalledExactlyOnceWith("/api/local-offers/partner/7", {
    ...draft, revision: item.updated_at,
  });
});

it("blocks writes without a version and prompts for a refresh", async () => {
  await expect(changePartnerOfferStatus({ id: 7 }, "paused")).rejects.toThrow("Refresh");
  await expect(updatePartnerOffer({ id: 7 }, draft)).rejects.toThrow("Refresh");
  expect(requests.post).not.toHaveBeenCalled();
  expect(requests.put).not.toHaveBeenCalled();
});
