import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import PetExpenses from "./PetExpenses";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  change: vi.fn(),
  create: vi.fn(),
  attach: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
  account: { fetchPets: vi.fn(), pets: [{ id: 7, name: "Maple" }] },
}));
vi.mock("@/components/account/accountStore", () => ({
  useAccountStore: () => api.account,
}));
vi.mock("@/components/layout/AccountContentContainer", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock("@/lib/api", () => ({
  getPetSpending: api.list,
  updatePetSpend: api.change,
  createPetSpend: api.create,
  uploadPetSpendReceipt: api.attach,
  readPetSpendReceipt: api.read,
  deletePetSpendReceipt: api.remove,
}));

const entry = {
  id: 88,
  revision: "r1",
  pet_id: 7,
  category: "food",
  spend_date: "2026-12-04",
  merchant: "Sample Market",
  description: "Training treats",
  amount: "24.40",
  receipt_url: null,
};
const month = {
  items: [entry],
  total_amount: "24.40",
  category_totals: [{ category: "food", amount: "24.40", count: 1 }],
  has_more: false,
  total_count: 1,
};
function Trace() {
  return <output data-testid="path">{useLocation().search}</output>;
}
function show(search = "?month=2026-12&expense=88") {
  render(
    <MemoryRouter initialEntries={["/account/expenses" + search]}>
      <PetExpenses />
      <Trace />
    </MemoryRouter>
  );
}
function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}
function change(name: string, value: string) {
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
describe("Household spending", () => {
  it("opens a purchase beyond the first page and filters without changing the month total", async () => {
    const other = {
      ...entry,
      merchant: "Household Store",
      pet_id: null,
      category: "supplies",
      amount: "10.00",
      id: 89,
    };
    const totals = {
      total_count: 2, total_amount: 34.4,
      category_totals: [...month.category_totals,{ category: "supplies", amount: "10.00", count: 1 }],
    };
    api.list
      .mockResolvedValueOnce({ ...month, ...totals, items: [other], has_more: true })
      .mockResolvedValueOnce({ ...month, ...totals });
    show();
    expect(await screen.findByText("Edit purchase")).toBeTruthy();
    expect(api.list).toHaveBeenLastCalledWith({ month: "2026-12", offset: 1 });
    change("Filter by pet", "household");
    expect(screen.getByText(/1 matching.*10.00.*34.40/)).toBeTruthy();
    expect(screen.queryByText("Sample Market")).toBeNull();
    click("Clear filters");
    change("Filter by category", "food");
    expect(screen.queryByText("Household Store")).toBeNull();
    expect(screen.getByText(/1 matching.*24.40.*34.40/)).toBeTruthy();
  });

  it.each(["conflict","new version","mixed totals","overlap","different categories"])(
    "reads the month again once rather than mixing transactions (%s)", async kind => {
      const first={...month,month:"2026-12",total_amount:"48.80",total_count:2,
        category_totals:[{category:"food",amount:48.8,count:2}],has_more:true,
        page_version:kind==="overlap"||kind==="mixed totals"?undefined:"A"};
      api.list.mockResolvedValueOnce(first);
      if(kind==="conflict")api.list.mockRejectedValueOnce({status:409});
      else api.list.mockResolvedValueOnce({...first,has_more:false,
        page_version:kind==="new version"?"B":first.page_version,
        total_amount:kind==="mixed totals"?48.99:first.total_amount,
        items:[{...entry,id:kind==="overlap"?88:87,category:kind==="different categories"?"medical":"food",merchant:"Stale purchase"}]});
      api.list.mockResolvedValueOnce({...month,items:[{...entry,merchant:"Reconciled purchase"}],page_version:"C"});
      show();
      await screen.findByText("Reconciled purchase");
      expect(screen.queryByText("Stale purchase")).toBeNull();
      expect(screen.getByText(/spending changed/i)).toBeTruthy();
      expect(api.list).toHaveBeenCalledTimes(3);
      if(first.page_version)expect(api.list.mock.calls[1][0].pageVersion).toBe("A");
      expect(api.list).toHaveBeenLastCalledWith({month:"2026-12"});
    }
  );

  it("stops after two conflicts and never displays a partial month",async()=>{
    const first={...month,has_more:true,page_version:"v1",total_count:2};
    api.list.mockResolvedValueOnce(first).mockRejectedValueOnce({status:409})
      .mockResolvedValueOnce({...first,page_version:"v2"}).mockRejectedValueOnce({status:409});
    show();
    await screen.findByText("Retry");
    expect(api.list).toHaveBeenCalledTimes(4);
    expect(screen.queryByText("Sample Market")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    api.list.mockResolvedValueOnce(month);
    click("Retry");
    await screen.findByText("Sample Market");
  });

  it("moves an edited purchase to another month and keeps the same ID", async () => {
    const moved = {
      ...entry,
      spend_date: "2026-11-05",
      amount: 16,
      pet_id: null,
    };
    api.list
      .mockResolvedValueOnce(month)
      .mockResolvedValueOnce({ ...month, items: [moved], total_amount: 16, category_totals: [{ category:"food", count:1, amount:16 }] });
    api.change.mockResolvedValueOnce(moved);
    show();
    fireEvent.click(await screen.findByText("Edit purchase"));
    change("Purchase date", "2026-11-05");
    change("Amount", "16.00");
    change("Pet (optional)", "");
    click("Save changes");
    await waitFor(() =>
      expect(api.list).toHaveBeenCalledWith({ month: "2026-11" })
    );
    expect(api.change).toHaveBeenCalledWith(
      88,
      expect.objectContaining({
        amount: 16,
        pet_id: null,
        revision: "r1",
        spend_date: "2026-11-05",
      })
    );
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.getByTestId("path").textContent).toBe(
      "?month=2026-11&expense=88"
    );
  });

  it("uploads only the photo on retry and revokes the private preview on close", async () => {
    api.list.mockResolvedValueOnce(month);
    const receipt = new File(["fixture"], "receipt.png", { type: "image/png" });
    api.attach
      .mockRejectedValueOnce(new Error("Upload interrupted"))
      .mockResolvedValueOnce({ receipt_url: "private", revision: "r2" });
    api.read.mockResolvedValueOnce(receipt);
    api.remove.mockResolvedValueOnce({ receipt_url: null, revision: "r3" });
    const revoke = vi.fn();
    const original = URL;
    vi.stubGlobal(
      "URL",
      class extends original {
        static createObjectURL = () => "blob:receipt";
        static revokeObjectURL = revoke;
      }
    );
    show();
    const input = await screen.findByLabelText("Choose receipt image");
    fireEvent.change(input, { target: { files: [receipt] } });
    click("Attach receipt");
    await screen.findByText(/Upload interrupted/);
    click("Attach receipt");
    fireEvent.click(await screen.findByText("View receipt"));
    expect(api.attach).toHaveBeenLastCalledWith(88, receipt, "r1");
    expect(
      (await screen.findByAltText("Original receipt")).getAttribute("src")
    ).toBe("blob:receipt");
    click("Hide receipt");
    expect(revoke).toHaveBeenCalledWith("blob:receipt");
    click("Remove receipt");
    expect(api.remove).not.toHaveBeenCalled();
    click("Remove image");
    await screen.findByText(/Receipt removed/);
    expect(api.remove).toHaveBeenCalledWith(88, "r2");
    expect(api.create).not.toHaveBeenCalled();
    expect(screen.getByText("Sample Market")).toBeTruthy();
  });

  it("ignores late month results and never presents an incomplete month as empty", async () => {
    let complete!: (value: unknown) => void;
    api.list
      .mockReturnValueOnce(
        new Promise((resolve) => {
          complete = resolve;
        })
      )
      .mockResolvedValueOnce({ ...month, has_more: true })
      .mockResolvedValueOnce(month);
    show();
    change("Month", "2026-11");
    await screen.findByRole("alert");
    complete(month);
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(3));
    expect(screen.queryByText("Sample Market")).toBeNull();
    expect(screen.getByText("Retry")).toBeTruthy();
  });
});
