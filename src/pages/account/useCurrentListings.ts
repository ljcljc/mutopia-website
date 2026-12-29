import { useEffect, useState } from "react";
import type { PublicDiscoveryListingOut } from "@/lib/api";

export type PublicWindow = Pick<PublicDiscoveryListingOut, "kind" | "starts_at" | "ends_at" | "visible_until">;

function deadline(listing: PublicWindow) {
  const cutoff = listing.kind === "activity" ? listing.starts_at : listing.ends_at;
  if (!cutoff) return 0;
  // An older server may omit its editorial deadline. Never extend a retailer's end date.
  return Math.min(Date.parse(cutoff), Date.parse(listing.visible_until ?? cutoff));
}

/** Hide stale links on an open screen even if the next feed refresh is delayed. */
export function useCurrentListings<T extends PublicWindow>(listings: T[]) {
  return useBeforeCutoff(listings, deadline);
}

/** Use one timer for the next cutoff. Infinity keeps open-ended items visible. */
export function useBeforeCutoff<T>(listings: T[], cutoff: (item: T) => number) {
  const [revision, tick] = useState(0);
  const now = Date.now();
  let next = Infinity;
  const current = listings.filter((listing) => {
    const until = cutoff(listing);
    if (!(until > now)) return false;
    next = Math.min(next, until);
    return true;
  });
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const update = () => tick((value) => value + 1);
    const timer = window.setTimeout(update, Math.min(2_147_483_647, Math.max(0, next - Date.now())));
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [next, revision]);
  return current;
}
