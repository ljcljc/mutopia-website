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
    "/api/partners/me",
    "/api/partners/workspace?page=1&search=private-search",
    "/api/partners/pets/42/care-sharing",
    "/api/partners/photos/12/content",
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

  it("retains in-flight deduplication for the public catalogue", async () => {
    const fetcher = vi.fn().mockResolvedValue(record(1));
    vi.stubGlobal("fetch", fetcher);
    await Promise.all([http.get("/api/catalogue"), http.get("/api/catalogue")]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1].cache).toBeUndefined();
  });
});
