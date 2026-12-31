import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import PetExpenses from "./PetExpenses";
import { STORAGE_KEYS } from "@/lib/storageKeys";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  list: vi.fn(),
  change: vi.fn(),
  create: vi.fn(),
  attach: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
  erase: vi.fn(),
  account: { petsOwnerId: "home-a", fetchPets: vi.fn(), pets: [{ id: 7, name: "Maple" }] },
}));
vi.mock("@/lib/http", () => ({ http: { get: api.me } }));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (selector: (state: object) => unknown) => selector({ userInfo: { id: "home-a" } }),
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
  deletePetSpend: api.erase,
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
  it.each(["home-a", "home-b"])("pauses a queued save while another tab signs in as %s", async owner => {
    api.list.mockResolvedValue(month);
    let identify!: (state: unknown) => void;
    api.me.mockReturnValueOnce(new Promise(done => { identify = done; }));
    show("?month=2026-12&new=1");
    const input = await screen.findByLabelText("Amount");
    change("Amount", "18.05");
    fireEvent(window, new StorageEvent("storage", { key: STORAGE_KEYS.ACCESS_TOKEN, newValue: "rotated" }));
    expect(api.me).toHaveBeenCalledTimes(1);
    expect(input).not.toBeVisible();
    fireEvent.submit(input.closest("form")!);
    expect(api.create).not.toHaveBeenCalled();
    await act(async () => { identify({ data: { id: owner } }); });
    if (owner === "home-a") {
      expect(input).toBeVisible();
      expect(input).toHaveValue(18.05);
    } else {
      expect(screen.queryByLabelText("Amount")).toBeNull();
      expect(screen.queryByText(entry.merchant)).toBeNull();
    }
    expect(api.create).not.toHaveBeenCalled();
    expect(api.attach).not.toHaveBeenCalled();
  });

  it("closes a mismatched household even if the storage event never arrives", async () => {
    api.list.mockResolvedValue(month);
    api.create.mockRejectedValueOnce({ status: 409, data: { code: "spending_account_changed" } });
    show("?month=2026-12&new=1");
    await screen.findByLabelText("Amount");
    change("Amount", "18.05");
    click("Save expense");
    expect(await screen.findByRole("link", { name: "Reopen Pet Spending" })).toHaveAttribute("href", "/account/expenses");
    expect(screen.queryByLabelText("Amount")).toBeNull();
    expect(screen.queryByText(entry.merchant)).toBeNull();
    expect(api.attach).not.toHaveBeenCalled();
    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it.each(["home-a", "home-b"])("verifies a refreshed login before permitting an explicit retry by %s", async owner => {
    api.list.mockResolvedValue(month);
    api.create.mockRejectedValueOnce({ status: 401 }).mockResolvedValueOnce(entry);
    api.me.mockResolvedValueOnce({data: {id: owner}});
    show("?month=2026-12&new=1");
    await screen.findByLabelText("Amount");
    change("Amount", "24.40");
    click("Save expense");
    await waitFor(() => expect(api.me).toHaveBeenCalledTimes(1));
    expect(api.create).toHaveBeenCalledTimes(1);
    if (owner === "home-a") {
      expect(await screen.findByText("Your sign-in was refreshed. Check the details and save again.")).toBeVisible();
      expect(screen.getByLabelText("Amount")).toHaveValue(24.40);
      click("Save expense");
      await waitFor(() => expect(api.create).toHaveBeenCalledTimes(2));
      expect(api.create.mock.calls[1][0]).toEqual(api.create.mock.calls[0][0]);
    } else {
      expect(await screen.findByText("Your session changed")).toBeVisible();
      expect(screen.queryByLabelText("Amount")).toBeNull();
    }
  });

  it("keeps the household draft owner and retry key after a lost acknowledgement", async () => {
    api.list.mockResolvedValue(month);
    api.create.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce({
      ...entry, pet_id: null, receipt_url: "already-there",
    });
    show("?month=2026-12&new=1");
    await screen.findByLabelText("Amount");
    change("Amount", "24.40");
    change("Purchase date", entry.spend_date);
    fireEvent.change(screen.getByLabelText("Choose a receipt photo"), {
      target: { files: [new File(["stub"], "draft.png", { type: "image/png" })] },
    });
    click("Save expense");
    await screen.findByText(/Offline/);
    click("Save expense");
    await screen.findByText(/already has a receipt/);
    expect(api.create).toHaveBeenCalledTimes(2);
    const [first, second] = api.create.mock.calls;
    expect(first[0]).toMatchObject({ expected_owner_id: "home-a", pet_id: null });
    expect(first[0].idempotency_key).toBeTruthy();
    expect(second[0]).toEqual(first[0]);
    expect(api.attach).not.toHaveBeenCalled();
  });

  it("does not upload a pending receipt or navigate after another tab signs out", async () => {
    api.list.mockResolvedValue(month);
    let finish!: (result: unknown) => void;
    api.create.mockReturnValueOnce(new Promise(done => { finish = done; }));
    show("?month=2026-12&new=1");
    await screen.findByLabelText("Amount");
    change("Amount", "24.40");
    fireEvent.change(screen.getByLabelText("Choose a receipt photo"), {
      target: { files: [new File(["stub"], "old.png", { type: "image/png" })] },
    });
    click("Save expense");
    expect(api.create).toHaveBeenCalledTimes(1);
    const path = screen.getByTestId("path").textContent;
    fireEvent(window, new StorageEvent("storage", { key: null, newValue: null }));
    await act(async () => { finish({ ...entry, pet_id: null }); });
    expect(api.attach).not.toHaveBeenCalled();
    expect(screen.getByTestId("path").textContent).toBe(path);
    expect(screen.queryByText("old.png")).toBeNull();
    expect(screen.getByText("Your session changed")).toBeTruthy();
  });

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

  it("uses distinct names in the spending filter and saves the chosen profile ID", async () => {
    const original = api.account.pets;
    const pair = [{ id: 7, name: "Maple", pet_type: "dog" }, { id: 8, name: "Maple", pet_type: "cat" }];
    api.account.pets = pair;
    try {
      const moved = { ...entry, pet_id: 8 };
      api.list.mockResolvedValueOnce(month).mockResolvedValue({ ...month, items: [moved] });
      api.change.mockResolvedValueOnce(moved);
      show();
      fireEvent.click(await screen.findByText("Edit purchase"));
      const filter = screen.getByLabelText("Filter by pet") as HTMLSelectElement;
      const edit = screen.getByLabelText("Pet (optional)") as HTMLSelectElement;
      for (const field of [filter, edit]) {
        expect([...field.options].filter(option => option.text.startsWith("Maple"))
          .map(option => [option.text, option.value])).toEqual([["Maple · Dog", "7"], ["Maple · Cat", "8"]]);
      }
      expect(edit.value).toBe("7");
      change("Pet (optional)", "8");
      click("Save changes");
      await waitFor(() => expect(api.change).toHaveBeenCalledWith(88,
        expect.objectContaining({ pet_id: 8, revision: "r1" })));
      expect(api.create).not.toHaveBeenCalled();
    } finally {
      cleanup();
      api.account.pets = original;
    }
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

  it.each([409, 404, 503])("does not mix an old purchase with a different receipt after HTTP %i", async status => {
    const item = { ...entry, receipt_url: "private" };
    api.list.mockResolvedValueOnce({ ...month, items: [item] })
      .mockResolvedValueOnce({ ...month, items: [{ ...item, revision: "r2", merchant: "Updated purchase" }] });
    api.read.mockRejectedValueOnce(Object.assign(new Error("internal storage path"), { status }));
    show();
    fireEvent.click(await screen.findByText("View receipt"));
    const refresh = await screen.findByRole("button", { name: "Refresh history" });
    expect(api.read).toHaveBeenCalledWith(88, "r1");
    expect(screen.queryByAltText("Original receipt")).toBeNull();
    expect(screen.queryByText(/internal storage path/)).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain(
      status === 503 ? "temporarily unavailable" : "Refresh your history"
    );
    fireEvent.click(refresh);
    await screen.findByText("Updated purchase");
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(api.attach).not.toHaveBeenCalled();
    expect(api.remove).not.toHaveBeenCalled();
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
    expect(api.read).toHaveBeenCalledWith(88, "r2");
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

describe("Removing a household expense", () => {
  const withReceipt = { ...month, items: [{ ...entry, receipt_url: "private" }] };
  const empty = { ...month, items: [], total_amount: "0.00", category_totals: [], total_count: 0 };
  async function review() {
    show();
    fireEvent.click(await screen.findByText("Edit purchase"));
    click("Delete expense");
  }
  it("shows the saved entry, warns about its receipt, and can return to the unsaved draft", async () => {
    api.list.mockResolvedValueOnce(withReceipt);
    show();
    fireEvent.click(await screen.findByText("Edit purchase"));
    change("Amount", "9.00");
    click("Delete expense");
    const panel = screen.getByRole("region", {name:"Delete this expense?"});
    expect(panel).toHaveTextContent("Sample Market");
    expect(panel).toHaveTextContent("2026-12-04");
    expect(panel).toHaveTextContent("$24.40");
    expect(panel).toHaveTextContent(/attached receipt/);
    click("Keep expense");
    expect(screen.getByLabelText("Amount")).toHaveValue(9);
    expect(api.erase).not.toHaveBeenCalled();
    expect(api.remove).not.toHaveBeenCalled();
    expect(api.change).not.toHaveBeenCalled();
  });

  it("removes a single confirmed record once and reloads the complete month", async () => {
    let acknowledge!: (value: {ok:boolean}) => void;
    api.list.mockResolvedValueOnce(withReceipt).mockResolvedValueOnce(empty);
    api.erase.mockReturnValueOnce(new Promise(done => {acknowledge = done;}));
    await review();
    const submit = screen.getByRole("button",{name:"Permanently delete expense"});
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(api.erase).toHaveBeenCalledExactlyOnceWith(88, "r1");
    expect(screen.getByRole("button",{name:"Keep expense"})).toBeDisabled();
    expect(api.list).toHaveBeenCalledTimes(1);
    await act(async()=>{acknowledge({ok:true});});
    expect(await screen.findByText("Expense deleted.")).toHaveFocus();
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(api.list).toHaveBeenLastCalledWith({month:"2026-12"});
    expect(screen.getByTestId("path")).toHaveTextContent("?month=2026-12");
    expect(screen.getByTestId("path")).not.toHaveTextContent("expense=");
    expect(screen.queryByText("Sample Market")).toBeNull();
    expect(screen.queryByText(/24.40/)).toBeNull();
    expect(api.remove).not.toHaveBeenCalled();
    expect(api.change).not.toHaveBeenCalled();
  });

  it.each([
    [409, "This expense changed. Review the latest record before deleting it."],
    [404, "This expense is no longer available."],
    [503, "We couldn’t confirm deletion. Check the refreshed history before trying again."],
  ] as const)("reloads on status %i without replay or exposing internal details", async (status, message) => {
    api.list.mockResolvedValueOnce(month).mockResolvedValueOnce({
      ...month, items: [{ ...entry, revision:"r2", merchant:"Corrected record" }],
    });
    api.erase.mockRejectedValueOnce(Object.assign(new Error("internal file path"), {status}));
    await review();
    expect(screen.queryByText(/attached receipt/)).toBeNull();
    click("Permanently delete expense");
    await screen.findByText(message);
    await screen.findByText("Corrected record");
    expect(screen.queryByText(/internal file path|Expense deleted/)).toBeNull();
    expect(api.erase).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button",{name:"Permanently delete expense"})).toBeNull();
  });

  it("does not repeat a deletion when the subsequent month reload fails", async () => {
    api.list.mockResolvedValueOnce(month).mockRejectedValueOnce(new Error("outage")).mockResolvedValueOnce(empty);
    api.erase.mockResolvedValueOnce({ok:true});
    await review();
    click("Permanently delete expense");
    await screen.findByText(/Couldn’t load the complete month/);
    click("Retry");
    await screen.findAllByText("No spending recorded for this month yet.");
    expect(api.erase).toHaveBeenCalledTimes(1);
    expect(api.list).toHaveBeenCalledTimes(3);
  });

  it("requires a fresh decision when a deletion triggers authentication", async () => {
    api.list.mockResolvedValueOnce(month);
    api.me.mockResolvedValueOnce({data:{id:"home-a"}});
    api.erase.mockRejectedValueOnce({status:401});
    await review();
    click("Permanently delete expense");
    await screen.findByText(/Your sign-in was refreshed. Refresh your history/);
    expect(api.me).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button",{name:"Permanently delete expense"})).toBeNull();
    expect(api.erase).toHaveBeenCalledTimes(1);
  });

  it("does not offer deletion on an unversioned list", async () => {
    api.list.mockResolvedValueOnce({...month, items:[{...entry,revision:undefined}]});
    show();
    fireEvent.click(await screen.findByText("Edit purchase"));
    expect(screen.queryByRole("button",{name:"Delete expense"})).toBeNull();
  });

  it("never sends a queued confirmation when another household signs in", async () => {
    api.list.mockResolvedValueOnce(month);
    let identify!: (value: unknown) => void;
    api.me.mockReturnValueOnce(new Promise(done=>{identify=done;}));
    await review();
    const confirm = screen.getByRole("button",{name:"Permanently delete expense"});
    fireEvent(window, new StorageEvent("storage", {key:STORAGE_KEYS.ACCESS_TOKEN, newValue:"rotated"}));
    fireEvent.click(confirm);
    expect(api.erase).not.toHaveBeenCalled();
    await act(async()=>{identify({data:{id:"home-b"}});});
    expect(screen.queryByText("Sample Market")).toBeNull();
    expect(api.erase).not.toHaveBeenCalled();
  });
});
