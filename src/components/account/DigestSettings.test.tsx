import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { http, HttpError } from "@/lib/http";
import { useAuthStore } from "@/components/auth/authStore";
import type { MeOut } from "@/lib/api";
import { DigestSettings } from "./DigestSettings";

vi.mock("@/lib/http", async (original) => ({
  ...(await original<typeof import("@/lib/http")>()),
  http: { get: vi.fn(), put: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const initial = {
  owner_id: "test-a",
  revision: 0,
  marketing_allowed: true,
  care_weeks: 2,
  offer_weeks: 2,
  start_hour: 0,
};
const result = (data: typeof initial) => ({
  data,
  status: 200,
  statusText: "OK",
  headers: new Headers(),
});
function open() {
  render(<DigestSettings compact />);
  fireEvent.click(
    screen.getByRole("button", { name: "Notification settings" })
  );
}

describe("Owner digest settings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    vi.resetAllMocks();
    useAuthStore.setState({ userInfo: { id: "test-a" } as MeOut });
    vi.mocked(http.get).mockResolvedValue(result(initial));
  });

  it("saves independent frequencies and time without changing marketing consent", async () => {
    const next = { ...initial, care_weeks: 0, offer_weeks: 4, start_hour: 18 };
    vi.mocked(http.put).mockResolvedValue(result({ ...next, revision: 1 }));
    open();
    fireEvent.click(
      await screen.findByRole("switch", { name: "Care Summary" })
    );
    fireEvent.change(screen.getByLabelText("For You frequency"), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByLabelText(/Monday delivery/), {
      target: { value: "18" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(http.put).toHaveBeenCalledWith(
      "/api/messages/digest-preferences",
      next
    );
  });

  it("keeps marketing opt-outs and supports independent care changes", async () => {
    vi.mocked(http.get).mockResolvedValue(
      result({ ...initial, marketing_allowed: false })
    );
    open();
    const control = await screen.findByRole("switch", { name: "For You" });
    expect(control.hasAttribute("disabled")).toBe(true);
    expect(control.getAttribute("aria-checked")).toBe("false");
    expect(
      screen
        .getByRole("switch", { name: "Care Summary" })
        .getAttribute("aria-checked")
    ).toBe("true");
    expect(http.put).not.toHaveBeenCalled();
  });

  it("requires reloading on a stale revision and refuses another user's settings", async () => {
    vi.mocked(http.put).mockRejectedValue(
      new HttpError("conflict", 409, "Conflict")
    );
    open();
    fireEvent.click(await screen.findByRole("switch", { name: "For You" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "elsewhere"
    );
    vi.mocked(http.get).mockResolvedValue(
      result({ ...initial, owner_id: "test-b" })
    );
    fireEvent.click(screen.getByText("Reload settings"));
    await screen.findByText(/couldn’t load/);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("closes the editor when the signed-in account changes", async () => {
    open();
    await screen.findByRole("switch", { name: "For You" });
    act(() => useAuthStore.setState({ userInfo: { id: "test-b" } as MeOut }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.put).not.toHaveBeenCalled();
  });
});
