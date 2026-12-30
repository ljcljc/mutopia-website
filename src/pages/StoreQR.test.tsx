import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http";
import { StoreVisitHistorySection } from "@/components/common/StoreVisitHistorySection";
import StoreQR from "./StoreQR";

const mocks = vi.hoisted(() => ({
  user: { id: "owner" } as { id: string } | null, resolving: false, failed: false, breeds: vi.fn(),
  pets: undefined as { id: number; name: string }[] | undefined, fetchPets: vi.fn(), add: vi.fn(), create: vi.fn(), check: vi.fn(),
  reports: vi.fn(), retry: vi.fn(), qr: vi.fn(),
}));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: (select: (state: object) => unknown) =>
  select({ userInfo: mocks.user, isResolvingUserInfo: mocks.resolving }) }));
vi.mock("@/components/account/accountStore", () => ({
  useAccountStore: () => ({
    pets: mocks.pets ?? [{ id: 1, name: "Clover" }, { id: 2, name: "Maple" }],
    fetchPets: mocks.fetchPets, isLoadingPets: false, petsOwnerId: mocks.user?.id, petsLoadFailed: mocks.failed,
  }),
}));
vi.mock("@/components/auth/LoginModal", () => ({
  LoginModal: ({ children }: { children: React.ReactNode }) => <div data-testid="owner-sign-in">{children}</div>,
}));
vi.mock("@/components/common", () => {
  const Button = ({ children, onClick }: React.ComponentProps<"button">) => <button onClick={onClick}>{children}</button>;
  return { OrangeButton: Button, BrownOutlineButton: Button };
});
vi.mock("@/lib/api", () => ({
  createPet: mocks.add, createStoreVisit: mocks.create, getStoreVisit: mocks.check, listMyStoreVisits: mocks.reports,
  retryMyStoreVisitAnalysis: mocks.retry, getPetBreeds: async () => (await mocks.breeds()) ?? [], buildImageUrl: (url: string) => url,
}));
vi.mock("qrcode", () => ({ toDataURL: mocks.qr }));
const draft = {
  id: 44, pet_id: 2, pet_name: "Maple", visit_token: "fixture", status: "draft",
  store_name: "Test Studio", created_at: new Date().toISOString(),
};
const submitted = {
  ...draft, visit_token: undefined, status: "submitted", photos: [],
  handover_note: "Brushed coat", analysis_status: "pending", submitted_at: draft.created_at,
};
const finished = { ...submitted, analysis_status: "succeeded", analysis_summary: "Test summary" };
const failed = { ...submitted, analysis_status: "failed", can_retry_analysis: true };
const history = <StoreVisitHistorySection petId={2} petName="Maple" />;
const url = "/account/reports?pet_id=2#grooming-visit-44";
function open(path = "/grooming/store-qr?pet_id=2") {
  const tree = () => <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/grooming/store-qr" element={<StoreQR />} />
      <Route path="/account/reports" element={history} />
    </Routes>
  </MemoryRouter>;
  const view = render(tree());
  return () => view.rerender(tree());
}
async function issue() {
  mocks.create.mockResolvedValueOnce(draft);
  mocks.qr.mockResolvedValueOnce("data:image/png;base64,AA==");
  const update = open();
  fireEvent.click(screen.getByText("Create Store QR Code"));
  await screen.findByAltText(/QR code for Maple/);
  return update;
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  mocks.user = { id: "owner" };
  mocks.pets = undefined;
  mocks.failed = mocks.resolving = false;
});

describe("Opening the owner handoff", () => {
  it("checks the owner before loading pets or showing a code", async () => {
    mocks.resolving = true;
    const update = open();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(mocks.fetchPets).not.toHaveBeenCalled();
    mocks.resolving = false;
    mocks.user = null;
    update();
    expect(screen.getByTestId("owner-sign-in")).toHaveTextContent("Log In / Sign Up");
    expect(mocks.fetchPets).not.toHaveBeenCalled();
    mocks.user = { id: "owner" };
    update();
    expect(screen.getByRole("combobox")).toHaveValue("2");
  });

  it("offers retry instead of an empty profile when pets could not load", async () => {
    mocks.failed = true;
    mocks.pets = [];
    const update = open();
    expect(screen.queryByText("Create a quick pet profile")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry loading pets" }));
    expect(mocks.fetchPets).toHaveBeenCalledTimes(2);
    mocks.failed = false;
    mocks.pets = [{ id: 2, name: "Maple" }];
    update();
    expect(screen.getByRole("combobox")).toHaveValue("2");
  });

  it("still creates a QR for a saved pet if breed data is not a list", async () => {
    mocks.breeds.mockResolvedValueOnce({ items: [] });
    await issue();
    expect(mocks.create).toHaveBeenCalledWith({ pet_id: 2 });
  });

  it("keeps usable dog breeds when one entry is damaged", async () => {
    mocks.pets = [];
    mocks.breeds.mockResolvedValueOnce([
      null, { pet_type: "dog", breed: "Poodle" }, { pet_type: "cat", breed: "Siamese" },
    ]);
    open("/grooming/store-qr");
    expect(await screen.findByRole("option", { name: "Poodle" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Siamese" })).toBeNull();
  });

  it.each([
    { response: { items: [] } },
    { response: [null] },
    { response: [{ pet_type: "dog", breed: { name: "Poodle" } }] },
    { response: [{ pet_type: "dog", breed: "  " }] },
  ])("keeps the quick profile editable after a malformed breed response ($#)", async ({ response }) => {
    mocks.pets = [];
    mocks.breeds.mockResolvedValueOnce(response).mockResolvedValueOnce([{ pet_type: "dog", breed: "Poodle" }]);
    open("/grooming/store-qr");
    fireEvent.change(screen.getByLabelText(/Pet name/), { target: { value: "Pip" } });
    const retry = await screen.findByRole("button", { name: "Retry breed list" });
    expect(screen.getByRole("button", { name: "Save pet and continue" })).toBeDisabled();
    fireEvent.click(retry);
    expect(await screen.findByRole("option", { name: "Poodle" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Pet name/)).toHaveValue("Pip");
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("keeps typed details when retrying an interrupted breed list", async () => {
    mocks.pets = [];
    mocks.breeds.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([{ pet_type: "dog", breed: "Poodle" }]);
    open("/grooming/store-qr");
    fireEvent.change(screen.getByLabelText(/Pet name/), { target: { value: "Pip" } });
    const retry = await screen.findByRole("button", { name: "Retry breed list" });
    fireEvent.click(retry);
    expect(await screen.findByRole("option", { name: "Poodle" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Pet name/)).toHaveValue("Pip");
    expect(mocks.add).not.toHaveBeenCalled();
  });
});

describe("Quick pet creation during a salon handoff", () => {
  const saved = { id: 77, name: "Pip", pet_type: "other", precise_type: "Rabbit" };
  function fillPet() {
    fireEvent.click(screen.getByText("+ Add a new pet"));
    fireEvent.change(screen.getByLabelText(/Pet name/), { target: { value: "Pip" } });
    fireEvent.change(screen.getByLabelText(/Pet type \*/), { target: { value: "other" } });
    fireEvent.change(screen.getByLabelText(/Pet type details/), { target: { value: "Rabbit" } });
  }
  const save = () => fireEvent.click(screen.getByText("Save pet and continue"));

  it("uses the Vancouver date when UTC has already moved to tomorrow", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T02:00:00Z"));
    open();
    fillPet();
    const birthday = screen.getByLabelText(/Birthday/) as HTMLInputElement;
    expect(birthday.max).toBe("2026-12-29");
    fireEvent.change(birthday, { target: { value: "2026-12-30" } });
    expect(birthday.validity.rangeOverflow).toBe(true);
    save();
    expect(mocks.add).not.toHaveBeenCalled();
    fireEvent.change(birthday, { target: { value: "2026-12-29" } });
    expect(birthday.checkValidity()).toBe(true);
  });

  it("can issue a code for a saved pet even when refreshing My Pets fails", async () => {
    mocks.add.mockResolvedValueOnce(saved);
    open();
    fillPet();
    mocks.fetchPets.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { save(); });
    expect(screen.queryByText("Save pet and continue")).toBeNull();
    expect(screen.getByRole("combobox")).toHaveValue("77");
    mocks.create.mockResolvedValueOnce({ ...draft, pet_id: 77, pet_name: "Pip" });
    mocks.qr.mockResolvedValueOnce("data:image/png;base64,AA==");
    fireEvent.click(screen.getByText("Create Store QR Code"));
    expect(await screen.findByAltText("Store visit QR code for Pip")).toBeVisible();
    expect(mocks.create).toHaveBeenCalledWith({ pet_id: 77 });
    expect(mocks.add).toHaveBeenCalledTimes(1);
  });

  it("keeps a confirmed pet selected until the account list catches up and clears the next form", async () => {
    mocks.add.mockResolvedValueOnce(saved);
    open();
    fillPet();
    await act(async () => { save(); });
    expect(screen.getByRole("combobox")).toHaveValue("77");
    expect(screen.getByText("Create Store QR Code")).toBeVisible();
    fireEvent.click(screen.getByText("+ Add a new pet"));
    expect(screen.getByLabelText(/Pet name/)).toHaveValue("");
    expect(screen.getByLabelText(/Pet type \*/)).toHaveValue("dog");
    expect(screen.queryByDisplayValue("Rabbit")).toBeNull();
  });

  it("lets a first-time owner continue if the list is empty, without retaining a removed pet", async () => {
    mocks.pets = [];
    mocks.add.mockResolvedValueOnce(saved);
    const update = open("/grooming/store-qr");
    fireEvent.change(screen.getByLabelText(/Pet name/), { target: { value: "Pip" } });
    fireEvent.change(screen.getByLabelText(/Pet type \*/), { target: { value: "other" } });
    fireEvent.change(screen.getByLabelText(/Pet type details/), { target: { value: "Rabbit" } });
    await act(async () => { save(); });
    expect(screen.getByRole("combobox")).toHaveValue("77");
    expect(screen.getByText("Create Store QR Code")).toBeVisible();
    fireEvent.click(screen.getByText("Refresh My Pets"));
    expect(mocks.add).toHaveBeenCalledTimes(1);
    mocks.pets = [saved];
    update();
    expect(screen.getAllByRole("option", { name: "Pip" })).toHaveLength(1);
    expect(screen.queryByText("Refresh My Pets")).toBeNull();
    mocks.pets = [];
    update();
    expect(screen.queryByText("Create Store QR Code")).toBeNull();
    expect(screen.queryByText("Pip")).toBeNull();
  });

  it("does not use an incomplete create response to issue a QR", async () => {
    mocks.add.mockResolvedValueOnce({ ...saved, id: 0 });
    open();
    fillPet();
    await act(async () => { save(); });
    expect(screen.getByRole("alert")).toHaveTextContent(/check my pets/i);
    expect(screen.queryByText("Create Store QR Code")).toBeNull();
    fireEvent.click(screen.getByText("Back to details"));
    expect(screen.getByLabelText(/Pet name/)).toHaveValue("Pip");
    expect(mocks.add).toHaveBeenCalledTimes(1);
  });

  it("blocks double submission while saving and ignores a late result after the owner changes", async () => {
    let finish!: (pet: unknown) => void;
    mocks.add.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const update = open();
    fillPet();
    const form = screen.getByText("Save pet and continue").closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Cancel")).toBeDisabled();
    mocks.user = { id: "other" };
    update();
    const calls = mocks.fetchPets.mock.calls.length;
    await act(async () => finish(saved));
    expect(mocks.fetchPets).toHaveBeenCalledTimes(calls);
    expect(screen.queryByText("Pip")).toBeNull();
    expect(screen.getByRole("combobox")).toHaveValue("2");
  });

  it("does not suggest saving again after losing the creation response", async () => {
    mocks.add.mockRejectedValueOnce(new Error("timeout"));
    open();
    fillPet();
    await act(async () => { save(); });
    expect(screen.getByRole("alert")).toHaveTextContent(/check my pets/i);
    expect(screen.queryByText("Save pet and continue")).toBeNull();
    expect(screen.getByRole("link", { name: /check my pets/i })).toHaveAttribute("href", "/account/pets");
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe("Owner handoff", () => {
  it("keeps the current QR and its report check after a replacement fails", async () => {
    await issue();
    mocks.create.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { fireEvent.click(screen.getByText("Create New Code")); });
    expect(screen.getByAltText(/QR code for Maple/)).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn’t confirm a new code/i);
    mocks.check.mockResolvedValueOnce(submitted);
    fireEvent.click(screen.getByText("Check for report"));
    expect((await screen.findByText("View grooming report")).closest("a")).toHaveAttribute("href", url);
    expect(mocks.check).toHaveBeenCalledWith(draft.visit_token, expect.any(AbortSignal));
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it("preserves a finished handoff if the new response is for another pet", async () => {
    await issue();
    mocks.check.mockResolvedValueOnce(submitted);
    fireEvent.click(screen.getByText("Check for report"));
    await screen.findByText("View grooming report");
    mocks.create.mockResolvedValueOnce({ ...draft, pet_id: 1, id: 55 });
    await act(async () => { fireEvent.click(screen.getByText("Create New Code")); });
    expect(screen.getByText("View grooming report").closest("a")).toHaveAttribute("href", url);
    expect(screen.queryByText("Copy Link")).toBeNull();
  });

  it("hides the old QR during replacement and switches to the confirmed new visit", async () => {
    await issue();
    let finish!: (value: unknown) => void;
    mocks.create.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const next = { ...draft, id: 56, visit_token: "second-fixture" };
    mocks.qr.mockResolvedValueOnce("data:image/png;base64,Ag==");
    fireEvent.click(screen.getByText("Create New Code"));
    expect(screen.queryByText("Copy Link")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    await act(async () => finish(next));
    expect(await screen.findByAltText(/QR code for Maple/)).toHaveAttribute("src", "data:image/png;base64,Ag==");
    mocks.check.mockResolvedValueOnce({ ...submitted, id: 56 });
    fireEvent.click(screen.getByText("Check for report"));
    expect((await screen.findByText("View grooming report")).closest("a")?.getAttribute("href")).toContain("#grooming-visit-56");
    expect(mocks.check).toHaveBeenCalledWith(next.visit_token, expect.any(AbortSignal));
  });

  it("ignores a late replacement even after switching away and back to that pet", async () => {
    await issue();
    let finish!: (value: unknown) => void;
    mocks.create.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    fireEvent.click(screen.getByText("Create New Code"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "2" } });
    mocks.qr.mockResolvedValueOnce("data:image/png;base64,Ag==");
    await act(async () => finish({ ...draft, id: 56, visit_token: "late-fixture" }));
    expect(screen.queryByText("Copy Link")).toBeNull();
    expect(screen.getByText("Create Store QR Code")).toBeVisible();
  });

  it("does not restore an expired QR when an offline replacement finally fails", async () => {
    vi.useFakeTimers();
    const created_at = new Date(Date.now() - 86400000 + 1500).toISOString();
    mocks.create.mockResolvedValueOnce({ ...draft, created_at });
    mocks.qr.mockResolvedValueOnce("data:image/png;base64,AA==");
    open();
    await act(async () => { fireEvent.click(screen.getByText("Create Store QR Code")); });
    let fail!: () => void;
    mocks.create.mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error("offline")); }));
    fireEvent.click(screen.getByText("Create New Code"));
    await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
    await act(async () => { fail(); });
    expect(screen.getByText(/no longer active/i)).toBeVisible();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("Copy Link")).toBeNull();
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it("replaces the finished QR with the exact report even while its AI summary is pending", async () => {
    mocks.check.mockResolvedValueOnce(submitted);
    mocks.reports.mockResolvedValueOnce([{ ...finished, id: 40, store_name: "Previous salon" }, submitted]);
    await issue();
    fireEvent.focus(window);
    const link = await screen.findByText("View grooming report");
    expect(link.closest("a")).toHaveAttribute("href", url);
    expect(screen.queryByText("Copy Link")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.click(link);
    expect((await screen.findByText("Brushed coat", { selector: "#grooming-visit-44 p" })).closest("details")).toHaveAttribute("open");
    expect(screen.getByText("Previous salon").closest("details")).not.toHaveAttribute("open");
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });
  it("recovers a missed submission after reconnect without issuing another QR", async () => {
    mocks.check.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(finished);
    await issue();
    fireEvent.click(screen.getByText("Check for report"));
    await screen.findByText(/couldn’t check/i);
    expect(screen.getByText("Copy Link")).toBeInTheDocument();
    fireEvent(window, new Event("online"));
    await screen.findByText("View grooming report");
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });
  it("stops showing invalid codes without discarding access to older reports", async () => {
    mocks.check.mockRejectedValueOnce(new HttpError("Expired", 404, ""));
    await issue();
    fireEvent.focus(window);
    await screen.findByText(/no longer active/i);
    expect(screen.queryByText("Copy Link")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Care History").closest("a")).toHaveAttribute("href", "/account/reports?pet_id=2#grooming-history");
    fireEvent.focus(window);
    expect(mocks.check).toHaveBeenCalledTimes(1);
  });
  it("refuses another pet’s response even if the visit ID matches", async () => {
    mocks.check.mockResolvedValueOnce({ ...finished, pet_id: 1 });
    await issue();
    fireEvent.focus(window);
    await screen.findByText(/no longer active/i);
    expect(screen.queryByText("View grooming report")).toBeNull();
  });
  it("checks while visible, sleeps in the background and cancels an old read on pet change", async () => {
    await issue();
    vi.useFakeTimers();
    let complete!: (value: unknown) => void;
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    mocks.check.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
    fireEvent(document, new Event("visibilitychange"));
    await act(async () => { await vi.advanceTimersByTimeAsync(31000); });
    expect(mocks.check).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    fireEvent.focus(window);
    await act(async () => { await vi.advanceTimersByTimeAsync(31000); });
    expect(mocks.check).toHaveBeenCalledTimes(1);
    const signal = mocks.check.mock.calls[0][1];
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
    expect(signal.aborted).toBe(true);
    await act(async () => { complete(finished); });
    expect(screen.queryByText("View grooming report")).toBeNull();
    expect(screen.getByText("Create Store QR Code")).toBeInTheDocument();
  });
  it("automatically detects submission and stops polling", async () => {
    vi.useFakeTimers();
    mocks.create.mockResolvedValueOnce({ ...draft, created_at: new Date().toISOString() });
    mocks.qr.mockResolvedValue("data:image/png;base64,AA==");
    mocks.check.mockResolvedValueOnce(draft).mockResolvedValueOnce(draft).mockResolvedValueOnce(finished);
    open();
    await act(async () => { fireEvent.click(screen.getByText("Create Store QR Code")); });
    for (let i = 0; i < 5; i++) {
      await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    }
    expect(mocks.check).toHaveBeenCalledTimes(3);
    expect(screen.getByText("View grooming report")).toBeInTheDocument();
  });
  it("limits unattended checks but keeps a manual read after ten minutes", async () => {
    vi.useFakeTimers();
    mocks.create.mockResolvedValueOnce({ ...draft, created_at: new Date().toISOString() });
    mocks.qr.mockResolvedValue("data:image/png;base64,AA==");
    mocks.check.mockResolvedValue(draft);
    open();
    await act(async () => { fireEvent.click(screen.getByText("Create Store QR Code")); });
    await act(async () => { await vi.advanceTimersByTimeAsync(601000); });
    const count = mocks.check.mock.calls.length;
    expect(count).toBeGreaterThan(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(mocks.check).toHaveBeenCalledTimes(count);
    mocks.check.mockResolvedValueOnce(finished);
    await act(async () => { fireEvent.click(screen.getByText("Check for report")); });
    expect(screen.getByText("View grooming report")).toBeInTheDocument();
  });
  it("retires a QR at its original lifetime even when no network response arrives", async () => {
    vi.useFakeTimers();
    const created_at = new Date(Date.now() - 86400000 + 1100).toISOString();
    mocks.create.mockResolvedValueOnce({ ...draft, created_at });
    mocks.qr.mockResolvedValueOnce("data:image/png;base64,AA==");
    open();
    await act(async () => { fireEvent.click(screen.getByText("Create Store QR Code")); });
    expect(screen.getByText("Copy Link")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(screen.queryByText("Copy Link")).toBeNull();
    expect(screen.getByText(/no longer active/i)).toBeInTheDocument();
    expect(mocks.check).not.toHaveBeenCalled();
  });
  it("filters drafts and other pets out of an owner response", async () => {
    mocks.reports.mockResolvedValueOnce([draft, { ...submitted, pet_id: 1 }]);
    open(url);
    await screen.findByText(/couldn’t find this visit/i);
    expect(screen.queryByText("Test Studio")).toBeNull();
  });
  it.each(["pending", "failed", "succeeded"])("shows only saved grooming observations while AI is %s", async (status) => {
    mocks.reports.mockResolvedValueOnce([{
      ...submitted, analysis_status: status, analysis_summary: "Generated separately",
      observations: {
        observation_tags: ["paw_licking", "paw_licking", "coughing", "unknown_tag", null],
        left_ear: "Sensitive to brushing", unused: "Unrelated data",
      },
      overall_professional_impression: "grade_b", overall_note: "Brushed gently",
    }]);
    open(url);
    await screen.findByText("Brushed coat");
    expect(screen.getAllByText("Paw licking")).toHaveLength(1);
    for (const text of ["Coughing", "Grade B · Minor care", "Brushed gently", "Sensitive to brushing"]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    expect(screen.queryByText(/unknown_tag|Unrelated data/)).toBeNull();
    expect(Boolean(screen.queryByText("Generated separately"))).toBe(status === "succeeded");
  });
  it("retains the last report on a brief outage then updates the summary after reconnect", async () => {
    mocks.reports.mockResolvedValueOnce([submitted]).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([finished]);
    open(url);
    fireEvent.click(await screen.findByText("Refresh reports"));
    await screen.findByText("Try again");
    expect(screen.getByText("Brushed coat")).toBeInTheDocument();
    fireEvent(window, new Event("online"));
    await screen.findByText("Test summary");
    expect(screen.queryByText("Try again")).toBeNull();
  });
  it("never keeps a QR when the owner changes", async () => {
    const update = await issue();
    mocks.user = { id: "other" };
    update();
    expect(screen.queryByText("Copy Link")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });
  it("does not open a different report while the requested one is missing", async () => {
    mocks.reports.mockResolvedValueOnce([{ ...finished, id: 43 }]).mockResolvedValueOnce([finished]);
    open(url);
    await screen.findByText(/couldn’t find this visit/i);
    expect(screen.getByText("Test Studio").closest("details")).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("Refresh reports"));
    await screen.findByText("Brushed coat");
    expect(screen.getByText("Test Studio").closest("details")).toHaveAttribute("open");
  });
  it("updates an empty history on focus and respects a closed report on further refreshes", async () => {
    mocks.reports.mockResolvedValueOnce([]).mockResolvedValueOnce([submitted]).mockResolvedValueOnce([finished]);
    open(url);
    await screen.findByText(/couldn’t find this visit/i);
    fireEvent.focus(window);
    const item = (await screen.findByText("Test Studio")).closest("details")!;
    expect(item.open).toBe(true);
    fireEvent.click(item.querySelector("summary")!);
    expect(item.open).toBe(false);
    fireEvent.click(screen.getByText("Refresh reports"));
    await screen.findByText("Test summary");
    expect(item.open).toBe(false);
  });
  it("reconciles a lost retry response by reading the saved job without posting again", async () => {
    mocks.reports.mockResolvedValueOnce([failed]).mockResolvedValueOnce([finished]);
    mocks.retry.mockRejectedValueOnce(new Error("lost"));
    open(url);
    fireEvent.click(await screen.findByText("Retry AI summary"));
    await screen.findByText("Test summary");
    expect(mocks.retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Retry AI summary")).toBeNull();
  });
  it("drops stale owner details when access is refused", async () => {
    mocks.reports.mockResolvedValueOnce([finished]).mockRejectedValueOnce(new HttpError("Forbidden", 403, ""));
    open(url);
    await screen.findByText("Test summary");
    fireEvent.focus(window);
    await screen.findByRole("alert");
    expect(screen.queryByText("Test summary")).toBeNull();
    expect(screen.queryByText("Test Studio")).toBeNull();
  });
});

describe("Owner inspection photos", () => {
  function withPhotos(revision: string, first = 91) {
    return {
      ...finished,
      photos: [first, 92].map((id, i) => ({
        id, area: i === 0 ? "left_ear" : "right_eye",
        description: i === 0 ? "Left ear note" : "Right eye note",
        url: "/api/store-visits/photos/" + id + "/content?revision=" + revision,
      })),
    };
  }
  it("keeps an in-flight photo through a report update but switches when the photo itself changes", async () => {
    mocks.reports.mockResolvedValueOnce([withPhotos("a")])
      .mockResolvedValueOnce([{...withPhotos("b"), analysis_summary: "Updated summary"}])
      .mockResolvedValueOnce([{...withPhotos("c", 93), analysis_summary: "Third summary"}]);
    open(url);
    const before = (await screen.findByAltText("Left ear")).getAttribute("src");
    fireEvent.click(screen.getByText("Refresh reports"));
    await screen.findByText("Updated summary");
    expect(screen.getByAltText("Left ear")).toHaveAttribute("src", before);
    fireEvent.click(screen.getByText("Refresh reports"));
    await screen.findByText("Third summary");
    expect(screen.getByAltText("Left ear").getAttribute("src")).toContain("/photos/93/");
  });
  it("restores a broken thumbnail after refreshing reports without refetching healthy photos", async () => {
    mocks.reports.mockResolvedValueOnce([withPhotos("expired")])
      .mockResolvedValueOnce([{ ...withPhotos("fresh"), analysis_summary: "Fresh links" }])
      .mockResolvedValueOnce([{ ...withPhotos("later"), analysis_summary: "Later links" }]);
    open(url);
    const broken = await screen.findByAltText("Left ear");
    const healthy = screen.getByAltText("Right eye");
    fireEvent.load(healthy);
    fireEvent.error(broken);
    expect(screen.getByRole("button", { name: /Retry Left ear photo/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText("Refresh reports"));
    await screen.findByText("Fresh links");
    const restored = screen.getByAltText("Left ear");
    expect(restored.getAttribute("src")).toContain("revision=fresh");
    expect(screen.getByAltText("Right eye")).toBe(healthy);
    expect(healthy.getAttribute("src")).toContain("revision=expired");
    fireEvent.load(restored);
    fireEvent.click(screen.getByText("Refresh reports"));
    await screen.findByText("Later links");
    expect(screen.getByAltText("Left ear")).toBe(restored);
    expect(screen.getByAltText("Left ear").getAttribute("src")).toContain("revision=fresh");
    expect(mocks.reports).toHaveBeenCalledTimes(3);
    expect(mocks.retry).not.toHaveBeenCalled();
  });
  it("uses a fresh link if an older thumbnail fails, without cycling on another error", async () => {
    mocks.reports.mockResolvedValueOnce([withPhotos("a")])
      .mockResolvedValueOnce([{...withPhotos("b"), analysis_summary:"Updated summary"}])
      .mockResolvedValueOnce([{...withPhotos("c"), analysis_summary:"After retry"}]);
    open(url);
    await screen.findByAltText("Left ear");
    fireEvent.click(screen.getByText("Refresh reports"));
    await screen.findByText("Updated summary");
    fireEvent.error(screen.getByAltText("Left ear"));
    expect(screen.getByAltText("Left ear").getAttribute("src")).toContain("revision=b");
    fireEvent.error(screen.getByAltText("Left ear"));
    expect(mocks.reports).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", {name:/Retry Left ear photo/}));
    await screen.findByText("After retry");
    expect(screen.getByAltText("Left ear").getAttribute("src")).toContain("revision=c");
    expect(mocks.retry).not.toHaveBeenCalled();
  });
  it("shows the caption with a larger image, supports navigation and closes on lost access", async () => {
    mocks.reports.mockResolvedValueOnce([withPhotos("a")]).mockRejectedValueOnce(new HttpError("Forbidden",403,""));
    open(url);
    fireEvent.click(await screen.findByRole("button", {name:"Open Left ear photo 1"}));
    const modal = await screen.findByRole("dialog");
    expect(modal).toHaveTextContent("Left ear note");
    fireEvent.click(screen.getByRole("button", {name:"Next photo"}));
    expect(modal).toHaveTextContent("Right eye note");
    fireEvent.keyDown(modal, {key:"ArrowLeft"});
    expect(modal).toHaveTextContent("Left ear note");
    fireEvent.click(screen.getByRole("button", {name:"Zoom in"}));
    expect(screen.getByRole("button", {name:"Fit photo"})).toBeTruthy();
    fireEvent.focus(window);
    await screen.findByRole("alert");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Left ear note")).toBeNull();
  });
});
