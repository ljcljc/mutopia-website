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

  it.each(["marketing", "schedule", "uncertain"])(
    "waits for an earlier %s write on reopen and re-reads without replaying it",
    async kind => {
      const next = {
        ...initial,
        revision: 1,
        ...(kind === "schedule" ? { care_weeks: 4 } : { marketing_allowed: false }),
      };
      let complete!: () => void;
      const request = new Promise<ReturnType<typeof result>>((resolve, reject) => {
        complete = () => kind === "uncertain" ? reject(new Error("response lost")) : resolve(result(next));
      });
      vi.mocked(http.put).mockReturnValueOnce(request);
      open();
      if (kind === "schedule") {
        fireEvent.change(await screen.findByLabelText("Care Summary frequency"), { target: { value: "4" } });
        fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
      } else {
        fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
        fireEvent.click(screen.getByRole("button", { name: "Stop marketing messages" }));
      }
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      fireEvent.click(screen.getByRole("button", { name: "Notification settings" }));
      const requestsWhileSaving = vi.mocked(http.get).mock.calls.length;
      vi.mocked(http.get).mockResolvedValue(result(next));
      await act(async () => { complete(); await request.catch(() => undefined); });
      expect(requestsWhileSaving).toBe(1);
      const offers = await screen.findByRole("switch", { name: "For You" });
      expect(offers).toHaveProperty("disabled", !next.marketing_allowed);
      expect(screen.getByLabelText("Care Summary frequency")).toHaveValue(String(next.care_weeks));
      expect(http.get).toHaveBeenCalledTimes(2);
      expect(http.put).toHaveBeenCalledTimes(1);
    }
  );

  it("does not issue an abandoned settings read or hold another owner behind the previous write", async () => {
    let finish!: () => void;
    const request = new Promise<ReturnType<typeof result>>(resolve => {
      finish = () => resolve(result({ ...initial, revision: 1, marketing_allowed: false }));
    });
    vi.mocked(http.put).mockReturnValueOnce(request);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop marketing messages" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Notification settings" }));
    act(() => useAuthStore.setState({ userInfo: { id: "test-b" } as MeOut }));
    vi.mocked(http.get).mockResolvedValueOnce(result({ ...initial, owner_id: "test-b", care_weeks: 4 }));
    fireEvent.click(screen.getByRole("button", { name: "Notification settings" }));
    const newOwner = await screen.findByLabelText("Care Summary frequency");
    expect(newOwner).toHaveValue("4");
    await act(async () => { finish(); await request; });
    expect(http.get).toHaveBeenCalledTimes(2);
    expect(newOwner).toHaveValue("4");
    expect(screen.getByRole("switch", { name: "For You" })).toBeEnabled();
    expect(http.put).toHaveBeenCalledTimes(1);
  });

  it("can dismiss marketing confirmation without writing and localizes the close control", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
    act(() => setLanguage("fr"));
    expect(screen.getByRole("button", { name: "Fermer" })).toBeEnabled();
    act(() => setLanguage("zh"));
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.put).not.toHaveBeenCalled();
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

  it("warns before discarding an unsaved offer frequency and shows the saved one on re-entry", async () => {
    const stopped = { ...initial, marketing_allowed: false, revision: 1 };
    vi.mocked(http.put).mockResolvedValueOnce(result(stopped)).mockResolvedValueOnce(result({ ...initial, revision: 2 }));
    open();
    fireEvent.change(await screen.findByLabelText("For You frequency"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Manage marketing messages" }));
    expect(screen.getByText(/discards your unsaved/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Stop marketing messages" }));
    fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
    expect(screen.getByText(/every 2 weeks/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Allow marketing messages" }));
    expect(await screen.findByLabelText("For You frequency")).toHaveValue("2");
    expect(http.put).toHaveBeenCalledTimes(2);
  });

  it("turns off account marketing separately and keeps unsaved care edits in the dialog", async () => {
    const stopped = { ...initial, marketing_allowed: false, revision: 1 };
    vi.mocked(http.put).mockResolvedValueOnce(result(stopped));
    open();
    fireEvent.change(await screen.findByLabelText("Care Summary frequency"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Manage marketing messages" }));
    expect(http.put).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save preferences" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stop marketing messages" }));
    expect(await screen.findByRole("switch", { name: "For You" })).toBeDisabled();
    expect(screen.getByLabelText("Care Summary frequency")).toHaveValue("4");
    expect(http.put).toHaveBeenCalledExactlyOnceWith(
      "/api/messages/marketing-consent",
      { owner_id: "test-a", revision: 0, allow_marketing: false },
      { retry: 0, replayAfterRefresh: false }
    );
    vi.mocked(http.put).mockResolvedValueOnce(result({ ...stopped, care_weeks: 4, revision: 2 }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(http.put).toHaveBeenLastCalledWith("/api/messages/digest-preferences",
      { ...stopped, care_weeks: 4 }, { retry: 0, replayAfterRefresh: false });
  });

  it("requires a separate choice to opt in and does not turn a paused For You back on", async () => {
    const paused = { ...initial, offer_weeks: 0, marketing_allowed: false };
    vi.mocked(http.get).mockResolvedValue(result(paused));
    vi.mocked(http.put).mockResolvedValueOnce(result({ ...paused, marketing_allowed: true, revision: 1 }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
    expect(screen.getByText("For You will stay off until you turn it on.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(http.put).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Manage marketing messages" }));
    act(() => setLanguage("fr"));
    expect(screen.getByRole("button", { name: "Autoriser les messages promotionnels" })).toBeVisible();
    act(() => setLanguage("zh"));
    fireEvent.click(screen.getByRole("button", { name: "允许接收营销消息" }));
    const control = await screen.findByRole("switch", { name: "为你精选" });
    expect(control).not.toBeDisabled();
    expect(control).not.toBeChecked();
    expect(http.put).toHaveBeenCalledExactlyOnceWith("/api/messages/marketing-consent",
      { owner_id: "test-a", revision: 0, allow_marketing: true },
      { retry: 0, replayAfterRefresh: false });
  });

  it.each([2, 4])("shows the stored %i week For You schedule before allowing marketing", async weeks => {
    vi.mocked(http.get).mockResolvedValue(result({ ...initial, marketing_allowed: false, offer_weeks: weeks }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
    expect(screen.getByText(new RegExp("every " + weeks + " weeks"))).toBeVisible();
    act(() => useAuthStore.setState({ userInfo: { id: "other" } as MeOut }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(http.put).not.toHaveBeenCalled();
  });

  it.each([{ owner_id: "other" }, { revision: 4 }, { marketing_allowed: true }, { offer_weeks: 0 }])(
    "rejects an unconfirmed or mismatched marketing response %o", async change => {
      vi.mocked(http.put).mockResolvedValueOnce(result({
        ...initial, revision: 1, marketing_allowed: false, ...change,
      }));
      open();
      fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
      fireEvent.click(screen.getByRole("button", { name: "Stop marketing messages" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t confirm/);
      expect(http.put).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("switch")).toBeNull();
    }
  );

  it("does not replay a marketing request when the other device changed the settings", async () => {
    vi.mocked(http.put).mockRejectedValueOnce(new HttpError("conflict", 409, "Conflict"));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Manage marketing messages" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop marketing messages" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/elsewhere/);
    vi.mocked(http.get).mockResolvedValueOnce(result({ ...initial, revision: 1, marketing_allowed: false }));
    fireEvent.click(screen.getByRole("button", { name: "Reload settings" }));
    expect(await screen.findByRole("switch", { name: "For You" })).toBeDisabled();
    expect(http.put).toHaveBeenCalledTimes(1);
  });
});
