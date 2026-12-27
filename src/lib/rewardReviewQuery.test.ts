import { expect, it, vi } from "vitest";
import { getRewardReviews } from "./api";

const get = vi.hoisted(() => vi.fn());
vi.mock("./http", () => ({ http: { get } }));

it.each(["points", "boost"] as const)("requests evidence on every %s page without losing its cursor", async wallet => {
  const first = { items: [{ id: 10, evidence: "matching_reversal" }], has_more: true };
  const older = { items: [{ id: 9 }], has_more: false };
  get.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: older });
  expect(await getRewardReviews(wallet)).toEqual(first);
  expect(get).toHaveBeenLastCalledWith(`/api/rewards/reviews/${wallet}?evidence=true`);
  expect(await getRewardReviews(wallet, 10)).toEqual(older);
  expect(get).toHaveBeenLastCalledWith(`/api/rewards/reviews/${wallet}?evidence=true&before=10`);
});
