import { expect, it, vi } from "vitest";
import { recordLocalOfferReach } from "./api";

const post = vi.hoisted(() => vi.fn());
vi.mock("./http", () => ({ http: { post } }));

it("sends the original timestamp at full precision and an explicit organic flag", async () => {
  const stamp = "2026-12-27T12:00:00.123456Z";
  post.mockResolvedValueOnce({ data: { counted: false, reason: "offer_changed" } });
  await expect(recordLocalOfferReach(4, undefined, stamp, false)).resolves.toEqual({
    counted: false, reason: "offer_changed",
  });
  expect(post).toHaveBeenCalledExactlyOnceWith("/api/local-offers/4/reach", {
    pet_id: null, offer_updated_at: stamp, expected_promoted: false,
  });
});
