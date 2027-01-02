import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http } from "./http";

vi.mock("./encryption", () => ({ getEncryptedItem: async () => null }));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: {} }));

function record(salon: number) {
  return new Response(JSON.stringify({ salon, note: "private-observation" }), {
    headers: { "Content-Type": "application/json" },
  });
}

describe("private partner reads", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    "/api/promotions/invite/progress",
    "/api/promotions/invite/progress/?page=1",
    "/api/auth/me",
    "/api/medical/pets/42/visits?page=1",
    "/api/medical/documents/61",
    "/api/pets/pets/42/care-passport",
    "/api/messages/digest-preferences",
    "/api/messages?page=1&scope=user",
    "/api/rewards/reviews/owner?evidence=true",
    "/api/rewards/points",
    "/api/local-offers/public?kind=deal",
    "/api/local-offers/preferences",
    "/api/partners/me",
    "/api/partners/workspace?page=1&search=private-search",
    "/api/partners/pets/42/care-sharing",
    "/api/partners/photos/12/content",
    "/api/store-visits/mine?pet_id=33",
    "/api/store-visits/fixture-visit",
    "/api/store-visits/fixture-visit/photos",
  ])("does not reuse a previous session's pending response for %s", async (path) => {
    let finish!: (value: Response) => void;
    const slow = new Promise<Response>((resolve) => { finish = resolve; });
    const fetcher = vi.fn().mockReturnValueOnce(slow).mockResolvedValueOnce(record(2));
    vi.stubGlobal("fetch", fetcher);

    const first = http.get(path);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    const second = http.get(path);
    finish(record(1));
    const [oldSession, currentSession] = await Promise.all([first, second]);
    expect(oldSession.data).toMatchObject({ salon: 1 });
    expect(currentSession.data).toMatchObject({ salon: 2 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [, init] of fetcher.mock.calls) expect(init.cache).toBe("no-store");
  });

  it("does not log workspace searches or returned notes in debug mode", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(record(1)));
    await http.get("/api/partners/workspace?search=private-search");
    const log = JSON.stringify(vi.mocked(console.log).mock.calls);
    expect(log).not.toContain("private-search");
    expect(log).not.toContain("private-observation");
  });

  it("keeps guest link details, response headers, and report notes out of debug logs", async () => {
    const fetcher = vi.fn().mockImplementation(() => {
      const response = record(1);
      response.headers.set("X-Fixture", "private-metadata");
      return response;
    });
    vi.stubGlobal("fetch", fetcher);
    await http.post("/api/store-visits", { pet_id: 33 });
    await http.get("/api/store-visits/fixture-visit", { skipAuth: true });
    await http.post("/api/store-visits/fixture-visit/submit", {}, { skipAuth: true });
    const log = JSON.stringify(vi.mocked(console.log).mock.calls);
    expect(log).not.toContain("/api/store-visits");
    expect(log).not.toContain("private-metadata");
    expect(log).not.toContain("private-observation");
    expect(fetcher.mock.calls[1][1].headers).not.toHaveProperty("Authorization");
    expect(fetcher.mock.calls[2][1].headers).not.toHaveProperty("Authorization");
  });

  it("does not log a private parse error or the failed response body", async () => {
    const response = new Response("bad-json", { status: 404, headers: { "Content-Type": "application/json" } });
    vi.spyOn(response, "json").mockRejectedValueOnce(new SyntaxError("private-parser-detail"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(http.get("/api/store-visits/fixture-visit", { skipAuth: true })).rejects.toMatchObject({ status: 404 });
    expect(vi.mocked(console.log).mock.calls.flat().map(String).join(" ")).not.toContain("private-parser-detail");
  });

  it("excludes clinic notes and answers from debug logs", async () => {
    const fetcher = vi.fn().mockImplementation(() => record(1));
    vi.stubGlobal("fetch", fetcher);
    await http.get("/api/medical/pets/42/visits?page_version=private-search");
    await http.get("/api/pets/pets/42/care-passport");
    const log = JSON.stringify(vi.mocked(console.log).mock.calls);
    expect(log).not.toContain("private-search");
    expect(log).not.toContain("private-observation");
  });

  it.each(["/api/catalogue", "/api/medical-info", "/api/pets/pets/42/care-passport-preview"])(
    "retains in-flight deduplication for unrelated paths %s", async path => {
      const fetcher = vi.fn().mockResolvedValue(record(1));
      vi.stubGlobal("fetch", fetcher);
      await Promise.all([http.get(path), http.get(path)]);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher.mock.calls[0][1].cache).toBeUndefined();
    }
  );
});
