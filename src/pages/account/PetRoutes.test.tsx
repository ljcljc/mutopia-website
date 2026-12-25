import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { MemoryRouter, Routes, Route as Page, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CareReports from "./CareReports";
import Companion from "./Companion";
import LocalOffers from "./LocalOffers";
import StoreQR from "../StoreQR";

const mocks = vi.hoisted(() => ({
  account: {
    pets: [{ id: 1, name: "Mochi", pet_type: "Dog" }, { id: 2, name: "Clover", pet_type: "Cat" }],
    isLoadingPets: false, fetchPets: vi.fn().mockResolvedValue(undefined),
  },
  history: vi.fn().mockResolvedValue({ items: [], summary: { log_count: 0 } }),
  messages: vi.fn().mockResolvedValue({ items: [] }),
  daily: vi.fn().mockResolvedValue(null),
  save: vi.fn().mockImplementation(async (pet_id, data) => ({ pet_id, ...data })),
  summary: vi.fn().mockResolvedValue(null),
  medical: vi.fn().mockResolvedValue({ items: [] }),
  visit: vi.fn(),
  feed: vi.fn().mockResolvedValue({ picks: [], offers: [], listings: [], preferences: { saved_keys: [], hidden_keys: [] } }),
}));
vi.mock("@/components/account/accountStore", () => ({ useAccountStore: () => mocks.account }));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: () => ({ id: "fixture" }) }));
vi.mock("@/components/layout/AccountContentContainer", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/common", () => {
  const Button = ({ children, onClick }: ComponentProps<"button">) => <button onClick={onClick}>{children}</button>;
  return { OrangeButton: Button, BrownOutlineButton: Button };
});
vi.mock("@/components/common/Icon", () => ({ Icon: () => null }));
vi.mock("@/components/common/StoreVisitHistorySection", () => ({ StoreVisitHistorySection: () => null }));
vi.mock("./PetCareSharingSection", () => ({ default: () => null }));
vi.mock("./OfferInterests", () => ({ OfferInterestsPanel: () => null }));
vi.mock("./CareReminders", () => ({
  CareReminders: ({ pet, focus }: { pet: { name: string }; focus: boolean }) =>
    <div>{focus ? "Focus" : "Plan"} for {pet.name}</div>,
  CareReminderLink: () => null,
}));
vi.mock("qrcode", () => ({ toDataURL: async () => "data:image/png;base64,AA==" }));
vi.mock("@/lib/api", () => ({
  getPetDailyHistory: mocks.history, getPetCareSummary: mocks.summary, getMedicalVisits: mocks.medical,
  getDiscoveryFeed: mocks.feed, createStoreVisit: mocks.visit, getPetBreeds: async () => [],
  getCompanionChatCapability: async () => ({ enabled: false }), getPetDailyLog: mocks.daily,
  getMessages: mocks.messages, savePetDailyLog: mocks.save,
  getPetCareGoals: async () => ({ goal_keys: [], notes: "" }), getReminders: async () => undefined,
  getPetSupplyItems: async () => [], getMyOfferClaims: async () => ({ items: [], balance: 0 }),
}));

function Route() {
  const { search, hash } = useLocation();
  return <output data-testid="route">{search}{hash}</output>;
}
function openPage(component: ReactNode, params: string) {
  render(<MemoryRouter initialEntries={["/fixture" + params]}>{component}<Route /></MemoryRouter>);
}

beforeEach(() => { vi.clearAllMocks(); });
afterEach(cleanup);

describe("Pet identity across notifications and handoffs", () => {
  it("loads only the notified pet and preserves the historic period, reminder focus and anchor when switching", async () => {
    openPage(<CareReports />, "?pet_id=2&end_date=2026-12-20&reminders=1#medical-visits");
    expect(screen.getByText("Focus for Clover")).toBeTruthy();
    expect(mocks.summary.mock.calls).toEqual([[2, "2026-12-20"]]);
    expect(mocks.history).toHaveBeenCalledWith(expect.objectContaining({ petId: 2, startDate: "2026-12-07", endDate: "2026-12-20" }));
    expect(screen.getByRole("link", { name: "Open Pet Companion" }).getAttribute("href")).toBe("/account/companion?pet_id=2");
    fireEvent.click(screen.getByRole("button", { name: /Mochi/ }));
    await screen.findByText("Focus for Mochi");
    expect(mocks.summary).toHaveBeenLastCalledWith(1, "2026-12-20");
    expect(screen.getByTestId("route").textContent).toBe("?pet_id=1&end_date=2026-12-20&reminders=1#medical-visits");
  });

  it.each(["?pet_id=99", "?pet_id=1&pet_id=2", "?pet_id=", "?pet_id=1e0"])("does not silently substitute the first pet for %s", async query => {
    openPage(<CareReports />, query);
    expect(screen.getByText("This pet profile is unavailable")).toBeTruthy();
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.history).not.toHaveBeenCalled();
    expect(mocks.medical).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Clover" }));
    await screen.findByText("Plan for Clover");
    expect(screen.getByTestId("route").textContent).toBe("?pet_id=2");
  });

  it("opens the first profile on a fresh visit and ignores a delayed error after switching", async () => {
    let reject!: (error: Error) => void;
    mocks.summary.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    openPage(<CareReports />, "");
    expect(mocks.summary).toHaveBeenCalledWith(1, null);
    fireEvent.click(screen.getByRole("button", { name: /Clover/ }));
    await act(async () => reject(new Error("Mochi-only notice")));
    expect(screen.queryByText("Mochi-only notice")).toBeNull();
    expect(mocks.medical).toHaveBeenLastCalledWith(2);
  });

  it("offers the unread two-week report for the selected pet only and can dismiss it", async () => {
    const end = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const to = (id: number) => `/account/reports?pet_id=${id}&end_date=${end}`;
    mocks.messages.mockResolvedValueOnce({ items: [1, 2].map(id => ({
      channel: "in_app", type: "benefit", is_read: false, sent_at: new Date().toISOString(), link_uri: to(id),
    })) });
    openPage(<Companion />, "?pet_id=2");
    expect((await screen.findByRole("link", { name: "Read summary" })).getAttribute("href")).toBe(to(2));
    fireEvent.click(screen.getByRole("button", { name: "Hide this suggestion for now" }));
    expect(screen.queryByRole("link", { name: "Read summary" })).toBeNull();
  });

  it("asks for details before activity and saves to the date selected after answering", async () => {
    openPage(<Companion />, "?pet_id=2&scenario=daily");
    for (const name of ["Ate less / changed", "Skipped a meal", "Softer / changed", "Harder than usual", "Different today", "More restless"]) {
      fireEvent.click(await screen.findByRole("button", { name }));
    }
    const message = await screen.findByLabelText("Message Pet Companion about Clover");
    fireEvent.change(message, { target: { value: "30 minutes, 2.5 km" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    fireEvent.click(screen.getByRole("button", { name: "Open pet record and history" }));
    const date = await screen.findByLabelText("Date");
    fireEvent.change(date, { target: { value: "2025-11-11" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save to Clover’s record" })[0]);
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(2, expect.objectContaining({
      log_date: "2025-11-11", appetite_details: "Skipped a meal", stool_details: "Harder than usual",
      mood_details: "More restless", activity_minutes: 30, activity_distance_km: 2.5,
    })));
    expect(mocks.daily).toHaveBeenLastCalledWith(2, "2025-11-11");
    expect(screen.queryByText("Logged today ✓")).toBeNull();
  });

  it("resets a Companion draft when the pet changes without dropping the scenario", async () => {
    openPage(<Companion />, "?pet_id=2&scenario=chat");
    const message = await screen.findByLabelText("Message Pet Companion about Clover");
    fireEvent.change(message, { target: { value: "Clover's breakfast" } });
    fireEvent.click(screen.getByRole("button", { name: /^Clover/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Mochi/ }));
    const next = await screen.findByLabelText("Message Pet Companion about Mochi") as HTMLTextAreaElement;
    expect(next.value).toBe("");
    expect(screen.getByTestId("route").textContent).toBe("?pet_id=1&scenario=chat");
    expect(mocks.feed).toHaveBeenLastCalledWith(1);
  });

  it("switches live offers by pet and leaves a household digest unfiltered", async () => {
    openPage(<LocalOffers />, "?pet_id=2");
    await waitFor(() => expect(mocks.feed).toHaveBeenCalledWith(2, undefined));
    fireEvent.change(screen.getByRole("combobox", { name: /Change pet/ }), { target: { value: "1" } });
    await waitFor(() => expect(mocks.feed).toHaveBeenLastCalledWith(1, undefined));
    expect(screen.getByTestId("route").textContent).toBe("?pet_id=1");
    cleanup();
    openPage(<LocalOffers />, "?cycle=2026-12-21&pet_id=2");
    await waitFor(() => expect(mocks.feed).toHaveBeenLastCalledWith(undefined, "2026-12-21"));
  });

  it("carries the grooming reminder's pet all the way from chat to QR creation", async () => {
    const scroll = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = vi.fn();
    try {
      render(<MemoryRouter initialEntries={["/account/companion?scenario=grooming&pet_id=2"]}>
        <Routes>
          <Page path="/account/companion" element={<Companion />} />
          <Page path="/grooming/store-qr" element={<StoreQR />} />
        </Routes>
      </MemoryRouter>);
      expect(await screen.findByText(/Clover’s grooming/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /at a salon now/ }));
      expect((await screen.findByRole("combobox") as HTMLSelectElement).value).toBe("2");
      mocks.visit.mockResolvedValueOnce({ pet_id: 2, pet_name: "Clover", visit_token: "fixture" });
      fireEvent.click(screen.getByText("Create Store QR Code"));
      expect(mocks.visit).toHaveBeenCalledWith({ pet_id: 2 });
      expect(await screen.findByAltText("Store visit QR code for Clover")).toBeTruthy();
    } finally {
      HTMLElement.prototype.scrollTo = scroll;
    }
  });

  it("does not fetch recommendations or chat history for a removed pet", () => {
    openPage(<LocalOffers />, "?pet_id=77");
    expect(screen.getByText("This pet profile is unavailable")).toBeTruthy();
    cleanup();
    openPage(<Companion />, "?scenario=daily&pet_id=77");
    expect(screen.getByText("This pet profile is unavailable")).toBeTruthy();
    expect(mocks.feed).not.toHaveBeenCalled();
    expect(mocks.summary).not.toHaveBeenCalled();
  });

  it("blocks an unavailable QR target until a specific pet is chosen", async () => {
    openPage(<StoreQR />, "?pet_id=42");
    expect(screen.queryByText("Create Store QR Code")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("unavailable");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "2" } });
    mocks.visit.mockResolvedValueOnce({ pet_id: 2, pet_name: "Clover", visit_token: "fixture" });
    fireEvent.click(screen.getByText("Create Store QR Code"));
    expect(mocks.visit).toHaveBeenCalledWith({ pet_id: 2 });
    expect(await screen.findByAltText("Store visit QR code for Clover")).toBeTruthy();
  });

  it("never shows the code of a pet switched away from during QR generation", async () => {
    let complete!: (value: object) => void;
    mocks.visit.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
    openPage(<StoreQR />, "?pet_id=2");
    fireEvent.click(screen.getByText("Create Store QR Code"));
    expect(mocks.visit).toHaveBeenCalledWith({ pet_id: 2 });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
    await act(async () => complete({ pet_id: 2, pet_name: "Clover", visit_token: "fixture" }));
    expect(screen.queryByText(/This code is linked/)).toBeNull();
    expect(screen.getByText("Create Store QR Code")).toBeTruthy();
  });
});
