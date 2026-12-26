import { afterEach, expect, it, vi } from "vitest";
import { getDiscoveryFeed, getMyOfferClaims, getOfferInterests } from "./api";

vi.mock("./encryption", () => ({ getEncryptedItem: async () => null }));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: {} }));

afterEach(() => vi.unstubAllGlobals());

const interests = (topic: string) => ({
  topics: [topic], preferred_categories: [], reviewed: true, hidden_keys: [], saved_keys: [],
});
const feed = (topic: string) => ({
  preferences: interests(topic), offers: [], listings: [], picks: [],
});

it.each([
  { path: "feed?pet_id=2", read: () => getDiscoveryFeed(2), first: feed("travel"), second: feed("social") },
  { path: "interests", read: getOfferInterests, first: interests("travel"), second: interests("social") },
  { path: "my-claims?offset=0", read: () => getMyOfferClaims(), first: { items: [], balance: 7 }, second: { items: [], balance: 24 } },
])("keeps overlapping $path reads separate across sessions", async ({ path, read, first, second }) => {
  // Stop at fetch, leaving the actual HTTP client's in-flight request cache in the test.
  const replies: Array<(response: Response) => void> = [];
  const transport = vi.fn((_url: string, _options: RequestInit) =>
    new Promise<Response>(resolve => replies.push(resolve)));
  vi.stubGlobal("fetch", transport);

  const original = read();
  await vi.waitFor(() => expect(replies).toHaveLength(1));
  const current = read();
  try {
    await vi.waitFor(() => expect(replies).toHaveLength(2));
    for (const [url, options] of transport.mock.calls) {
      expect(url).toBe("/api/local-offers/" + path);
      expect(options).toMatchObject({ method: "GET", cache: "no-store" });
    }
    replies[1](Response.json(second));
    await expect(current).resolves.toEqual(second);
  } finally {
    for (const resolve of replies) resolve(Response.json(first));
    await Promise.allSettled([original, current]);
  }
  await expect(original).resolves.toEqual(first);
});
