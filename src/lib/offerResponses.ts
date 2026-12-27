import { z } from "zod";
import type { DiscoveryFeed, OfferInterests } from "./api";

const keys = z.array(z.string());
const preferences = z.object({
  revision: z.string().trim().min(1).optional(),
  reviewed: z.boolean(), topics: keys, preferred_categories: keys, hidden_keys: keys, saved_keys: keys,
});

export function checkedInterests(value: OfferInterests) {
  // Missing preferences are not an empty choice. Never overwrite a prior selection.
  if (!preferences.safeParse(value).success) throw new Error("Couldn’t load your interests.");
  return value;
}

const timestamp = z.string().refine(value => Number.isFinite(Date.parse(value)));
const common = z.object({
  id: z.number().int().positive(), title: z.string(), description: z.string(), category: z.string(),
  pet_types: keys, pet_breeds: keys, pet_sizes: keys, pet_life_stages: keys,
  starts_at: timestamp.nullable(), ends_at: timestamp.nullable(),
});
const coupon = common.extend({
  status: z.literal("live"), partner_name: z.string(), discount_label: z.string(),
  points_cost: z.number().int().nonnegative(), region: z.string(), image_url: z.string().nullish(),
  minimum_spend: z.string().nullable(), promoted: z.boolean(), sponsored: z.boolean().optional(), updated_at: timestamp,
}).refine(offer => !offer.sponsored || offer.promoted);
const listing = common.extend({
  kind: z.enum(["activity", "deal"]), value_label: z.string(), source_name: z.string(),
  action_url: z.string().refine(value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  }),
  verified_at: timestamp, visible_until: timestamp, region_label: z.string(),
});

export function checkedDiscovery(feed: DiscoveryFeed) {
  if (!feed || !keys.safeParse(feed.picks).success || !Array.isArray(feed.offers) || !Array.isArray(feed.listings)) {
    throw new Error("Couldn’t load local offers.");
  }
  checkedInterests(feed.preferences);
  const offers = feed.offers.filter(item => coupon.safeParse(item).success);
  const listings = feed.listings.filter(item => listing.safeParse(item).success);
  if ((feed.offers.length || feed.listings.length) && !offers.length && !listings.length) {
    throw new Error("Couldn’t verify local offers.");
  }
  return { ...feed, offers, listings };
}
