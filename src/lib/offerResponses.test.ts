import { describe, it, expect } from "vitest";
import { checkedDiscovery, checkedInterests } from "./offerResponses";
import type { DiscoveryFeed, OfferInterests } from "./api";

const preferences = { reviewed: true, topics: [], preferred_categories: [], hidden_keys: [], saved_keys: [] };
const feed: DiscoveryFeed = { offers: [], listings: [], picks: [], preferences };
const timing = { starts_at: null, ends_at: "2027-02-10T16:00:00Z" };
const base = { ...timing, category: "food", pet_types: ["dog"], pet_breeds: [], pet_sizes: [], pet_life_stages: [], description: "" };
const checked = "2027-02-01T16:00:00Z";
const deal = { ...base, id: 3, title: "Dog food", kind: "deal" as const, value_label: "10% off",
  action_url: "https://example.invalid/deal", source_name: "Store", source_url: "https://example.invalid/",
  scope: "canada_wide" as const, region_label: "Canada", verified_at: checked, visible_until: timing.ends_at };
const coupon = { ...base, id: 2, partner_id: 4, partner_name: "Store", title: "Kibble",
  status: "live" as const, discount_label: "10% off", points_cost: 0, minimum_spend: null, promoted: false,
  region: "", updated_at: checked, created_at: checked };

describe("optional offer responses", () => {
  it.each([undefined, null, "food", {}, [null], [42]])("does not convert invalid interests into empty choices (%j)", topics => {
    const malformed = { ...preferences, topics } as unknown as OfferInterests;
    expect(() => checkedInterests(malformed)).toThrow(/interests/);
    expect(() => checkedDiscovery({ ...feed, preferences: malformed })).toThrow(/interests/);
  });

  it("keeps valid empty selections, free partner coupons and public deals", () => {
    expect(checkedInterests(preferences)).toEqual(preferences);
    const mixed = { ...feed, listings: [deal], offers: [coupon], picks: ["public-3", "server-2"] };
    expect(checkedDiscovery(mixed)).toEqual(mixed);
    expect(checkedDiscovery(feed)).toEqual(feed);
  });

  it("rejects incomplete feeds and invalid dates without leaking response contents", () => {
    for (const bad of [null, {}, { ...feed, picks: null }, { ...feed, preferences: undefined },
      { ...feed, listings: [{ ...deal, visible_until: "unverified" }] }]) {
      expect(() => checkedDiscovery(bad as unknown as DiscoveryFeed)).toThrow(/Couldn’t/);
    }
  });

  it("quarantines malformed listings without dropping valid matches", () => {
    const mixed = { ...feed, listings: [{ ...deal, action_url: "data:text/plain,skip" }, deal],
      offers: [{ ...coupon, points_cost: -1 }, coupon] };
    const result = checkedDiscovery(mixed);
    expect(result.listings).toEqual([deal]);
    expect(result.offers).toEqual([coupon]);
  });
});

it("accepts an omitted interest revision but rejects malformed versions before editing", () => {
  expect(checkedInterests({ ...preferences, revision: "current" }).revision).toBe("current");
  for (const revision of ["", "   ", null, 3]) {
    expect(() => checkedInterests({ ...preferences, revision } as OfferInterests)).toThrow(/interests/);
  }
});

it("keeps legacy promotions but rejects contradictory or untyped sponsorship flags", () => {
  const legacy = { ...coupon, promoted: true };
  const paid = { ...coupon, id: 15, promoted: true, sponsored: true };
  const result = checkedDiscovery({ ...feed, offers: [
    legacy, paid, { ...coupon, id: 16, sponsored: true },
    { ...legacy, id: 17, sponsored: "false" } as unknown as typeof coupon,
  ] });
  expect(result.offers).toEqual([legacy, paid]);
});
