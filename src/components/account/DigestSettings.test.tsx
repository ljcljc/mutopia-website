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
import { setLanguage } from "@/i18n/language";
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
    act(() => setLanguage("en"));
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
      next,
      { retry: 0, replayAfterRefresh: false }
    );
  });

  it("switches languages in place, including the 14-day window and conflict recovery", async () => {
    vi.mocked(http.put).mockRejectedValue(new HttpError("conflict", 409, "Conflict"));
    open();
    await screen.findByRole("switch", { name: "Care Summary" });
    act(() => setLanguage("zh"));
    expect(screen.getByRole("switch", { name: "为你精选" })).toBeChecked();
    fireEvent.change(screen.getByLabelText("照护总结推送频率"), { target: { value: "4" } });
    expect(screen.getByText(/每份照护总结仍只涵盖最近 14 天/)).toBeVisible();
    expect(screen.getByLabelText(/周一推送/)).toHaveValue("0");
    act(() => setLanguage("fr"));
    expect(screen.getByLabelText("Fréquence du bilan des soins")).toHaveValue("4");
    expect(screen.getByText(/14 derniers jours/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer mes préférences" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("modifiés ailleurs");
    act(() => setLanguage("zh"));
    expect(screen.getByRole("alert")).toHaveTextContent("其他地方");
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.put).toHaveBeenCalledTimes(1);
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
