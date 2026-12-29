import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PetSupplies from "./PetSupplies";
import { STORAGE_KEYS } from "@/lib/storageKeys";

const api = vi.hoisted(() => ({
  load: vi.fn(), save: vi.fn(), archive: vi.fn(), create: vi.fn(),
  account: { petsOwnerId: "fixture-owner", pets: [{ id: 1, name: "Maple" }, { id: 2, name: "Plum" }], fetchPets: vi.fn() },
}));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (select: (state: { userInfo: { id: string } }) => unknown) =>
    select({ userInfo: { id: "fixture-owner" } }),
}));
vi.mock("@/components/account/accountStore", () => ({ useAccountStore: () => api.account }));
vi.mock("@/components/layout/AccountContentContainer", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/api", () => ({
  getPetSupplyItems: api.load, updatePetSupplyItem: api.save,
  archivePetSupplyItem: api.archive, createPetSupplyItem: api.create,
}));

const item = { id: 15, pet_id: 2, pet_name: "Plum", category: "food", name: "Kibble",
  quantity: "0.25", low_stock_at: "1.00", unit: "bags", is_low: true,
  remind_when_low: true, updated_at: "v1" };
const other = { ...item, id: 12, pet_id: 1, pet_name: "Maple" };

function open(query = "?item=15&pet_id=2") {
  render(<MemoryRouter initialEntries={["/account/supplies" + query]}><PetSupplies /></MemoryRouter>);
}
const byName = (name: string) => screen.getByRole("button", { name });
const input = () => screen.findByLabelText("New amount left in bags") as Promise<HTMLInputElement>;
beforeEach(() => {
  vi.resetAllMocks();
  api.load.mockResolvedValue([other, item]);
});
afterEach(cleanup);

describe("Companion low supply handoff", () => {
  it("opens only the requested item, then updates just the count after an explicit save", async () => {
    api.save.mockResolvedValue({ ...item, quantity: "3.50", is_low: false, updated_at: "v2" });
    open();
    const field = await input();
    const card = within(screen.getByRole("region", { name: "Check supply" }));
    expect(card.getByText(/Plum/)).toBeTruthy();
    expect(card.queryByText(/Maple/)).toBeNull();
    expect(api.save).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "3.5" } });
    fireEvent.click(byName("Save amount"));
    await screen.findByText(/Amount updated/);
    expect(api.save.mock.calls).toEqual([[15, { quantity: 3.5 }, "v1"]]);
    expect(screen.getByRole("link", { name: "Back to Pet Companion" }).getAttribute("href")).toBe("/account/companion?pet_id=2");
    expect(screen.getAllByText("Low")).toHaveLength(1);
  });

  it.each(["?item=12&pet_id=2", "?item=99&pet_id=2", "?item=15&item=12", "?item=15&pet_id=2&pet_id=1", "?item=15.0"])(
    "does not silently choose a different supply for %s", async query => {
      open(query);
      await screen.findByText(/This supply link is no longer available/);
      expect(screen.queryByLabelText("New amount left in bags")).toBeNull();
      expect(api.save).not.toHaveBeenCalled();
    });

  it("keeps household items shared, supports zero and does not turn blanks into zero", async () => {
    const shared = { ...item, pet_id: null, pet_name: null };
    api.load.mockResolvedValue([shared]);
    api.save.mockResolvedValue({ ...shared, quantity: "0.00", updated_at: "v2" });
    open();
    const field = await input();
    expect(within(screen.getByRole("region", { name: "Check supply" })).getByText(/Household/)).toBeTruthy();
    for (const value of ["", "-1", "1.237", "1000000"]) {
      fireEvent.change(field, { target: { value } });
      expect((byName("Save amount") as HTMLButtonElement).disabled).toBe(true);
    }
    fireEvent.change(field, { target: { value: "0" } });
    fireEvent.click(byName("Save amount"));
    await waitFor(() => expect(api.save.mock.calls).toEqual([[15, { quantity: 0 }, "v1"]]));
    expect(api.create).not.toHaveBeenCalled();
  });

  it("reloads a newer count before writing, and keeps the other device’s change", async () => {
    api.load.mockResolvedValueOnce([item]).mockResolvedValue([{ ...item, quantity: "6", updated_at: "v3", is_low: false }]);
    open();
    fireEvent.change(await input(), { target: { value: "3" } });
    fireEvent.click(byName("Save amount"));
    await screen.findByText(/changed since you opened/);
    expect((await input()).value).toBe("6");
    expect(api.save).not.toHaveBeenCalled();
  });

  it("offers retry after a failed load without claiming the list is empty", async () => {
    api.load.mockRejectedValueOnce(new Error("Offline"));
    open();
    await screen.findByText("Offline");
    expect(screen.queryByText("Your list is empty.")).toBeNull();
    fireEvent.click(byName("Retry"));
    await input();
  });

  it("prevents the full editor from resetting a restock made on another device", async () => {
    api.load.mockResolvedValueOnce([item]).mockResolvedValue([{ ...item, quantity: "5", updated_at: "v3", is_low: false }]);
    open("");
    fireEvent.click(await screen.findByRole("button", { name: "Update" }));
    const field = screen.getByLabelText("Amount left") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "" } });
    expect(field.value).toBe("");
    fireEvent.change(field, { target: { value: "2" } });
    fireEvent.click(byName("Save changes"));
    await screen.findByText(/changed since you opened/);
    expect(api.save).not.toHaveBeenCalled();
    expect(screen.getByText(/5 bags left/)).toBeTruthy();
  });

  it("keeps the single-field draft on a conflict after reading and retries with the latest version", async () => {
    const recent = { ...item, quantity: "8", updated_at: "v2" };
    api.load.mockResolvedValueOnce([item]).mockResolvedValueOnce([item]).mockResolvedValue([recent]);
    api.save.mockRejectedValueOnce({ status: 409 }).mockResolvedValueOnce({ ...recent, quantity: "4", updated_at: "v3" });
    open();
    fireEvent.change(await input(), { target: { value: "3" } });
    fireEvent.click(byName("Save amount"));
    const comparison = within(await screen.findByRole("region", { name: "Review supply changes" }));
    expect(comparison.getByText(/3 bags/)).toBeTruthy();
    expect(comparison.getByText(/8 bags/)).toBeTruthy();
    expect((await input()).value).toBe("8");
    fireEvent.change(await input(), { target: { value: "4" } });
    fireEvent.click(byName("Save amount"));
    await screen.findByText(/Amount updated/);
    expect(api.save.mock.calls).toEqual([[15, { quantity: 3 }, "v1"], [15, { quantity: 4 }, "v2"]]);
    expect(screen.queryByText("Your draft")).toBeNull();
  });

  it("preserves a detail edit for review instead of resetting a concurrent restock", async () => {
    const recent = { ...item, quantity: "8", updated_at: "v2" };
    api.load.mockResolvedValueOnce([item]).mockResolvedValueOnce([item]).mockResolvedValue([recent]);
    api.save.mockRejectedValueOnce({ status: 409 });
    open("");
    fireEvent.click(await screen.findByRole("button", { name: "Update" }));
    fireEvent.change(screen.getByLabelText("Item name"), { target: { value: "New name" } });
    fireEvent.click(byName("Save changes"));
    const panel = within(await screen.findByRole("region", { name: "Review supply changes" }));
    expect(panel.getByText(/New name/)).toBeTruthy();
    expect(panel.getByText(/8 bags/)).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith(15, expect.objectContaining({ name: "New name" }), "v1");
    fireEvent.click(byName("Update"));
    expect((screen.getByLabelText("Amount left") as HTMLInputElement).value).toBe("8");
    expect(screen.getByText("Your draft")).toBeTruthy();
  });

  it("closes the old removal prompt and requires a new decision after a concurrent change", async () => {
    api.load.mockResolvedValueOnce([item]).mockResolvedValueOnce([item])
      .mockResolvedValue([{ ...item, quantity: "8", updated_at: "v2" }]);
    api.archive.mockRejectedValueOnce({ status: 409 }).mockResolvedValueOnce({ ok: true });
    open("");
    fireEvent.click(await screen.findByRole("button", { name: "Remove Kibble for Plum" }));
    fireEvent.click(byName("Confirm removal"));
    await screen.findByText(/Nothing was removed/);
    expect(screen.queryByText("Confirm removal")).toBeNull();
    expect(api.archive).toHaveBeenCalledTimes(1);
    fireEvent.click(byName("Remove Kibble for Plum"));
    expect(screen.getByText(/Remove Kibble for Plum.*8 bags/)).toBeTruthy();
    fireEvent.click(byName("Confirm removal"));
    await screen.findByText(/removed from your supply list/);
    expect(api.archive.mock.calls).toEqual([[15, "v1"], [15, "v2"]]);
  });

  it("blocks stale removal before the request and handles an item removed after the recheck", async () => {
    api.load.mockResolvedValueOnce([item]).mockResolvedValueOnce([{ ...item, updated_at: "v2" }])
      .mockResolvedValueOnce([{ ...item, updated_at: "v2" }]).mockResolvedValue([]);
    api.archive.mockRejectedValueOnce({ status: 404 });
    open("");
    fireEvent.click(await screen.findByRole("button", { name: "Remove Kibble for Plum" }));
    fireEvent.click(byName("Confirm removal"));
    await screen.findByText(/Nothing was removed/);
    expect(api.archive).not.toHaveBeenCalled();
    fireEvent.click(byName("Remove Kibble for Plum"));
    fireEvent.click(byName("Confirm removal"));
    await screen.findByText(/no longer available/);
    expect(screen.queryByText("Confirm removal")).toBeNull();
    expect(api.archive.mock.calls).toEqual([[15, "v2"]]);
  });

  it("keeps the amount after a lost reply and checks again before a manual retry", async () => {
    api.load.mockResolvedValueOnce([item]).mockResolvedValueOnce([item])
      .mockResolvedValue([{ ...item, updated_at: "v3", quantity: "4" }]);
    api.save.mockRejectedValueOnce({ status: 0 });
    open();
    fireEvent.change(await input(), { target: { value: "8" } });
    fireEvent.click(byName("Save amount"));
    await screen.findByText(/Couldn’t confirm/);
    expect((await input()).value).toBe("8");
    fireEvent.click(byName("Save amount"));
    await screen.findByText(/changed since you opened/);
    expect((await input()).value).toBe("4");
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation before removing an item and identifies the pet", async () => {
    open("");
    fireEvent.click(await screen.findByRole("button", { name: "Remove Kibble for Plum" }));
    expect(api.archive).not.toHaveBeenCalled();
    fireEvent.click(byName("Keep item"));
    expect(api.archive).not.toHaveBeenCalled();
    fireEvent.click(byName("Remove Kibble for Plum"));
    fireEvent.click(byName("Confirm removal"));
    await screen.findByText(/removed from your supply list/);
    expect(api.archive.mock.calls).toEqual([[15, "v1"]]);
  });
});


describe("New household supply account scope", () => {
  async function draft() {
    open("");
    await waitFor(() => expect((byName("Add an item") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(byName("Add an item"));
    fireEvent.change(screen.getByLabelText("Item name"), { target: { value: "Household wipes" } });
  }

  it("retries the same supply after a lost response but gives a deliberate second item a new key", async () => {
    const saved = { ...item, id: 81, pet_id: null, name: "Household wipes" };
    api.create.mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValueOnce(saved).mockResolvedValueOnce({ ...saved, id: 82 });
    await draft();
    fireEvent.click(byName("Add to list"));
    await screen.findByText(/couldn’t confirm the save/i);
    expect(api.create).toHaveBeenCalledTimes(1);
    const first = api.create.mock.calls[0][0].idempotency_key;
    expect(first).toMatch(/^[a-z0-9-]{8,64}$/i);
    fireEvent.click(byName("Retry save"));
    await screen.findByText("Supply added to your list.");
    expect(api.create.mock.calls[1]).toEqual(api.create.mock.calls[0]);
    fireEvent.click(byName("Add an item"));
    fireEvent.change(screen.getByLabelText("Item name"), {target: {value: saved.name}});
    fireEvent.click(byName("Add to list"));
    await screen.findByText("Supply added to your list.");
    expect(api.create.mock.calls[2][0].idempotency_key).toBeTruthy();
    expect(api.create.mock.calls[2][0].idempotency_key).not.toBe(first);
  });

  it("does not silently add a changed draft or re-create a removed item after a lost reply", async () => {
    api.create.mockRejectedValueOnce({status: 504}).mockRejectedValueOnce({
      status: 409, data: { code: "idempotency_conflict" },
    });
    await draft();
    fireEvent.click(byName("Add to list"));
    await screen.findByText(/couldn’t confirm the save/i);
    const field = screen.getByLabelText("Item name");
    fireEvent.change(field, { target: { value: "Changed wipes" } });
    fireEvent.click(byName("Retry save"));
    expect(await screen.findByText(/check your list before adding/i)).toBeVisible();
    expect(api.create.mock.calls[1][0].idempotency_key).toBe(api.create.mock.calls[0][0].idempotency_key);
    expect(field).toHaveValue("Changed wipes");
    fireEvent.submit(field.closest("form")!);
    expect(api.create).toHaveBeenCalledTimes(2);
    fireEvent.click(byName("Review supply list"));
    await waitFor(() => expect(screen.queryByLabelText("Item name")).toBeNull());
    expect(api.load).toHaveBeenCalledTimes(2);
    expect(api.save).not.toHaveBeenCalled();
  });

  it("binds an unassigned draft to the current account and still saves it", async () => {
    api.create.mockResolvedValue({ ...item, id: 90, pet_id: null, name: "Household wipes" });
    await draft();
    fireEvent.click(byName("Add to list"));
    await screen.findByText("Supply added to your list.");
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ pet_id: null }), "fixture-owner");
  });

  it("closes the old draft if the server detects a changed household without an event", async () => {
    api.create.mockRejectedValueOnce({ status: 409, data: { code: "supply_account_changed" } });
    await draft();
    fireEvent.click(byName("Add to list"));
    expect(await screen.findByRole("link", { name: "Reopen supplies" })).toHaveAttribute("href", "/account/supplies");
    expect(screen.queryByLabelText("Item name")).toBeNull();
    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it("closes a household draft after another tab signs out", async () => {
    await draft();
    const save = byName("Add to list");
    act(() => window.dispatchEvent(new StorageEvent("storage", {
      key: STORAGE_KEYS.ACCESS_TOKEN, newValue: null, storageArea: localStorage,
    })));
    await screen.findByText("Your session changed");
    fireEvent.click(save);
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Item name")).toBeNull();
  });
});
