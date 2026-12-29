import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PartnerWorkspace from "./PartnerWorkspace";

const session = vi.hoisted(() => ({
  userInfo: { id: "first" } as { id: string } | null,
  isResolvingUserInfo: false,
}));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (select: (state: typeof session) => unknown) => select(session),
}));
vi.mock("@/components/auth/LoginModal", () => ({
  LoginModal: ({ children }: { children: ReactNode }) => children,
}));
const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  offers: vi.fn(),
  balance: vi.fn(),
  records: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  buildImageUrl: (url: string) => url,
  getMyPartnerProfile: mocks.profile,
  getPartnerOffers: mocks.offers,
  getPartnerBoostBalance: mocks.balance,
  getPartnerWorkspace: mocks.records,
}));
vi.mock("@/components/layout/AccountContentContainer", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/common/RewardReviews", () => ({ default: () => null }));
vi.mock("./PartnerReferralProgress", () => ({ default: () => null }));
vi.mock("./PartnerBoostPurchasePanel", () => ({ default: () => null }));
vi.mock("./PartnerCouponCheckout", () => ({ default: () => null }));
vi.mock("./OfferAudienceFields", () => ({ default: () => null }));

const profile = { id: 9, partner_type: "salon", business_name: "Studio" };
const notes = {
  current_medications: {},
  allergies: [],
  conditions: [],
  surgery_history: [],
  care_restrictions: "Owner-approved note",
  medical_visits: [],
};

function page(name = "Maple", shared = true, number = 1) {
  return {
    partner: profile,
    page: number,
    page_size: 25,
    total_reports: 2,
    has_more: number < 2,
    customers: [
      {
        owner_id: 10,
        owner_email: "test@example.invalid",
        owner_name: "Fixture",
        pets: [
          {
            id: name === "Maple" ? 20 : 21,
            name,
            breed: "Fixture breed",
            gender: "Female",
            medical_history: shared ? notes : null,
            visits: [
              {
                id: 50 - number,
                visit_date: "2026-12-0" + (3 - number),
                analysis_status: "succeeded",
                analysis_summary: "Final summary",
                photos: [],
              },
            ],
          },
        ],
      },
    ],
  };
}
function start(query = "") {
  render(
    <MemoryRouter initialEntries={["/partner/workspace" + query]}>
      <PartnerWorkspace />
    </MemoryRouter>
  );
}
const sharedNote = () =>
  screen.queryByRole("region", { name: "Owner-shared care notes" });
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const search = () =>
  screen.getByRole("searchbox", { name: "Search a pet, owner or email" });

beforeEach(() => {
  vi.resetAllMocks();
  session.userInfo = { id: "first" };
  session.isResolvingUserInfo = false;
  mocks.profile.mockResolvedValue(profile);
  mocks.offers.mockResolvedValue({ items: [] });
  mocks.balance.mockResolvedValue({ items: [] });
  mocks.records.mockResolvedValue(page());
});
afterEach(cleanup);

describe("Salon records", () => {
  it("keeps a single section control per destination with its full accessible name", async () => {
    render(<MemoryRouter><PartnerWorkspace /></MemoryRouter>);
    await screen.findByText("Maple");
    const sections = screen.getByRole("navigation", { name: "Partner workspace sections" });
    expect(sections.querySelectorAll("button")).toHaveLength(4);
    const records = screen.getByRole("button", { name: "Grooming records" });
    expect(records.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(records);
    expect(records.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Pets & owners" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("only shows promotion and balance shortcuts for a non-salon partner", async () => {
    mocks.profile.mockResolvedValue({ ...profile, partner_type: "pet_retail" });
    render(<MemoryRouter><PartnerWorkspace /></MemoryRouter>);
    const sections = await screen.findByRole("navigation", { name: "Partner workspace sections" });
    expect(sections.querySelectorAll("button")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Promotions" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Boost Credits" })).toBeTruthy();
    expect(mocks.records).not.toHaveBeenCalled();
  });

  it("does not use a remembered account until login has been verified", async () => {
    session.isResolvingUserInfo = true;
    const workspace = () => <MemoryRouter><PartnerWorkspace /></MemoryRouter>;
    const view = render(workspace());
    expect(screen.getByRole("status")).toHaveTextContent("Checking your sign-in");
    expect(mocks.profile).not.toHaveBeenCalled();
    session.isResolvingUserInfo = false;
    view.rerender(workspace());
    await screen.findByText("Maple");
    expect(mocks.profile).toHaveBeenCalledTimes(1);
  });
  it("defers a linked report until sign-in and unmounts its open photo on sign-out", async () => {
    session.userInfo = null;
    const report = page();
    Object.assign(report.customers[0].pets[0].visits[0], {
      photos: [{ area: "skin", url: "/test/image", description: "Private caption" }],
    });
    mocks.records.mockResolvedValue(report);
    const workspace = () => (
      <MemoryRouter initialEntries={["/partner/workspace?tab=visits&visit_id=49"]}>
        <PartnerWorkspace />
      </MemoryRouter>
    );
    const view = render(workspace());
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(mocks.records).not.toHaveBeenCalled();
    session.userInfo = { id: "first" };
    view.rerender(workspace());
    fireEvent.click(await screen.findByRole("button", { name: "Open Coat and skin photo 1" }));
    expect(mocks.records).toHaveBeenCalledWith("", 1, 25, 49);
    expect(screen.getByRole("dialog")).toHaveTextContent("Private caption");
    session.userInfo = null;
    view.rerender(workspace());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Private caption")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(mocks.profile).toHaveBeenCalledTimes(1);
  });
  it("removes the old record immediately on an account switch and does not read while signed out", async () => {
    const workspace = () => <MemoryRouter><PartnerWorkspace /></MemoryRouter>;
    const view = render(workspace());
    await screen.findByText("Maple");
    expect(sharedNote()).toBeTruthy();
    const next = { ...profile, id: 15, business_name: "Second salon" };
    mocks.profile.mockResolvedValueOnce(next);
    mocks.records.mockResolvedValueOnce({ ...page("Plum", false), partner: next });
    session.userInfo = { id: "second" };
    view.rerender(workspace());
    expect(screen.queryByText("Maple")).toBeNull();
    expect(sharedNote()).toBeNull();
    await screen.findByText("Plum");
    session.userInfo = null;
    view.rerender(workspace());
    expect(screen.queryByText("Plum")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(mocks.profile).toHaveBeenCalledTimes(2);
    expect(mocks.records).toHaveBeenCalledTimes(2);
  });
  it("ignores a delayed profile from the previous account on the same route", async () => {
    let finish!: (value: typeof profile) => void;
    mocks.profile.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const workspace = () => <MemoryRouter><PartnerWorkspace /></MemoryRouter>;
    const view = render(workspace());
    session.userInfo = { id: "second" };
    view.rerender(workspace());
    await act(async () => finish({ ...profile, id: 99, business_name: "Old salon" }));
    expect(screen.queryByText("Old salon")).toBeNull();
    await screen.findByText("Maple");
    expect(mocks.records).toHaveBeenCalledTimes(1);
  });
  it("hides a revoked share on an open pet list without needing a visit or tab switch", async () => {
    vi.useFakeTimers();
    try {
      mocks.records.mockResolvedValueOnce(page()).mockResolvedValueOnce(page("Maple", false));
      await act(async () => start());
      expect(sharedNote()).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(sharedNote()).toBeNull();
      expect(screen.getByText("Maple")).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(mocks.records).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });
  it("hides shared information while rechecking, including on an offline device", async () => {
    vi.useFakeTimers();
    try {
      let fail!: () => void;
      mocks.records.mockResolvedValueOnce(page()).mockReturnValueOnce(new Promise((_,reject) => { fail = () => reject(new Error("offline")); }));
      await act(async () => start());
      expect(sharedNote()).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(sharedNote()).toBeNull();
      await act(async () => fail());
      expect(sharedNote()).toBeNull();
      expect(screen.getByText("Maple")).toBeTruthy();
      expect(screen.getByText(/couldn’t verify sharing/i)).toBeTruthy();
      await act(async () => { fireEvent(window, new Event("online")); });
      expect(sharedNote()).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });
  it("rechecks every loaded page, retains both pets and hides access that has been withdrawn", async () => {
    vi.useFakeTimers();
    try {
      mocks.records.mockResolvedValueOnce(page("Maple", false)).mockResolvedValueOnce(page("Plum", true, 2))
        .mockResolvedValueOnce(page("Maple",false)).mockResolvedValueOnce(page("Plum", false, 2));
      await act(async () => start());
      await act(async () => { press(/Load more records/); });
      expect(sharedNote()).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(sharedNote()).toBeNull();
      expect(screen.getByText("Plum")).toBeTruthy();
      expect(screen.getByText("Maple")).toBeTruthy();
      expect(mocks.records).toHaveBeenCalledTimes(4);
    } finally { vi.useRealTimers(); }
  });
  it("removes the report when access is denied during an AI status update", async () => {
    vi.useFakeTimers();
    try {
      const pending = page();
      pending.customers[0].pets[0].visits[0].analysis_status = "pending";
      mocks.records.mockResolvedValueOnce(pending).mockRejectedValueOnce({status:403});
      await act(async () => start("?tab=visits&visit_id=49"));
      expect(screen.getByText(/Preparing AI summary/)).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
      expect(screen.queryByText(/Preparing AI summary/)).toBeNull();
      expect(screen.getByRole("alert")).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });
  it("keeps a salon photo displayed while the summary finishes and supports enlargement", async () => {
    vi.useFakeTimers();
    try {
      const withImage = (revision: string, status: string) => {
        const data = page();
        Object.assign(data.customers[0].pets[0].visits[0], {
          analysis_status: status,
          photos: [{area:"skin",url:"/api/store-visits/photos/6/content?revision="+revision,description:"Coat brushed"}],
        });
        return data;
      };
      mocks.records.mockResolvedValueOnce(withImage("a","pending")).mockResolvedValueOnce(withImage("b","succeeded"));
      await act(async () => start("?tab=visits&visit_id=49"));
      const before=screen.getByRole("img").getAttribute("src");
      await act(async () => { await vi.advanceTimersByTimeAsync(3500); });
      expect(screen.getByText("Final summary")).toBeTruthy();
      expect(screen.getByRole("img")).toHaveAttribute("src",before);
      press("Open Coat and skin photo 1");
      expect(screen.getByRole("dialog")).toHaveTextContent("Coat brushed");
    } finally { vi.useRealTimers(); }
  });

  it("clears a salon lookup, restores all pets and returns focus without switching tabs", async () => {
    start();
    await screen.findByText("Maple");
    const field = search() as HTMLInputElement;
    mocks.records.mockResolvedValueOnce(page("Plum", false));
    fireEvent.change(field, { target: { value: "Plum" } });
    await screen.findByText("Plum");
    field.focus();
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: "Enter" });
    expect(document.activeElement).not.toBe(field);
    press("Clear search");
    expect(field.value).toBe("");
    expect(document.activeElement).toBe(field);
    await screen.findByText("Maple");
    expect(mocks.records).toHaveBeenLastCalledWith("", 1, 25, undefined);
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
  });

  it("keeps search focused and does not reload offers and credits per keystroke", async () => {
    start();
    await screen.findByText("Maple");
    const field = search();
    field.focus();
    fireEvent.change(field, { target: { value: "P" } });
    expect(document.activeElement).toBe(field);
    mocks.records.mockResolvedValue(page("Plum", false));
    fireEvent.change(field, { target: { value: "Plum" } });
    await screen.findByText("Plum");
    expect(document.activeElement).toBe(field);
    expect(mocks.profile).toHaveBeenCalledTimes(1);
    expect(mocks.offers).not.toHaveBeenCalled();
    expect(mocks.balance).not.toHaveBeenCalled();
    expect(sharedNote()).toBeNull();
  });

  it("uses the latest access status for repeat pets when appending older reports", async () => {
    mocks.records
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page("Maple", false, 2));
    start();
    await screen.findByText("Maple");
    expect(sharedNote()).toBeTruthy();
    press(/Load more records/);
    await screen.findByText("2 grooming records");
    expect(sharedNote()).toBeNull();
    expect(screen.getAllByRole("button", { name: /View 2026/ })).toHaveLength(
      2
    );
  });

  it("discards a late page after a different search has completed", async () => {
    let finish!: (result: ReturnType<typeof page>) => void;
    mocks.records
      .mockResolvedValueOnce(page())
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      )
      .mockResolvedValueOnce(page("Plum", false));
    start();
    await screen.findByText("Maple");
    press(/Load more records/);
    fireEvent.change(search(), { target: { value: "Plum" } });
    await screen.findByText("Plum");
    await act(async () => finish(page("Maple", true, 2)));
    expect(screen.queryByText("Maple")).toBeNull();
    expect(sharedNote()).toBeNull();
    expect(
      screen.getByRole("button", { name: /Load more records/ })
    ).toBeTruthy();
  });

  it("hides stale notes on return, retries a failed refresh without implying an empty customer list", async () => {
    mocks.records
      .mockResolvedValueOnce(page())
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce(page("Maple", false));
    start();
    await screen.findByText("Maple");
    expect(sharedNote()).toBeTruthy();
    fireEvent.focus(window);
    expect(sharedNote()).toBeNull();
    await screen.findByRole("alert");
    expect(screen.queryByText("No grooming customers yet")).toBeNull();
    press("Retry records");
    await screen.findByText("Maple");
    expect(sharedNote()).toBeNull();
  });

  it("reloads when returning to pets and rejects a workspace response from another salon", async () => {
    mocks.records
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page("Maple", false))
      .mockResolvedValueOnce({ ...page(), partner: { ...profile, id: 12 } });
    start();
    await screen.findByText("Maple");
    press("Grooming records");
    await screen.findByText("Final summary");
    press("Pets & owners");
    await screen.findByRole("alert");
    expect(screen.queryByText("Maple")).toBeNull();
    expect(sharedNote()).toBeNull();
  });

  it("checks the actual report before rendering a direct link and keeps unrelated profiles hidden", async () => {
    start("?tab=visits&visit_id=87");
    await screen.findByRole("alert");
    expect(screen.queryByText("Final summary")).toBeNull();
    expect(screen.queryByText(/Maple/)).toBeNull();
  });

  it("keeps the search through a focused visit and separates an empty result from a new salon", async () => {
    mocks.records
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce({
        ...page(),
        customers: [],
        has_more: false,
        total_reports: 0,
      })
      .mockResolvedValueOnce(page("Plum", false))
      .mockResolvedValueOnce({
        ...page("Plum", false),
        has_more: false,
        total_reports: 1,
      })
      .mockResolvedValueOnce(page("Plum", false));
    start();
    await screen.findByText("Maple");
    fireEvent.change(search(), { target: { value: "unknown" } });
    await screen.findByText("No matching pets or owners");
    fireEvent.change(search(), { target: { value: "Plum" } });
    await screen.findByText("Plum");
    press(/View 2026/);
    await screen.findByText("Final summary");
    press("Pets & owners");
    await screen.findByText("Plum");
    expect((search() as HTMLInputElement).value).toEqual("Plum");
    expect(mocks.records).toHaveBeenLastCalledWith("Plum", 1, 25, undefined);
  });

  it("keeps each report once when an overlapping page carries updated owner permission", async () => {
    const overlap = page("Maple", true, 2);
    overlap.customers[0].pets[0].visits.unshift(
      page().customers[0].pets[0].visits[0]
    );
    mocks.records
      .mockResolvedValueOnce(page("Maple", false))
      .mockResolvedValueOnce(overlap);
    start();
    await screen.findByText("Maple");
    expect(sharedNote()).toBeNull();
    press(/Load more records/);
    await screen.findByText("2 grooming records");
    expect(sharedNote()).toBeTruthy();
  });

  it("does not load customer records on the credits tab or for non-salon partners", async () => {
    start("?tab=credits");
    await screen.findByText("Studio");
    expect(mocks.records).not.toHaveBeenCalled();
    cleanup();
    mocks.profile.mockResolvedValueOnce({
      ...profile,
      partner_type: "pet_retail",
    });
    start("?tab=credits");
    await screen.findByText("Studio");
    expect(screen.queryByRole("button", { name: "Pets & owners" })).toBeNull();
    expect(mocks.records).not.toHaveBeenCalled();
  });

  it("opens a saved report even when promotions are temporarily unavailable", async () => {
    mocks.offers.mockRejectedValueOnce(new Error("Unavailable"));
    start("?tab=offers");
    await screen.findByText(/Couldn’t load promotions/);
    press("Pets & owners");
    await screen.findByText("Maple");
    expect(screen.queryByRole("alert")).toBeNull();
    press(/View 2026/);
    await screen.findByText("Final summary");
    expect(mocks.offers).toHaveBeenCalledTimes(1);
    expect(mocks.profile).toHaveBeenCalledTimes(1);
  });

  it("keeps a saved handoff available through an interrupted AI status check and stops once ready", async () => {
    vi.useFakeTimers();
    try {
      const first = page();
      const report = first.customers[0].pets[0].visits[0];
      report.analysis_status = "pending";
      report.analysis_summary = "";
      mocks.records
        .mockResolvedValueOnce(first)
        .mockRejectedValueOnce(new Error("Temporarily unavailable"))
        .mockResolvedValueOnce(page());
      await act(async () => start("?tab=visits&visit_id=49"));
      expect(screen.getByText(/Preparing AI summary/)).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3500);
      });
      expect(screen.getByText(/Preparing AI summary/)).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      expect(screen.getByText("Final summary")).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(12000);
      });
      expect(mocks.records).toHaveBeenCalledTimes(3);
      expect(mocks.records).toHaveBeenLastCalledWith("", 1, 25, 49);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a linked report separate and returns to the full history", async () => {
    const result = page("Plum", false);
    mocks.records.mockResolvedValueOnce({
      ...result,
      has_more: false,
      total_reports: 1,
    });
    start("?tab=visits&visit_id=49");
    await screen.findByText("Final summary");
    expect(mocks.records).toHaveBeenCalledWith("", 1, 25, 49);
    press("All grooming records");
    await screen.findByText(/Maple · 2026/);
    expect(mocks.records).toHaveBeenLastCalledWith("", 1, 25, undefined);
  });
});
