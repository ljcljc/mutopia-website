import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GroomingPhotos } from "@/components/common/GroomingPhotos";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http", () => ({ http: { get } }));
vi.mock("@/lib/api", () => ({ buildImageUrl: (url: string) => url }));

const path = "/api/partners/photos/17/content";
const file = { data: new Blob(["fixture"], { type: "image/png" }) };
const create = vi.fn();
const revoke = vi.fn();
const view = (url = path) => (
  <GroomingPhotos pet="Fixture" photos={[{ area: "coat_skin", url }]} onRefresh={vi.fn()} />
);

describe("Salon report photos", () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue(file);
    create.mockReset().mockImplementation(() => "blob:fixture-" + create.mock.calls.length);
    revoke.mockReset();
    vi.stubGlobal("IntersectionObserver", undefined);
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("checks access again for the full-size view and releases both images", async () => {
    const { unmount } = render(view());
    expect((await screen.findByRole("img")).getAttribute("src")).toBe("blob:fixture-1");
    expect(get).toHaveBeenCalledWith(path, expect.objectContaining({ cache: "no-store", redirect: "error" }));
    fireEvent.click(screen.getByRole("button", { name: /^Open/ }));
    await screen.findByRole("button", { name: "Zoom in" });
    expect(get).toHaveBeenCalledTimes(2);
    expect(document.querySelector('img[src^="/api/partners/"]')).toBeNull();
    unmount();
    expect(revoke).toHaveBeenCalledWith("blob:fixture-1");
    expect(revoke).toHaveBeenCalledWith("blob:fixture-2");
  });

  it("never falls back to an unsigned image after denial and retries on request", async () => {
    get.mockRejectedValueOnce(new Error("denied"));
    render(view());
    const retry = await screen.findByRole("button", { name: /^Retry/ });
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.click(retry);
    await screen.findByRole("img");
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("discards late bytes on account switch", async () => {
    let deliver!: (value: typeof file) => void;
    get.mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
    const { unmount } = render(view());
    const signal = get.mock.calls[0][1].signal;
    unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { deliver(file); });
    expect(create).not.toHaveBeenCalled();
  });

  it("defers fetching distant thumbnails until in view", async () => {
    let intersect!: (entries: { isIntersecting: boolean }[]) => void;
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: typeof intersect) { intersect = callback; }
      observe() {}
      disconnect() {}
    });
    render(view());
    intersect([{ isIntersecting: false }]);
    expect(get).not.toHaveBeenCalled();
    await act(async () => { intersect([{ isIntersecting: true }]); });
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  });

  it.each([
    "/api/store-visits/photos/17/content?signature=fixture",
    "https://example.invalid/api/partners/photos/17/content",
    "//example.invalid/api/partners/photos/17/content",
    "/api/partners/photos/17/content?next=other",
  ])("keeps legacy and unrelated URLs out of authenticated requests (%s)", url => {
    render(view(url));
    expect(get).not.toHaveBeenCalled();
    expect(screen.getByRole("img").getAttribute("src")).toBe(url);
  });
});
