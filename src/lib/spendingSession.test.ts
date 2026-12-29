import { afterEach, expect, it, vi } from "vitest";
import { createPetSpend, createPetSupplyItem } from "./api";
import { STORAGE_KEYS } from "./storageKeys";

const session = vi.hoisted(() => ({ access: "old-access" }));
vi.mock("./encryption", () => ({
  getEncryptedItem: async (key: string) => key === STORAGE_KEYS.ACCESS_TOKEN ? session.access : "refreshed-account",
  saveEncryptedItem: async (key: string, value: string) => {
    if (key === STORAGE_KEYS.ACCESS_TOKEN) session.access = value;
  },
  removeEncryptedItem: vi.fn(),
}));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: { getState: () => ({}) } }));

afterEach(() => {
  session.access = "old-access";
  vi.unstubAllGlobals();
});

it.each(["spending", "supplies"])("never replays a household %s draft under a replacement login", async endpoint => {
  const draft = {
    spend_date: "2026-12-04", category: "food" as const, amount: 11.55, pet_id: null,
    idempotency_key: "unacknowledged", expected_owner_id: "old",
  };
  const stock = {
    name: "Wipes", category: "supplies" as const, quantity: 1, unit: "packs",
    low_stock_at: 1, pet_id: null, remind_when_low: true,
  };
  const attempts: string[] = [];
  const network = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith("/api/auth/refresh")) {
      return Response.json({ access: "new-access", refresh: "new-refresh" });
    }
    expect(url.endsWith("/api/companion/" + endpoint)).toBe(true);
    expect(JSON.parse(String(options.body))).toEqual(endpoint === "spending" ? draft : { ...stock, expected_owner_id: "old" });
    attempts.push(new Headers(options.headers).get("Authorization") ?? "");
    return attempts.length === 1
      ? Response.json({}, { status: 401 })
      : Response.json({ ...draft, id: 25, currency: "CAD" });
  });
  vi.stubGlobal("fetch", network);
  const submit = endpoint === "spending" ? createPetSpend(draft) : createPetSupplyItem(stock, "old");
  const result = await submit.catch(error => error);
  expect(session.access).toBe("new-access");
  expect(attempts).toEqual(["Bearer old-access"]);
  expect(result).toMatchObject({ status: 401 });
  expect(network).toHaveBeenCalledTimes(2);
});
