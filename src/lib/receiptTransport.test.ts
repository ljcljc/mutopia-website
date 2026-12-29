import { afterEach, expect, it, vi } from "vitest";
import { extractPetSpendReceipt, readPetSpendReceipt } from "./api";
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

it("checks the displayed purchase revision and bypasses cached receipt bytes", async () => {
  const send = vi.fn().mockResolvedValueOnce(
    Response.json({ error: "Stale purchase" }, { status: 409 })
  );
  vi.stubGlobal("fetch", send);
  const revision = "2026-12-22T09:30:03.228833+00:00";
  await expect(readPetSpendReceipt(88, revision)).rejects.toMatchObject({ status: 409 });
  expect(send).toHaveBeenCalledTimes(1);
  const [path, options] = send.mock.calls[0];
  expect(path).toContain("/spending/88/receipt?revision=" + encodeURIComponent(revision));
  expect(options.cache).toBe("no-store");
});

it("keeps private image reads compatible with a listing without a revision", async () => {
  const send = vi.fn().mockResolvedValueOnce(new Response("test", { headers: { "Content-Type": "image/png" } }));
  vi.stubGlobal("fetch", send);
  expect((await readPetSpendReceipt(88)).type).toBe("image/png");
  expect(send.mock.calls[0][0]).toMatch(/spending\/88\/receipt$/);
});
