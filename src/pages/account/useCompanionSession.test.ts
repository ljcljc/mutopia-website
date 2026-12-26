import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEYS } from "@/lib/storageKeys";
import { useCompanionSession } from "./useCompanionSession";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http", () => ({ http: { get } }));

function change(key: string | null, newValue: string | null, storageArea = localStorage) {
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea })); });
}

afterEach(() => { cleanup(); get.mockReset(); });

describe("Companion account changes in a second tab", () => {
  it("blocks late replies after logout even if a pending check returns the original owner", async () => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const { result } = renderHook(() => useCompanionSession("first"));
    change(STORAGE_KEYS.ACCESS_TOKEN, "rotation");
    expect(result.current.canContinue()).toBe(false);
    change(STORAGE_KEYS.ACCESS_TOKEN, null);
    expect(get.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => { resolve({ data: { id: "first" } }); });
    expect(result.current.status).toBe("ended");
    change(STORAGE_KEYS.USER_INFO, "new");
    expect(get).toHaveBeenCalledTimes(1);
    expect(result.current.canContinue()).toBe(false);
  });

  it("keeps a draft for the same account but closes it for another one", async () => {
    get.mockResolvedValueOnce({ data: { id: "first" } }).mockResolvedValueOnce({ data: { id: "second" } });
    const { result } = renderHook(() => useCompanionSession("first"));
    change(STORAGE_KEYS.ACCESS_TOKEN, "rotation");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.canContinue()).toBe(true);
    change(STORAGE_KEYS.USER_INFO, "changed");
    await waitFor(() => expect(result.current.status).toBe("ended"));
    expect(result.current.canContinue()).toBe(false);
  });

  it("checks independently if two tabs update in quick succession", async () => {
    get.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce({ data: { id: "second" } });
    const { result } = renderHook(() => useCompanionSession("first"));
    change(STORAGE_KEYS.ACCESS_TOKEN, "rotation");
    change(STORAGE_KEYS.ACCESS_TOKEN, "replacement");
    expect(get.mock.calls[0][1].signal.aborted).toBe(true);
    await waitFor(() => expect(result.current.status).toBe("ended"));
  });

  it("allows a retry without showing private information while offline", async () => {
    get.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: { id: "first" } });
    const { result } = renderHook(() => useCompanionSession("first"));
    change(STORAGE_KEYS.USER_INFO, "refresh");
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
    expect(result.current.canContinue()).toBe(false);
    await act(() => result.current.check());
    expect(result.current.status).toBe("ready");
  });

  it("ignores other storage and closes on a shared storage clear", () => {
    const { result } = renderHook(() => useCompanionSession("first"));
    change("layout", "compact");
    change(STORAGE_KEYS.USER_INFO, null, sessionStorage);
    expect(result.current.status).toBe("ready");
    expect(get).not.toHaveBeenCalled();
    change(null, null);
    expect(result.current.status).toBe("ended");
  });
});
