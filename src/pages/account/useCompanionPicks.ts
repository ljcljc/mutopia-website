import { useEffect, useState } from "react";
import { getDiscoveryFeed, setOfferFeedback, type DiscoveryFeed, type LocalOfferOut, type PublicDiscoveryListingOut } from "@/lib/api";
import { useCurrentListings } from "./useCurrentListings";

type PickCard = { key: string } & ({ offer: LocalOfferOut } | { listing: PublicDiscoveryListingOut });

function externalLink(url: string) {
  try {
    const target = new URL(url);
    return target.protocol === "https:" && !target.username && !target.password;
  } catch { return false; }
}

function useRankedCards(feed?: DiscoveryFeed) {
  const listings = useCurrentListings(feed?.listings ?? []);
  const timedOffers = useCurrentListings((feed?.offers ?? []).filter(item => item.ends_at)
    .map(item => ({ ...item, kind: "deal" as const })));
  if (!feed) return [];
  const byKey = new Map<string, PickCard>();
  for (const listing of listings) {
    const key = "public-" + listing.id;
    if (externalLink(listing.action_url)) byKey.set(key, { key, listing });
  }
  for (const offer of [...feed.offers.filter(item => !item.ends_at), ...timedOffers]) {
    const key = "server-" + offer.id;
    byKey.set(key, { key, offer });
  }
  const excluded = new Set([...feed.preferences.hidden_keys, ...feed.preferences.saved_keys]);
  // Preserve the server's ranking across coupons, products and events.
  const cards: PickCard[] = [];
  for (const key of new Set(feed.picks)) {
    const card = byKey.get(key);
    if (card && !excluded.has(key)) cards.push(card);
    if (cards.length === 3) break;
  }
  return cards;
}

// PetSession is keyed by pet. Ignore late results on pet changes and refreshes.
export function useCompanionPicks(petId: number | null, interestRevision: number) {
  const [feed, setFeed] = useState<DiscoveryFeed>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"save" | "hide" | "error" | "expired" | null>(null);
  const refresh = () => setRevision(n => n + 1);

  useEffect(() => {
    if (!petId || busy) return;
    let active = true;
    let pending = false;
    async function fetchPicks(id: number) {
      if (pending) return;
      pending = true;
      setFailed(false);
      try {
        const next = await getDiscoveryFeed(id);
        if (active) setFeed(next);
      } catch {
        if (active) { setFailed(true); setFeed(undefined); }
      } finally { pending = false; }
    }
    const onVisible = () => {
      if (!document.hidden) void fetchPicks(petId);
    };
    void fetchPicks(petId);
    const timer = window.setInterval(onVisible, 300_000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [petId, interestRevision, revision, busy]);

  async function respond(key: string, action: "save" | "hide") {
    if (!petId || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const preferences = await setOfferFeedback(key, action);
      setFeed(current => current && { ...current, preferences });
      setNotice(action);
    } catch { setNotice("error"); }
    finally { setBusy(false); }
  }
  function expire(listing: PublicDiscoveryListingOut) {
    setFeed(current => current && { ...current, listings: current.listings.filter(item => item !== listing) });
    setNotice("expired");
  }
  return { cards: useRankedCards(feed), failed, loading: !feed && !failed, refresh, busy, respond, expire, notice };
}
