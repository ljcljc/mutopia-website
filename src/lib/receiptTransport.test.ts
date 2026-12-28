import { afterEach, expect, it, vi } from "vitest";
import { extractPetSpendReceipt } from "./api";
import { http } from "./http";

vi.mock("./encryption", () => ({
  getEncryptedItem: async () => crypto.randomUUID(),
  saveEncryptedItem: vi.fn(),
  removeEncryptedItem: vi.fn(),
}));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: { getState: () => ({}) } }));

afterEach(() => { vi.unstubAllGlobals(); });

function expireOnce() {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ access: crypto.randomUUID(), refresh: crypto.randomUUID() }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal("fetch", send);
  return send;
}

it("renews the session but never resends a receipt without a new choice", async () => {
  const send = expireOnce();
  const file = new File(["fixture"], "receipt.png", { type: "image/png" });
  await expect(extractPetSpendReceipt(file, true)).rejects.toMatchObject({ status: 401 });
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0]).toContain("/api/auth/refresh");
  expect(send.mock.calls.filter(([, config]) => config.body instanceof FormData)).toHaveLength(1);
});

it("keeps ordinary requests working after a session refresh", async () => {
  const send = expireOnce();
  const response = await http.get("/api/fixture");
  expect(response.data).toEqual({ ok: true });
  expect(send).toHaveBeenCalledTimes(3);
});
