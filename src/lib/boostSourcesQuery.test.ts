import { expect, it, vi } from "vitest";
import { getBoostCreditSources } from "./api";

const request = vi.hoisted(() => vi.fn());
vi.mock("./http", () => ({ http: { request } }));

it("fetches only the current partner’s credit breakdown without caching", async () => {
  const data = { status: "verified", balance: 105, earned: 5, purchased: 100 };
  request.mockResolvedValueOnce({ data });
  expect(await getBoostCreditSources(17)).toEqual(data);
  expect(request).toHaveBeenCalledExactlyOnceWith("/api/rewards/partner-boost/sources?partner_id=17&include_next_view=true", {
    method: "GET", cache: "no-store",
  });
  for (const id of [0, -2, NaN, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    await expect(getBoostCreditSources(id)).rejects.toThrow("Invalid partner");
  }
  expect(request).toHaveBeenCalledTimes(1);
});
