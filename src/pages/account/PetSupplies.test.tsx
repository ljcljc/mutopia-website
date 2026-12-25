import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PetSupplies from "./PetSupplies";

const api = vi.hoisted(() => ({
  load: vi.fn(), save: vi.fn(), archive: vi.fn(), create: vi.fn(),
  account: { pets: [{ id: 1, name: "Maple" }, { id: 2, name: "Plum" }], fetchPets: vi.fn() },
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
    expect(api.save.mock.calls).toEqual([[15, { quantity: 3.5 }]]);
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
    await waitFor(() => expect(api.save.mock.calls).toEqual([[15, { quantity: 0 }]]));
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

  it("requires confirmation before removing an item and identifies the pet", async () => {
    open("");
    fireEvent.click(await screen.findByRole("button", { name: "Remove Kibble for Plum" }));
    expect(api.archive).not.toHaveBeenCalled();
    fireEvent.click(byName("Keep item"));
    expect(api.archive).not.toHaveBeenCalled();
    fireEvent.click(byName("Remove Kibble for Plum"));
    fireEvent.click(byName("Confirm removal"));
    await screen.findByText(/removed from your supply list/);
    expect(api.archive.mock.calls).toEqual([[15]]);
  });
});
