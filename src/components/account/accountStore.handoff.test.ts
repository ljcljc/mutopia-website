import { afterEach, describe, expect, it, vi } from "vitest";
import { useAccountStore } from "./accountStore";

const api = vi.hoisted(() => ({
  getPets: vi.fn(),
  owner: "first" as string | null,
  initialUserInfoRequest: undefined as Promise<void> | undefined,
  subscribe: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ getPets: api.getPets }));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: {
    subscribe: api.subscribe,
    getState: () => ({
      userInfo: api.owner ? { id: api.owner } : null,
      initialUserInfoRequest: api.initialUserInfoRequest,
    }),
  },
}));

const state = useAccountStore.getState;
const fetchPets = () => state().fetchPets();
afterEach(() => {
  useAccountStore.setState(useAccountStore.getInitialState(), true);
  api.owner = "first";
  api.initialUserInfoRequest = undefined;
  api.getPets.mockReset();
});

describe("Pet list used for QR handoff", () => {
  it("waits for startup identity before loading the pet list on a hard refresh", async () => {
    api.owner = null;
    let ready!: () => void;
    api.initialUserInfoRequest = new Promise<void>(resolve => { ready = resolve; });
    api.getPets.mockResolvedValue({ items: [{ id: 5 }] });
    const pending = Promise.all([fetchPets(), fetchPets()]);
    await Promise.resolve();
    expect(api.getPets).not.toHaveBeenCalled();
    expect(state().isLoadingPets).toBe(true);
    api.owner = "first";
    api.subscribe.mock.calls[0][0]({ userInfo: { id: "first" } }, { userInfo: null });
    ready();
    await pending;
    expect(api.getPets).toHaveBeenCalledTimes(1);
    expect(api.getPets.mock.calls[0][1].aborted).toBe(false);
    expect(state().pets).toEqual([{ id: 5 }]);
    expect(state().petsOwnerId).toBe("first");
    expect(state().isLoadingPets).toBe(false);
  });

  it("ends loading if startup finishes without an account", async () => {
    api.owner = null;
    api.initialUserInfoRequest = Promise.resolve();
    await fetchPets();
    expect(api.getPets).not.toHaveBeenCalled();
    expect(state().isLoadingPets).toBe(false);
    expect(state().petsLoadFailed).toBe(true);
  });

  it("does not share an in-flight list across accounts or accept its late result", async () => {
    let finish!: (value: unknown) => void;
    api.getPets.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const first = fetchPets();
    await Promise.resolve();
    const signal = api.getPets.mock.calls[0][1];
    api.owner = "second";
    api.getPets.mockResolvedValueOnce({ items: [{ id: 28 }] });
    await fetchPets();
    expect(signal.aborted).toBe(true);
    finish({ items: [{ id: 31 }] });
    await first;
    expect(state().petsOwnerId).toBe("second");
    expect(state().pets).toEqual([{ id: 28 }]);
    expect(state().isLoadingPets).toBe(false);
    expect(state().petsLoadFailed).toBe(false);
  });

  it("clears loaded names and cancels an outstanding refresh on sign-out", async () => {
    api.getPets.mockResolvedValueOnce({ items: [{ id: 31 }] });
    await fetchPets();
    let finish!: (value: unknown) => void;
    api.getPets.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const request = state().fetchPets({ force: true });
    await Promise.resolve();
    api.subscribe.mock.calls[0][0]({ userInfo: null }, { userInfo: { id: "first" } });
    expect(api.getPets.mock.calls[1][1].aborted).toBe(true);
    expect(state().pets).toEqual([]);
    finish({ items: [{ id: 31 }] });
    await request;
    expect(state().pets).toEqual([]);
    expect(state().petsOwnerId).toBeNull();
  });

  it("does not reuse a fresh list after switching accounts", async () => {
    api.getPets.mockResolvedValueOnce({ items: [{ id: 31 }] }).mockResolvedValueOnce({ items: [] });
    await Promise.all([fetchPets(), fetchPets()]);
    await fetchPets();
    expect(api.getPets).toHaveBeenCalledTimes(1);
    api.owner = "second";
    const next = fetchPets();
    expect(state().pets).toEqual([]);
    await next;
    expect(api.getPets).toHaveBeenCalledTimes(2);
  });

  it("distinguishes an unreadable list from a verified empty list and permits retry", async () => {
    api.getPets.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({}).mockResolvedValueOnce({ items: [] });
    await fetchPets();
    expect(state().petsLoadFailed).toBe(true);
    await fetchPets();
    expect(state().petsLoadFailed).toBe(true);
    await fetchPets();
    expect(state().petsLoadFailed).toBe(false);
    expect(state().pets).toEqual([]);
    expect(api.getPets).toHaveBeenCalledTimes(3);
  });
});
