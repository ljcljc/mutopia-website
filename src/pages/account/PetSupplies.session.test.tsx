import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STORAGE_KEYS } from "@/lib/storageKeys";
import PetSupplies from "./PetSupplies";

const store = vi.hoisted(() => ({
  id: "a" as string | undefined, me: vi.fn(), create: vi.fn(), load: vi.fn(), patch: vi.fn(),
  account: { petsOwnerId: "a", pets: [{ id: 7, name: "Fern" }], fetchPets: vi.fn() },
}));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (pick: (s: object) => unknown) => pick({ userInfo: store.id ? { id: store.id } : null }),
}));
vi.mock("@/components/account/accountStore", () => ({ useAccountStore: () => store.account }));
vi.mock("@/components/layout/AccountContentContainer", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/http", () => ({ http: { get: store.me } }));
vi.mock("@/lib/api", () => ({
  getPetSupplyItems: store.load, createPetSupplyItem: store.create,
  updatePetSupplyItem: store.patch, archivePetSupplyItem: vi.fn(),
}));

const screenForOwner = () => <MemoryRouter><PetSupplies /></MemoryRouter>;
// An empty household has both a header action and a second empty-list action.
const button = (name: string) => screen.getAllByRole("button", { name })[0];
const saved = { id: 8, name: "A meds", pet_id: null, category: "food", quantity: 1, unit: "bags", low_stock_at: 1 };

function rotate() {
  fireEvent(window, new StorageEvent("storage", { key: STORAGE_KEYS.ACCESS_TOKEN, newValue: "rotation" }));
}
async function enter() {
  const page = render(screenForOwner());
  await waitFor(() => expect(button("Add an item")).toBeEnabled());
  fireEvent.click(button("Add an item"));
  const field = screen.getByLabelText("Item name");
  fireEvent.change(field, { target: { value: saved.name } });
  return { page, field };
}
beforeEach(() => {
  vi.resetAllMocks();
  store.id = "a";
  store.load.mockResolvedValue([]);
  store.create.mockResolvedValue(saved);
});
afterEach(cleanup);

it("does not display or load stock before the owner is known", () => {
  store.id = undefined;
  render(screenForOwner());
  expect(store.load).not.toHaveBeenCalled();
  expect(screen.queryByText("Add an item")).toBeNull();
});

it.each(["a", "b"])("pauses a queued submit until identity resolves to %s", async id => {
  let finish!: (reply: unknown) => void;
  store.me.mockReturnValueOnce(new Promise(done => { finish = done; }));
  const { field } = await enter();
  rotate();
  fireEvent.submit(field.closest("form")!);
  expect(store.create).not.toHaveBeenCalled();
  expect(field).not.toBeVisible();
  await act(async () => { finish({ data: { id } }); });
  if (id === "b") {
    expect(screen.queryByLabelText("Item name")).toBeNull();
    expect(store.create).not.toHaveBeenCalled();
    return;
  }
  expect(field).toHaveValue(saved.name);
  fireEvent.click(button("Add to list"));
  await screen.findByText("Supply added to your list.");
  expect(store.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: saved.name, pet_id: null }), "a");
});

it("does not redisplay a saved draft if a same-owner check overlapped its acknowledgement", async () => {
  let identify!: (reply: unknown) => void;
  let finish!: (reply: unknown) => void;
  store.me.mockReturnValueOnce(new Promise(done => { identify = done; }));
  store.create.mockReturnValueOnce(new Promise(done => { finish = done; }));
  await enter();
  fireEvent.click(button("Add to list"));
  rotate();
  await act(async () => { finish(saved); });
  expect(screen.queryByRole("heading", { name: saved.name })).toBeNull();
  await act(async () => { identify({ data: { id: "a" } }); });
  expect(screen.queryByLabelText("Item name")).toBeNull();
  expect(screen.getByText("Supply added to your list.")).toBeVisible();
  expect(store.create).toHaveBeenCalledTimes(1);
});

it("discards a prior user's draft and pet choices after a same-tab switch", async () => {
  const { page } = await enter();
  store.id = "b";
  page.rerender(screenForOwner());
  expect(screen.queryByLabelText("Item name")).toBeNull();
  await waitFor(() => expect(button("Add an item")).toBeEnabled());
  fireEvent.click(button("Add an item"));
  expect(screen.getByLabelText("Item name")).toHaveValue("");
  expect(screen.queryByRole("option", { name: "Fern" })).toBeNull();
});

it("closes a draft if the server detects a switch before the storage event", async () => {
  store.create.mockRejectedValueOnce({ status: 409, data: { code: "supply_account_changed" } });
  await enter();
  fireEvent.click(button("Add to list"));
  await screen.findByText("Your session changed");
  expect(screen.queryByLabelText("Item name")).toBeNull();
  expect(store.create).toHaveBeenCalledTimes(1);
});

it("cannot restore a draft on logout, even if a pending account check later succeeds", async () => {
  let finish!: (reply: unknown) => void;
  store.me.mockReturnValueOnce(new Promise(done => { finish = done; }));
  await enter();
  rotate();
  fireEvent(window, new StorageEvent("storage", { key: STORAGE_KEYS.ACCESS_TOKEN, newValue: null }));
  await act(async () => { finish({ data: { id: "a" } }); });
  expect(screen.queryByLabelText("Item name")).toBeNull();
  expect(store.create).not.toHaveBeenCalled();
});

it("does not apply a pending stock update after logout during its revision check", async () => {
  const row = { ...saved, updated_at: "v1" };
  let finish!: (rows: unknown[]) => void;
  store.load.mockResolvedValueOnce([row]).mockReturnValueOnce(new Promise(done => { finish = done; }));
  render(<MemoryRouter initialEntries={["/account/supplies?item=8"]}><PetSupplies /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText("New amount left in bags"), { target: { value: "3" } });
  fireEvent.click(button("Save amount"));
  expect(store.load).toHaveBeenCalledTimes(2);
  fireEvent(window, new StorageEvent("storage", { key: null, newValue: null }));
  await act(async () => { finish([row]); });
  expect(store.patch).not.toHaveBeenCalled();
  expect(screen.getByText("Your session changed")).toBeVisible();
});

it("reopens a hidden draft only after a successful same-owner recheck, without saving it", async () => {
  store.me.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce({ data: { id: "a" } });
  const { field } = await enter();
  rotate();
  fireEvent.click(await screen.findByRole("button", { name: "Check again" }));
  await waitFor(() => expect(field).toBeVisible());
  expect(field).toHaveValue(saved.name);
  expect(store.me).toHaveBeenCalledTimes(2);
  expect(store.create).not.toHaveBeenCalled();
});

it("ignores late success when a new account has opened another draft", async () => {
  let finish!: (reply: unknown) => void;
  store.create.mockReturnValueOnce(new Promise(done => { finish = done; }));
  const { page } = await enter();
  fireEvent.click(button("Add to list"));
  expect(store.create).toHaveBeenCalledTimes(1);
  store.id = "b";
  page.rerender(screenForOwner());
  await waitFor(() => expect(button("Add an item")).toBeEnabled());
  fireEvent.click(button("Add an item"));
  const field = screen.getByLabelText("Item name");
  fireEvent.change(field, { target: { value: "B food" } });
  await act(async () => { finish(saved); });
  expect(field).toHaveValue("B food");
  expect(screen.queryByText("Supply added to your list.")).toBeNull();
  expect(screen.queryByText(saved.name)).toBeNull();
});
