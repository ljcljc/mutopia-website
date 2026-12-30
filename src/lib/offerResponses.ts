import { z } from "zod";
import type { DiscoveryFeed, OfferInterests, PartnerCouponReview, PartnerOfferClaimOut } from "./api";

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

// Django returns timezone-aware timestamps, including fractional seconds.
// Date.parse alone also accepts invalid calendar dates and rolls them forward.
const receiptTime = z.iso.datetime({ offset: true });
const receiptId = z.number().int().positive();
const label = z.string().trim().min(1);
const receipt = z.object({
  id: receiptId, offer_id: receiptId, offer_title: label, partner_name: label,
  discount_label: label, minimum_spend: z.string().regex(/^\d+(?:\.\d{1,2})?$/).nullable(),
  expires_at: receiptTime,
});
const activeCoupon = receipt.extend({ status: z.literal("active"), redeemed_at: z.null() });
const ownerCoupon = activeCoupon.extend({
  pet_id: receiptId.nullable(), claim_code: label, claimed_at: receiptTime,
  points_charged: z.number().int().nonnegative(),
});

export function checkedOwnerClaim(
  value: PartnerOfferClaimOut, offerId: number, petId: number | undefined, cost: number,
) {
  // The server may return an existing household claim. Don't attribute it
  // to another pet or report a new debit at a different price.
  if (!ownerCoupon.safeParse(value).success || value.offer_id !== offerId ||
      value.pet_id !== (petId ?? null) || value.points_charged !== cost ||
      Date.parse(value.claimed_at) >= Date.parse(value.expires_at)) {
    throw new Error("Check your coupon wallet before trying again.");
  }
  return value;
}

export function validActiveCoupon(value: PartnerCouponReview) {
  return activeCoupon.safeParse(value).success;
}

export function matchesCheckedCoupon(value: PartnerCouponReview, checked: PartnerCouponReview) {
  return receipt.safeParse(value).success &&
    value.id === checked.id && value.offer_id === checked.offer_id &&
    value.partner_name === checked.partner_name && value.offer_title === checked.offer_title &&
    value.description === checked.description && value.discount_label === checked.discount_label &&
    value.minimum_spend === checked.minimum_spend && value.expires_at === checked.expires_at;
}

export function confirmedPartnerCoupon(value: PartnerCouponReview, checked: PartnerCouponReview) {
  // A valid confirmation can arrive after expiry. Use the server's redemption time.
  return matchesCheckedCoupon(value, checked) && value.status === "redeemed" &&
    typeof value.redeemed_at === "string" && receiptTime.safeParse(value.redeemed_at).success &&
    Date.parse(value.redeemed_at) < Date.parse(checked.expires_at);
}
