import { petChoiceLabel } from "./petChoice";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { MemoryRouter, Routes, Route as Page, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubmissionConflict } from "@/lib/ownerSubmission";
import { http, HttpError } from "@/lib/http";
import { setLanguage, uiText } from "@/i18n/language";
import { STORAGE_KEYS } from "@/lib/storageKeys";
import CareReports from "./CareReports";
import { careDateLabel, careToday, shiftDay } from "./carePeriod";
import Companion from "./Companion";
import LocalOffers from "./LocalOffers";
import StoreQR from "../StoreQR";

async function emptyHistory({ petId, startDate, endDate }: { petId: number; startDate: string; endDate: string }) {
  return { pet_id: petId, start_date: startDate, end_date: endDate, items: [], summary: { log_count: 0 } };
}

const mocks = vi.hoisted(() => ({
  account: {
    petsOwnerId: "fixture",
    pets: [{ id: 1, name: "Mochi", pet_type: "Dog" }, { id: 2, name: "Clover", pet_type: "Cat" }],
    isLoadingPets: false, fetchPets: vi.fn().mockResolvedValue(undefined),
  },
  history: vi.fn().mockImplementation(emptyHistory),
  messages: vi.fn().mockResolvedValue({ items: [] }),
  supplies: vi.fn().mockResolvedValue([]),
  focus: vi.fn().mockImplementation(async (pet_id) => ({ pet_id, goal_keys: [], notes: "", updated_at: null })),
  writeFocus: vi.fn(),
  daily: vi.fn().mockResolvedValue(null),
  save: vi.fn().mockImplementation(async (pet_id, data) => ({ pet_id, ...data })),
  summary: vi.fn().mockResolvedValue(null),
  medical: vi.fn().mockResolvedValue({ items: [] }), createVisit:vi.fn(),visitFile:vi.fn(),removeFile:vi.fn(),
  sharing: vi.fn().mockImplementation(async (pet_id) => ({ pet_id, partners: [] })),
  grant: vi.fn(),
  reminders: vi.fn().mockResolvedValue(undefined), saveReminders: vi.fn(),
  deviceRead: vi.fn(), visit: vi.fn(), spend: vi.fn(), extract: vi.fn(), uploadReceipt: vi.fn(),
  capability: vi.fn().mockResolvedValue({ enabled: false }), chat: vi.fn(),
  feedback: vi.fn(), reach: vi.fn(),
  feed: vi.fn().mockResolvedValue({ picks: [], offers: [], listings: [], preferences: { saved_keys: [], hidden_keys: [] } }),
}));
vi.mock("@/lib/readOnDevice", () => ({ readOnDevice: mocks.deviceRead }));
vi.mock("@/components/account/accountStore", () => ({ useAccountStore: () => mocks.account }));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (select: (state: object) => unknown) =>
    select({ userInfo: { id: "fixture" }, isResolvingUserInfo: false }),
}));
vi.mock("@/components/layout/AccountContentContainer", () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/common", () => {
  const Button = ({ children, onClick }: ComponentProps<"button">) => <button onClick={onClick}>{children}</button>;
  return { OrangeButton: Button, BrownOutlineButton: Button };
});
vi.mock("@/components/common/Icon", () => ({ Icon: () => null }));
vi.mock("@/components/common/StoreVisitHistorySection", () => ({ StoreVisitHistorySection: () => null }));
vi.mock("./OfferInterests", () => ({ OfferInterestsPanel: () => null }));
vi.mock("./CareReminders", () => ({
  CareReminders: ({ pet, focus }: { pet: { name: string }; focus: boolean }) =>
    <div>{focus ? "Focus" : "Plan"} for {pet.name}</div>,
  CareReminderLink: () => null,
}));
vi.mock("qrcode", () => ({ toDataURL: async () => "data:image/png;base64,AA==" }));
vi.mock("@/lib/api", () => ({
  extractPetSpendReceipt: mocks.extract, uploadPetSpendReceipt: mocks.uploadReceipt,
  deleteMedicalVisitDocument: mocks.removeFile,
  createMedicalVisit: mocks.createVisit, uploadMedicalVisitDocument:mocks.visitFile, createPetSpend: mocks.spend, getPetDailyHistory: mocks.history, getPetCareSummary: mocks.summary, getMedicalVisits: mocks.medical,
  setOfferFeedback: mocks.feedback, recordLocalOfferReach: mocks.reach,
  getDiscoveryFeed: mocks.feed, createStoreVisit: mocks.visit, getPetBreeds: async () => [],
  getCompanionChatCapability: mocks.capability, sendCompanionChat: mocks.chat, getPetDailyLog: mocks.daily,
  getPetCareSharing: mocks.sharing, updatePetCareSharing: mocks.grant,
  getMessages: mocks.messages, savePetDailyLog: mocks.save,
  getPetCareGoals: mocks.focus, savePetCareGoals: mocks.writeFocus, getReminders: mocks.reminders, saveReminders: mocks.saveReminders,
  getPetSupplyItems: mocks.supplies, getMyOfferClaims: async () => ({ items: [], balance: 0 }),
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

  it("moves through 14-day windows, keeps the selected pet, then returns to the rolling period", async () => {
    openPage(<CareReports />, "?pet_id=2&end_date=2024-03-06");
    fireEvent.click(await screen.findByRole("link", { name: "Previous 14 days" }));
    expect(mocks.history).toHaveBeenLastCalledWith({ petId: 2, startDate: "2024-02-08", endDate: "2024-02-21", pageSize: 30 });
    expect(mocks.summary).toHaveBeenLastCalledWith(2, "2024-02-21");
    fireEvent.click(screen.getByRole("link", { name: "Next 14 days" }));
    expect(mocks.history).toHaveBeenLastCalledWith({ petId: 2, startDate: "2024-02-22", endDate: "2024-03-06", pageSize: 30 });
    fireEvent.click(screen.getByRole("link", { name: "Back to latest summary" }));
    expect(mocks.summary).toHaveBeenLastCalledWith(2, null);
    expect(screen.getByTestId("route").textContent).toBe("?pet_id=2");
    expect((screen.getByRole("button", { name: "Next 14 days" }) as HTMLButtonElement).disabled).toBe(true);
  });

  describe("Care History resume", () => {
    const report = (summary: string, end = "2027-01-03") => ({
      pet_id: 2, start_date: shiftDay(end, -13), end_date: end, summary, source_counts: { daily_check_ins: 1 },
    });
    const period = "?pet_id=2&end_date=2027-01-03";
    const view = async (query: string) => { await act(async () => { openPage(<CareReports />, query); }); };
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2027-01-05T06:59:59.500Z"));
    });
    afterEach(() => {
      cleanup();
      mocks.summary.mockReset().mockResolvedValue(null);
      mocks.history.mockReset().mockImplementation(emptyHistory);
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    it("updates a rolling period at Vancouver midnight while ignoring an older response", async () => {
      let finishOld!: (v: unknown) => void;
      mocks.summary.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
        .mockResolvedValueOnce(report("Current period", "2027-01-05"));
      await view("?pet_id=2");
      expect(mocks.history).toHaveBeenLastCalledWith(expect.objectContaining({endDate: "2027-01-04"}));
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(mocks.summary).toHaveBeenCalledTimes(2);
      expect(mocks.history).toHaveBeenLastCalledWith(expect.objectContaining({endDate: "2027-01-05"}));
      await act(async () => finishOld(report("Previous period", "2027-01-04")));
      expect(screen.getByText("Current period")).toBeTruthy();
      expect(screen.queryByText("Previous period")).toBeNull();
    });

    it("refreshes the same pet's summary and log when returning from another window without hiding the tab", async () => {
      mocks.summary.mockResolvedValueOnce(report("Before salon handoff"))
        .mockResolvedValueOnce(report("After salon handoff"));
      await view(period);
      await act(async () => { window.dispatchEvent(new Event("focus")); });
      expect(mocks.summary).toHaveBeenCalledTimes(1);
      await act(async () => { window.dispatchEvent(new Event("blur")); });
      expect(mocks.history).toHaveBeenCalledTimes(1);
      await act(async () => { window.dispatchEvent(new Event("focus")); });
      expect(mocks.summary).toHaveBeenCalledTimes(2);
      expect(mocks.summary).toHaveBeenLastCalledWith(2, "2027-01-03");
      expect(mocks.history).toHaveBeenLastCalledWith(expect.objectContaining({ endDate: "2027-01-03" }));
      expect(screen.getByText("After salon handoff")).toBeTruthy();
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(mocks.summary).toHaveBeenCalledTimes(2);
      expect(mocks.history).toHaveBeenCalledTimes(2);
    });

    it("keeps a notification date fixed across midnight and refreshes only once on return", async () => {
      mocks.summary.mockResolvedValueOnce(report("Before correction")).mockResolvedValueOnce(report("After correction"));
      await view(period);
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(mocks.summary).toHaveBeenCalledTimes(1);
      const visibility = vi.spyOn(document, "visibilityState", "get");
      visibility.mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange"));
      expect(mocks.summary).toHaveBeenCalledTimes(1);
      visibility.mockReturnValue("visible");
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted: true}));
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(screen.getByText("After correction")).toBeTruthy();
      expect(screen.queryByText("Before correction")).toBeNull();
      expect(mocks.summary.mock.calls).toEqual([[2, "2027-01-03"], [2, "2027-01-03"]]);
      expect(mocks.history).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("route").textContent).toEqual(period);
    });

    it("recovers both records after an offline return without changing the selected pet", async () => {
      mocks.summary.mockRejectedValueOnce(new Error("Offline report")).mockResolvedValueOnce(report("Recovered"));
      mocks.history.mockRejectedValueOnce(new Error("Offline entries"))
        .mockImplementationOnce(emptyHistory);
      await view(period);
      expect(screen.getByText("Offline report")).toBeTruthy();
      await act(async () => { window.dispatchEvent(new Event("online")); });
      expect(mocks.summary).toHaveBeenLastCalledWith(2, "2027-01-03");
      expect(screen.getByText("Recovered")).toBeTruthy();
      expect(screen.queryByText("Offline entries")).toBeNull();
      expect(screen.queryByText("Offline report")).toBeNull();
    });
  });

  describe("Care Summary data and language", () => {
    afterEach(() => {
      mocks.history.mockReset().mockImplementation(emptyHistory);
      mocks.summary.mockReset().mockResolvedValue(null);
    });
    const query = "?pet_id=2&end_date=2024-03-06";
    const range = { pet_id: 2, start_date: "2024-02-22", end_date: "2024-03-06" };
    const facts = {
      ...range, summary: "Clover's correct period",
      source_counts: { daily_check_ins: 2, medical_visits: 1, pet_spending_records: 1, grooming_visits: 0 },
    };
    const record = {
      id: 3, pet_id: 2, log_date: "2024-02-29", notes: "Confirmed note",
      appetite_status: "normal", stool_status: "normal", mood_status: "good",
    };
    const history = { ...range, items: [record], summary: { log_count: 1 } };

    it("does not present a failed history as zero check-ins or create a second record on retry", async () => {
      mocks.summary.mockResolvedValueOnce(facts);
      mocks.history.mockRejectedValueOnce(new Error("Offline entries")).mockResolvedValueOnce(history);
      openPage(<CareReports />, query);
      expect(await screen.findByText("Offline entries")).toBeTruthy();
      expect(screen.queryByText("0 saved days")).toBeNull();
      expect(screen.queryByText("No check-ins saved for these dates.")).toBeNull();
      expect(screen.queryByRole("link", { name: "Record a check-in" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Retry daily records" }));
      expect(await screen.findByText(/Confirmed note/)).toBeTruthy();
      expect(mocks.summary).toHaveBeenCalledTimes(1);
      expect(mocks.history).toHaveBeenCalledTimes(2);
      expect(mocks.history.mock.calls[1]).toEqual(mocks.history.mock.calls[0]);
      expect(mocks.save).not.toHaveBeenCalled();
    });

    it.each([{ pet_id: 1 }, { end_date: "2024-03-07" }, { start_date: "2024-02-21" }])(
      "withholds a summary for another pet or period %j until a scoped retry", async mismatch => {
        mocks.history.mockResolvedValueOnce(history);
        mocks.summary.mockResolvedValueOnce({ ...facts, ...mismatch, summary: "Unrelated report" })
          .mockResolvedValueOnce(facts);
        openPage(<CareReports />, query);
        expect(await screen.findByText(/Confirmed note/)).toBeTruthy();
        expect(screen.queryByText("Unrelated report")).toBeNull();
        expect(screen.queryByText("Care suggestions")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Retry Care Summary" }));
        expect(await screen.findByText(facts.summary)).toBeTruthy();
        expect(mocks.summary.mock.calls).toEqual([[2, "2024-03-06"], [2, "2024-03-06"]]);
        expect(mocks.history).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      { pet_id: 1 }, { end_date: "2024-03-07" }, { items: [{ ...record, pet_id: 1 }] },
      { items: [{ ...record, log_date: "2024-02-21" }] }, { items: [{ ...record, log_date: "2024-02-31" }] },
    ])("keeps mismatched entries off the calendar and out of edit links %j", async mismatch => {
      mocks.history.mockResolvedValueOnce({ ...history, ...mismatch });
      mocks.summary.mockResolvedValueOnce(facts);
      openPage(<CareReports />, query);
      expect(await screen.findByText(facts.summary)).toBeTruthy();
      expect(screen.queryByText(/Confirmed note/)).toBeNull();
      expect(screen.queryByRole("link", { name: "Update check-in" })).toBeNull();
      expect(screen.queryByRole("link", { name: /Read check-in for/ })).toBeNull();
      expect(screen.getByRole("button", { name: "Retry daily records" })).toBeTruthy();
    });

    it("renders the whole title, counts and follow-up in the selected language", async () => {
      mocks.summary.mockResolvedValueOnce(facts);
      mocks.history.mockResolvedValueOnce(history);
      openPage(<CareReports />, query);
      expect(await screen.findByText(facts.summary)).toBeTruthy();
      try {
        for (const [language, heading, count, expense, medical] of [
          ["zh", "Clover 的护理总结", "本期已打卡 2 次", "宠物消费", "下方的 Clover 就诊记录"],
          ["fr", "Bilan de soins de Clover", "2 suivis quotidiens", "Dépenses", "visites de Clover"],
          ["en", "Clover’s Care Summary", "2 daily check-ins", "Pet expenses", "Clover’s medical visit history"],
        ]) {
          act(() => setLanguage(language));
          expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
          expect(screen.getByText(count, { exact: false })).toBeTruthy();
          expect(screen.getByText(expense)).toBeTruthy();
          expect(screen.getByText(medical, { exact: false })).toBeTruthy();
          expect(screen.getByText(/Confirmed note/)).toBeTruthy();
        }
        expect(mocks.summary).toHaveBeenCalledTimes(1);
      } finally { act(() => setLanguage("en")); }
    });
  });

  it("switches the summary, dates and daily labels without reloading or translating pet notes", async () => {
    mocks.summary.mockResolvedValueOnce({
      pet_id: 2, start_date: "2024-02-22", end_date: "2024-03-06", summary: "Original summary", source_counts: { daily_check_ins: 1 },
      summary_translations: { zh: "两周护理总结", fr: "Bilan des deux semaines" },
    });
    mocks.history.mockResolvedValueOnce({ pet_id: 2, start_date: "2024-02-22", end_date: "2024-03-06", items: [{
      id: 4, pet_id: 2, log_date: "2024-02-29", appetite_status: "unrecorded",
      stool_status: "normal", mood_status: "different", notes: "Keep {0} unchanged",
    }], summary: { log_count: 1 } });
    openPage(<CareReports />, "?pet_id=2&end_date=2024-03-06");
    expect(await screen.findByText("Original summary")).toBeTruthy();
    try {
      for (const [language, title, missing, different, locale] of [
        ["zh", "两周护理总结", "未记录", "和平时不同", "zh-CN"],
        ["fr", "Bilan des deux semaines", "Non enregistré", "Différent", "fr-CA"],
        ["en", "Original summary", "Not recorded", "Different", "en-CA"],
      ]) {
        act(() => setLanguage(language));
        expect(screen.getByText(title)).toBeTruthy();
        expect(screen.getByText(missing)).toBeTruthy();
        expect(screen.getByText(different)).toBeTruthy();
        expect(screen.getByText(/Keep \{0\} unchanged/)).toBeTruthy();
        expect(careDateLabel("2024-02-29")).toEqual(new Date("2024-02-29T00:00:00Z").toLocaleDateString(
          locale, { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" },
        ));
        expect(mocks.summary.mock.calls).toEqual([[2, "2024-03-06"]]);
      }
    } finally { act(() => setLanguage("en")); }
  });

  it("falls back to the original summary when only English is available", async () => {
    mocks.summary.mockResolvedValueOnce({ pet_id: 2, start_date: "2024-02-22", end_date: "2024-03-06", summary: "Archived facts", source_counts: {} });
    try {
      setLanguage("fr");
      openPage(<CareReports />, "?pet_id=2&end_date=2024-03-06");
      expect(await screen.findByText("Archived facts")).toBeTruthy();
    } finally { act(() => setLanguage("en")); }
  });

  it("distinguishes an unrecorded question from a normal answer and links each day", async () => {
    mocks.history.mockResolvedValueOnce({ pet_id: 2, start_date: "2024-02-22", end_date: "2024-03-06", items: [{
      id: 4, pet_id: 2, log_date: "2024-02-29", appetite_status: "unrecorded", stool_status: "normal", mood_status: "good",
    }], summary: { log_count: 1 } });
    openPage(<CareReports />, "?pet_id=2&end_date=2024-03-06");
    expect(await screen.findByText("Not recorded")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Add check-in for/ })).toHaveLength(13);
    expect(screen.getByRole("link", { name: /Read check-in for/ }).getAttribute("href")).toBe("#check-in-2024-02-29");
    expect(screen.getByRole("link", { name: "Update check-in" }).getAttribute("href")).toBe("/account/companion?scenario=daily&pet_id=2&log_date=2024-02-29&end_date=2024-03-06");
    fireEvent.click(screen.getByRole("button", { name: /Mochi/ }));
    await waitFor(() => expect(screen.getAllByRole("link", { name: /Add check-in for/ })).toHaveLength(14));
    expect(screen.queryByText("Not recorded")).toBeNull();
    expect(screen.getAllByRole("link", { name: /Add check-in for/ })[0].getAttribute("href")).toContain("pet_id=1&log_date=2024-02-22");
  });

  it("backfills activity without inventing other answers and links to the same period", async () => {
    openPage(<Companion />, "?scenario=daily&pet_id=2&log_date=2024-02-29&end_date=2024-03-06");
    for (const name of ["Skip", "Skip", "Skip", "0 min"]) {
      fireEvent.click(await screen.findByRole("button", { name }));
    }
    fireEvent.click(screen.getAllByRole("button", { name: "Save to Clover’s record" })[0]);
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(2, expect.objectContaining({
      log_date: "2024-02-29", activity_minutes: 0, mood_status: "unrecorded", appetite_status: "unrecorded", stool_status: "unrecorded",
    })));
    const link = await screen.findByRole("link", { name: /View record/ });
    expect(link.getAttribute("href")).toBe("/account/reports?pet_id=2&end_date=2024-03-06#check-in-2024-02-29");
    expect(screen.queryByText("Logged today ✓")).toBeNull();
  });

  it("does not save an all-skipped check-in", async () => {
    openPage(<Companion />, "?scenario=daily&pet_id=2");
    for (let i = 0; i < 4; i++) fireEvent.click(await screen.findByRole("button", { name: "Skip" }));
    expect(await screen.findByText(/Nothing saved yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save to Clover’s record" })).toBeNull();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each(["pet_id=2&log_date=2099-01-01", "pet_id=2&log_date=2025-02-29", "log_date=2024-02-29",
    "pet_id=2&log_date=2024-02-29&log_date=2024-02-28"])("does not switch a bad history link to today: %s", async query => {
    openPage(<Companion />, "?scenario=daily&" + query);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mocks.daily).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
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

  it("saves the corrected CAD amount and household scope, then starts a second distinct purchase",async()=>{
    mocks.spend.mockImplementation(async data=>({...data,id:90}));
    openPage(<Companion/>, "?pet_id=2&scenario=spending");
    const input=await screen.findByLabelText("Message Pet Companion about Clover");
    const send=(value:string)=>{
      fireEvent.change(input,{target:{value}});
      fireEvent.click(screen.getByRole("button",{name:"Send message"}));
    };
    send("Bought 2 bags of treats for $27.60");
    const amount=await screen.findByLabelText("Expense amount in CAD") as HTMLInputElement;
    expect(amount.value).toBe("27.60");
    fireEvent.change(amount,{target:{value:"25.15"}});
    fireEvent.change(screen.getByLabelText("Purchase date"),{target:{value:"2025-11-04"}});
    fireEvent.change(screen.getByLabelText("Purchase for"),{target:{value:""}});
    fireEvent.click(screen.getByRole("button",{name:"Save expense"}));
    expect((await screen.findByText("View purchase →")).getAttribute("href")).toBe("/account/expenses?month=2025-11&expense=90");
    expect(mocks.spend).toHaveBeenCalledWith(expect.objectContaining({
      expected_owner_id: "fixture", amount: 25.15, category: "food", spend_date: "2025-11-04", pet_id: null,
    }));
    send("Paid $16 for a toy");
    fireEvent.click(await screen.findByRole("button",{name:"Save expense"}));
    await waitFor(()=>expect(mocks.spend).toHaveBeenCalledTimes(2));
    expect(mocks.spend.mock.calls[1][0].idempotency_key).not.toBe(mocks.spend.mock.calls[0][0].idempotency_key);
  });

  it("closes the Companion draft when the API detects a different household before a storage event", async () => {
    mocks.spend.mockRejectedValueOnce(new HttpError("Conflict", 409, "Conflict", { code: "spending_account_changed" }));
    openPage(<Companion/>, "?pet_id=2&scenario=spending");
    const input = await screen.findByLabelText("Message Pet Companion about Clover");
    fireEvent.change(input, {target: {value: "Bought food for $27.60"}});
    fireEvent.click(screen.getByRole("button", {name: "Send message"}));
    fireEvent.click(await screen.findByRole("button", {name: "Save expense"}));
    expect(await screen.findByRole("link", {name: "Reopen Pet Companion"})).toBeTruthy();
    expect(screen.queryByLabelText("Expense amount in CAD")).toBeNull();
    expect(mocks.spend).toHaveBeenCalledTimes(1);
    expect(mocks.uploadReceipt).not.toHaveBeenCalled();
  });

  it("asks for a missing price rather than treating the quantity as a charge",async()=>{
    mocks.spend.mockImplementation(async data=>({...data,id:94}));
    openPage(<Companion/>, "?pet_id=2&scenario=spending");
    const input=await screen.findByLabelText("Message Pet Companion about Clover");
    const send=(value:string)=>{
      fireEvent.change(input,{target:{value}});
      fireEvent.click(screen.getByRole("button",{name:"Send message"}));
    };
    send("Bought 5 toys yesterday");
    await screen.findByText(/What did you pay in Canadian dollars/);
    expect((screen.getByLabelText("Expense amount in CAD") as HTMLInputElement).value).toBe("");
    const date=(screen.getByLabelText("Purchase date") as HTMLInputElement).value;
    send("32.50");
    fireEvent.click(await screen.findByRole("button",{name:"Save expense"}));
    await screen.findByText("View purchase →");
    expect(mocks.spend).toHaveBeenCalledWith(expect.objectContaining({amount:32.5,description:"Bought 5 toys yesterday",
        spend_date:date,category:"supplies",pet_id:null}));
  });

  describe("Daily answers in the owner's words", () => {
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const send = (value: string) => {
      fireEvent.change(screen.getByLabelText("Message Pet Companion about Clover"), { target: { value } });
      click("Send message");
    };
    const finish = async () => {
      click("15 min");
      expect(mocks.save).not.toHaveBeenCalled();
      fireEvent.click(screen.getAllByRole("button", {name: "Save to Clover’s record"})[0]);
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    };
    beforeEach(async () => {
      openPage(<Companion />, "?pet_id=2&scenario=daily");
      await screen.findByRole("button", { name: "Eating normally" });
    });

    it("asks for details on spoken changes in all three fields", async () => {
      send("有变化。");
      expect(screen.getByRole("button", {name: "Skipped a meal"})).toBeTruthy();
      send("只吃了一半");
      send("Différent !");
      expect(screen.getByRole("button", {name: "Harder than usual"})).toBeTruthy();
      send("Selles molles après la marche");
      send("Changed.");
      expect(screen.getByRole("button", {name: "Quieter than usual"})).toBeTruthy();
      send("Hid behind the door");
      await finish();
      expect(mocks.save).toHaveBeenCalledWith(2, expect.objectContaining({
        appetite_status: "changed", appetite_details: "只吃了一半",
        stool_status: "changed", stool_details: "Selles molles après la marche",
        mood_status: "different", mood_details: "Hid behind the door",
      }));
    });

    it("does not turn explicit no-change answers into a change", async () => {
      send("没有变化。");
      send("No change.");
      send("Pas de changement.");
      await finish();
      expect(mocks.save).toHaveBeenCalledWith(2, expect.objectContaining({
        appetite_status: "normal", stool_status: "normal", mood_status: "good",
        appetite_details: "", stool_details: "", mood_details: "",
      }));
    });

    it("checks unclear descriptions instead of marking them normal and keeps the confirmed words", async () => {
      send("只舔了两口");
      click("A change");
      send("下雨时会这样");
      click("As usual");
      send("Reste près de la porte");
      send("有变化");
      await finish();
      expect(mocks.save).toHaveBeenCalledWith(2, expect.objectContaining({
        appetite_status: "changed", appetite_details: "只舔了两口",
        stool_status: "normal", stool_details: "下雨时会这样",
        mood_status: "different", mood_details: "Reste près de la porte",
      }));
    });

    it("skips the pending observation and never reuses it for the next question", async () => {
      send("I didn't see breakfast");
      send("跳过。");
      send("有变化");
      click("Softer than usual");
      send("Comme d’habitude.");
      await finish();
      expect(mocks.save).toHaveBeenCalledWith(2, expect.objectContaining({
        appetite_status: "unrecorded", appetite_details: "", stool_status: "changed",
        stool_details: "Softer than usual", mood_status: "good", mood_details: "",
      }));
    });
  });

  describe("Medical conversation input", () => {
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const composer = () => screen.getByLabelText("Message Pet Companion about Clover") as HTMLTextAreaElement;
    const type = (value: string) => fireEvent.change(composer(), { target: { value } });
    const send = (value: string) => { type(value); click("Send message"); };
    const open = async (scenario = "medical") => {
      openPage(<Companion />, "?pet_id=2&scenario=" + scenario);
      await screen.findByLabelText("Message Pet Companion about Clover");
    };
    afterEach(() => { vi.unstubAllGlobals(); });

    it("routes answers to the clinic visit after adding a document during check-in", async () => {
      await open("daily");
      click("Add receipt photo or clinic document");
      const picker = document.querySelector<HTMLInputElement>('input[type="file"][accept*="application/pdf"]')!;
      fireEvent.change(picker, { target: { files: [new File(["fixture"], "note.pdf", { type: "application/pdf" })] } });
      click("Today");
      send("Routine visit");
      click("Review now");
      expect(screen.getByRole("button", {name: "Save visit"})).toBeTruthy();
      expect(mocks.save).not.toHaveBeenCalled();
      expect(mocks.createVisit).not.toHaveBeenCalled();
      expect(mocks.visitFile).not.toHaveBeenCalled();
    });

    it("isolates unfinished text when going back and clears it on a new visit", async () => {
      await open();
      click("Today");
      type("Unsent question");
      click("Back");
      expect(composer().value).toBe("");
      click("Yesterday");
      expect(composer().value).toBe("Unsent question");
      send("Checkup");
      type("Unsent clinic");
      click("Review now");
      expect(composer().value).toBe("");
      expect(composer().disabled).toBe(true);
      expect(screen.queryByText(/Unsent clinic/)).toBeNull();
      click("Edit answers");
      click("Today");
      expect(composer().value).toBe("");
      click("Keep answer");
      expect(composer().value).toBe("Unsent clinic");
      click("Back");
      fireEvent.click(screen.getAllByRole("button", {name: "New chat"})[0]);
      expect(composer().value).toBe("");
      expect(mocks.createVisit).not.toHaveBeenCalled();
    });

    it.each(["date", "clinic"])("keeps an invalid %s in the composer for correction", async field => {
      await open();
      if (field === "clinic") {
        click("Today");
        send("Follow-up");
      }
      const text = field === "date" ? "2025-02-29" : "x".repeat(181);
      send(text);
      expect(composer().value).toBe(text);
      send(field === "date" ? "2024-02-29" : "Fixture clinic");
      expect(composer().value).toBe("");
    });

    it("does not send the candidate while the input method is confirming Chinese text", async () => {
      await open();
      click("Today");
      type("复查");
      for (const state of [{ isComposing: true }, { isComposing: false, keyCode: 229 }, { shiftKey: true }]) {
        fireEvent.keyDown(composer(), { key: "Enter", ...state });
        expect(composer().value).toBe("复查");
      }
      fireEvent.keyDown(composer(), { key: "Enter", keyCode: 13 });
      expect(composer().value).toBe("");
      expect(screen.getByRole("button", { name: "Review now" })).toBeTruthy();
    });

    it.each(["Today", "Back", "Skip", "Review now", "Add clinic documents"])(
      "retires delayed dictation on %s before the next prompt or file picker", async action => {
        const abort = vi.fn();
        const device = { start: vi.fn(), stop: vi.fn(), abort, onresult: null as null | ((event: unknown) => void) };
        vi.stubGlobal("SpeechRecognition", class { constructor() { return device; } });
        await open();
        if (action !== "Today") click("Today");
        if (action !== "Today" && action !== "Back") send("Checkup");
        if (action === "Add clinic documents") for (let i = 0; i < 5; i++) click("Skip");
        click("Voice");
        const delayed = device.onresult!;
        if (action === "Skip") click("Listening…");
        if (action === "Add clinic documents") fireEvent.click(screen.getByLabelText(action));
        else click(action);
        act(() => delayed({ results: [[{ transcript: "wrong question" }]] }));
        expect(composer().value).toBe("");
        expect(abort).toHaveBeenCalledTimes(1);
        expect(mocks.createVisit).not.toHaveBeenCalled();
      },
    );
  });

  describe("Voice dictation", () => {
    type RecognitionResult = {results: {transcript: string}[][]};
    const sessions: Recognition[] = [];
    class Recognition {
      lang = "";
      onresult: ((event: RecognitionResult) => void) | null = null;
      onerror: ((event: {error: string}) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() { sessions.push(this); }
    }
    const speak = (text: string) => ({ results: [[{transcript:text}]] });
    const voice = () => fireEvent.click(screen.getByRole("button", {name:"Voice"}));
    const box = () => screen.getByLabelText("Message Pet Companion about Clover") as HTMLTextAreaElement;
    beforeEach(async () => {
      sessions.length=0;
      vi.stubGlobal("SpeechRecognition", Recognition);
      openPage(<Companion/>, "?pet_id=2&scenario=spending");
      await screen.findByLabelText("Message Pet Companion about Clover");
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it.each(["listening", "waiting for final words"])("keeps the draft on disconnect while %s", state => {
      fireEvent.change(box(), {target: {value: "Food:"}});
      voice();
      const rec = sessions[0], late = rec.onresult!, end = rec.onend!;
      act(() => rec.onresult?.(speak("$17")));
      if (state === "waiting for final words") fireEvent.click(screen.getByRole("button", {name:"Listening…"}));
      fireEvent(window, new Event("offline"));
      act(() => { late(speak("$70")); end(); });
      expect(box().value).toBe("Food: $17");
      expect(rec.abort).toHaveBeenCalledOnce();
      expect(screen.getByText(/lost its connection/i)).toBeTruthy();
      fireEvent(window, new Event("online"));
      expect(sessions).toHaveLength(1);
      expect(mocks.chat).not.toHaveBeenCalled();
      expect(mocks.spend).not.toHaveBeenCalled();
      voice();
      act(() => sessions[1].onresult?.(speak("today")));
      expect(box().value).toBe("Food: $17 today");
    });

    it("ignores a disconnect after recognition has finished", () => {
      voice();
      act(() => { sessions[0].onresult?.(speak("Food $17")); sessions[0].onend?.(); });
      fireEvent(window, new Event("offline"));
      expect(screen.queryByText(/lost its connection/i)).toBeNull();
      expect(box().value).toBe("Food $17");
    });

    it.each([["zh", "zh-CN"], ["fr", "fr-CA"]])("restarts only by request in %s and ignores the previous locale", (language, locale) => {
      voice();
      const rec = sessions[0], late = rec.onresult!;
      act(() => rec.onresult?.(speak("Food $17")));
      try {
        act(() => setLanguage(language));
        act(() => late(speak("Food $70")));
        const composer = screen.getByLabelText(uiText("Message Pet Companion about {0}", "Clover")) as HTMLTextAreaElement;
        expect(composer.value).toBe("Food $17");
        expect(rec.abort).toHaveBeenCalledOnce();
        expect(sessions).toHaveLength(1);
        expect(screen.getByText(uiText("Language changed. Tap Voice to continue in the new language."))).toBeTruthy();
        fireEvent.click(screen.getByRole("button", {name:uiText("Voice")}));
        expect(sessions[1].lang).toBe(locale);
        act(() => sessions[1].onend?.());
        expect(screen.getByText(uiText("I didn’t catch that. Tap Voice to try again or type your message."))).toBeTruthy();
        expect(screen.queryByText(/didn’t catch that/i)).toBeNull();
        expect(mocks.spend).not.toHaveBeenCalled();
      } finally {
        act(() => setLanguage("en"));
      }
    });

    it("translates a visible fallback if the owner changes language", () => {
      vi.stubGlobal("SpeechRecognition", undefined);
      vi.stubGlobal("webkitSpeechRecognition", undefined);
      try {
        act(() => setLanguage("fr"));
        fireEvent.click(screen.getByRole("button", {name:uiText("Voice")}));
        act(() => setLanguage("zh"));
        expect(screen.getByText(uiText("Voice input isn’t supported here. Type your message or use device dictation."))).toBeTruthy();
      } finally {
        act(() => setLanguage("en"));
      }
    });

    it("stops dictation while another tab triggers an account check", async () => {
      const get = vi.spyOn(http, "get").mockRejectedValueOnce(new Error("offline"));
      try {
        voice();
        const rec = sessions[0];
        act(() => rec.onresult?.(speak("Food $17")));
        await act(async () => {
          window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEYS.USER_INFO, newValue: "changed" }));
        });
        expect(screen.getByText(/draft is hidden/i)).toBeTruthy();
        expect(rec.abort).toHaveBeenCalledTimes(1);
        expect(rec.onresult).toBeNull();
        expect(box().value).toBe("Food $17");
      } finally {
        get.mockRestore();
      }
    });

    it("returns keyboard focus to the attachment button without changing the draft", () => {
      const attach = screen.getByRole("button", { name: "Add receipt photo or clinic document" });
      fireEvent.change(box(), { target: { value: "Food $17" } });
      fireEvent.click(attach);
      expect(attach.getAttribute("aria-expanded")).toBe("true");
      const camera = screen.getByRole("button", { name: /Take a receipt photo/ });
      camera.focus();
      fireEvent.keyDown(camera, { key: "Escape" });
      expect(attach.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(attach);
      expect(box().value).toBe("Food $17");
      expect(mocks.spend).not.toHaveBeenCalled();
    });

    it("stops hearing new words before the receipt or clinic picker opens", () => {
      voice();
      const rec = sessions[0], late = rec.onresult!;
      act(() => rec.onresult?.(speak("Food $17")));
      fireEvent.click(screen.getByRole("button", {name: "Add receipt photo or clinic document"}));
      act(() => late(speak("Food $70")));
      expect(box().value).toBe("Food $17");
      expect(rec.abort).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", {name: "Voice"}).getAttribute("aria-pressed")).toBe("false");
      expect(mocks.extract).not.toHaveBeenCalled();
      expect(mocks.spend).not.toHaveBeenCalled();
    });

    it("drops a withdrawn interim amount and keeps the exact original typed text", () => {
      fireEvent.change(box(), {target: {value: "Food:"}});
      voice();
      const rec = sessions[0];
      act(() => rec.onresult?.(speak("$70")));
      act(() => rec.onresult?.({results: []}));
      expect(box().value).toBe("Food:");
      act(() => rec.onresult?.(speak("$17")));
      act(() => rec.onend?.());
      expect(box().value).toBe("Food: $17");
      expect(mocks.spend).not.toHaveBeenCalled();
    });

    it("offers a retry if the browser ends silently without words", () => {
      voice();
      act(() => sessions[0].onend?.());
      expect(screen.getByText(/didn’t catch/i)).toBeTruthy();
      voice();
      act(() => sessions[1].onresult?.(speak("Treats")));
      act(() => sessions[1].onend?.());
      expect(box().value).toBe("Treats");
      expect(screen.queryByText(/didn’t catch/i)).toBeNull();
    });

    it("keeps typed words, replaces partial speech and waits for Send", () => {
      fireEvent.change(box(), {target:{value:"Food:"}});
      voice();
      const rec=sessions[0];
      act(()=>rec.onresult?.(speak("two")));
      act(()=>rec.onresult?.(speak("two bags")));
      expect(box().value).toBe("Food: two bags");
      fireEvent.click(screen.getByRole("button",{name:"Listening…"}));
      act(()=>rec.onresult?.(speak("two bags of treats")));
      act(()=>rec.onend?.());
      expect(box().value).toBe("Food: two bags of treats");
      expect(mocks.spend).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
    });

    it.each(["typed edit","new chat","send","page hidden"])("drops delayed speech after %s",action=>{
      voice();
      const rec=sessions[0], late=rec.onresult!;
      act(()=>rec.onresult?.(speak("Toy $12")));
      if(action==="typed edit")fireEvent.change(box(),{target:{value:"My correction"}});
      if(action==="new chat")fireEvent.click(screen.getAllByRole("button",{name:"New chat"})[0]);
      if(action==="send")fireEvent.click(screen.getByRole("button",{name:"Send message"}));
      if(action==="page hidden")act(()=>{window.dispatchEvent(new Event("pagehide"));});
      const expected=box().value;
      act(()=>late(speak("delayed words")));
      expect(box().value).toBe(expected);
      expect(rec.abort).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button",{name:"Voice"}).getAttribute("aria-pressed")).toBe("false");
    });

    it.each([["no-speech",/didn’t catch/i],["not-allowed",/microphone access/i],["network",/connection/i],["audio-capture",/microphone is unavailable/i]])(
      "keeps the correct %s message after the browser ends a session", (error,expected) => {
        voice();
        const rec=sessions[0], end=rec.onend!;
        act(()=>{rec.onerror?.({error:String(error)}); end();});
        expect(screen.getByText(expected as RegExp)).toBeTruthy();
        voice();
        act(()=>end());
        expect(screen.getByRole("button",{name:"Listening…"})).toBeTruthy();
      }
    );

    it("blocks a previous recording when the owner starts another one",()=>{
      voice();
      const rec=sessions[0], late=rec.onresult!, end=rec.onend!;
      fireEvent.click(screen.getByRole("button",{name:"Listening…"}));
      voice();
      act(()=>{sessions[1].onresult?.(speak("Current"));late(speak("Older"));end();});
      expect(box().value).toBe("Current");
      expect(screen.getByRole("button",{name:"Listening…"})).toBeTruthy();
    });

    it("aborts recognition when switching pets and leaves the new composer empty",async()=>{
      voice();
      const previous=sessions[0], late=previous.onresult!;
      fireEvent.click(screen.getByRole("button",{name:/^Clover/}));
      fireEvent.click(screen.getByRole("button",{name:/^Mochi/}));
      const next=await screen.findByLabelText("Message Pet Companion about Mochi") as HTMLTextAreaElement;
      act(()=>late(speak("Clover’s notes")));
      expect(previous.abort).toHaveBeenCalledTimes(1);
      expect(next.value).toBe("");
    });

    it("supports the prefixed recognizer and leaves a fallback on unsupported browsers",()=>{
      vi.stubGlobal("SpeechRecognition",undefined);
      vi.stubGlobal("webkitSpeechRecognition",undefined);
      voice();
      expect(screen.getByText(/device dictation/)).toBeTruthy();
      vi.stubGlobal("webkitSpeechRecognition",Recognition);
      voice();
      expect(sessions[0].start).toHaveBeenCalledTimes(1);
    });

    it("offers typed input when speech cannot start and does not discard text",()=>{
      vi.stubGlobal("SpeechRecognition",class extends Recognition {
        start=vi.fn(()=>{throw new Error("offline");});
      });
      fireEvent.change(box(),{target:{value:"My notes"}});
      voice();
      expect(screen.getByText(/couldn’t start voice input/i)).toBeTruthy();
      expect(box().value).toBe("My notes");
    });
  });

  describe("Receipt review", () => {
    const sample = {
      merchant: "Test Pets", description: "Dry food", amount: "23.45",
      currency: "CAD", category: "food", spend_date: "2025-12-10",
    };
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const scan = "Send photo for AI reading";
    function selectReceipt(name: string) {
      click("Add receipt photo or clinic document");
      const file = new File(["fixture"], name, { type: "image/png" });
      const input = screen.getByLabelText("Choose a receipt photo or screenshot");
      expect(input.hasAttribute("capture")).toBe(false);
      fireEvent.change(input, { target: { files: [file] } });
      return file;
    }
    beforeEach(async () => {
      mocks.spend.mockImplementation(async data => ({ ...data, id: 66, revision: "r1" }));
      openPage(<Companion />, "?pet_id=2&scenario=spending");
      await screen.findByLabelText("Purchase date");
    });

    it("keeps the receipt through a conflict and requires a separate decision before another save", async()=>{
      const file=selectReceipt("pending.png");
      mocks.extract.mockResolvedValueOnce(sample);
      click(scan);
      await screen.findByLabelText("Receipt merchant");
      mocks.spend.mockRejectedValueOnce(new Error("Offline")).mockRejectedValueOnce(new SubmissionConflict("expense"));
      click("Save expense");
      await screen.findByText("Offline");
      click("Save expense");
      const separate=await screen.findByText("Keep draft as a separate expense");
      expect(mocks.spend.mock.calls[1][0].idempotency_key).toBe(mocks.spend.mock.calls[0][0].idempotency_key);
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
      fireEvent.click(separate);
      expect(mocks.spend).toHaveBeenCalledTimes(2);
      click("Save expense");
      await screen.findByText("View purchase →");
      expect(mocks.spend.mock.calls[2][0].idempotency_key).not.toBe(mocks.spend.mock.calls[0][0].idempotency_key);
      expect(mocks.uploadReceipt.mock.calls).toEqual([[66,file,"r1"]]);
    });

    it("does not replace a receipt returned by an earlier save",async()=>{
      selectReceipt("pending.png");
      mocks.extract.mockResolvedValueOnce(sample);
      click(scan);
      await screen.findByLabelText("Receipt merchant");
      mocks.spend.mockResolvedValueOnce({id:66,receipt_url:"existing",spend_date:sample.spend_date});
      click("Save expense");
      await screen.findByText(/already has a receipt/);
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
    });

    it("ignores an earlier scan when a different image needs its own consent", async () => {
      let finish!: (result: typeof sample) => void;
      mocks.extract.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const first = selectReceipt("old.png");
      expect(mocks.extract).not.toHaveBeenCalled();
      click(scan);
      expect(mocks.extract).toHaveBeenCalledWith(first, true, expect.any(AbortSignal));
      const firstSignal = mocks.extract.mock.calls[0][2] as AbortSignal;
      const second = selectReceipt("new.png");
      expect(firstSignal.aborted).toBe(true);
      await act(async () => finish(sample));
      expect(screen.queryByText(/I’ve read the receipt/)).toBeNull();
      expect(mocks.extract).toHaveBeenCalledTimes(1);
      mocks.extract.mockResolvedValueOnce({ ...sample, merchant: "New Shop" });
      click(scan);
      const merchant = await screen.findByLabelText("Receipt merchant");
      expect((merchant as HTMLInputElement).value).toBe("New Shop");
      expect(mocks.extract).toHaveBeenLastCalledWith(second, true, expect.any(AbortSignal));
      expect(mocks.spend).not.toHaveBeenCalled();
      fireEvent.change(merchant, { target: { value: "Corrected shop" } });
      fireEvent.change(screen.getByLabelText("Receipt items"), { target: { value: "Cat food" } });
      fireEvent.change(screen.getByLabelText("Purchase for"), { target: { value: "2" } });
      click("Save expense");
      await screen.findByText("View purchase →");
      expect(mocks.spend).toHaveBeenCalledWith(expect.objectContaining({
        merchant: "Corrected shop", description: "Cat food", amount: 23.45,
        pet_id: 2, spend_date: "2025-12-10", category: "food",
      }));
      expect(mocks.uploadReceipt).toHaveBeenCalledWith(66, second, "r1");
    });

    it("asks again before sending the same photo after a session change", async () => {
      mocks.extract.mockRejectedValueOnce(new HttpError("Session changed", 401, "Unauthorized"))
        .mockResolvedValueOnce(sample);
      const file = selectReceipt("renew.png");
      click(scan);
      await screen.findByText(/Your session changed/i);
      expect(mocks.deviceRead).not.toHaveBeenCalled();
      expect(mocks.extract).toHaveBeenCalledTimes(1);
      expect(mocks.spend).not.toHaveBeenCalled();
      click(scan);
      await screen.findByLabelText("Receipt merchant");
      expect(mocks.extract).toHaveBeenCalledTimes(2);
      expect(mocks.extract.mock.calls[1][0]).toBe(file);
      expect(mocks.spend).not.toHaveBeenCalled();
    });

    it("stops waiting on disconnect and never sends the selected image on reconnect", async () => {
      let finish!: (result: typeof sample) => void;
      mocks.extract.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const original = selectReceipt("travel.png");
      click(scan);
      fireEvent(window, new Event("offline"));
      expect(await screen.findByText(/You're offline/i)).toBeTruthy();
      expect(mocks.extract.mock.calls[0][2].aborted).toBe(true);
      expect((screen.getByRole("button", { name: scan }) as HTMLButtonElement).disabled).toBe(true);
      await act(async () => finish(sample));
      fireEvent(window, new Event("online"));
      expect(screen.queryByText(/You're offline/i)).toBeNull();
      expect(screen.queryByText(/I’ve read the receipt/)).toBeNull();
      expect(mocks.extract).toHaveBeenCalledTimes(1);
      expect(mocks.spend).not.toHaveBeenCalled();
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
      mocks.extract.mockResolvedValueOnce(sample);
      click(scan);
      await screen.findByText(/I’ve read the receipt/);
      expect(mocks.extract).toHaveBeenLastCalledWith(original, true, expect.any(AbortSignal));
      expect(mocks.extract).toHaveBeenCalledTimes(2);
    });

    it("lets the owner keep the receipt for manual review without a connection", async () => {
      fireEvent(window, new Event("offline"));
      selectReceipt("offline.png");
      click(scan);
      expect(mocks.extract).not.toHaveBeenCalled();
      click("Continue manually");
      expect(screen.getByLabelText("Expense amount in CAD")).toBeTruthy();
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
      expect(mocks.spend).not.toHaveBeenCalled();
    });

    it("uses the same photo locally on a cloud outage and only saves after owner review", async () => {
      const file = selectReceipt("receipt.png");
      mocks.extract.mockRejectedValueOnce(new HttpError("Unavailable", 503, "Service unavailable"));
      mocks.deviceRead.mockResolvedValueOnce({ ...sample, merchant: "", description: "", category: "other" });
      click(scan);
      await screen.findByText(/AI was unavailable.*I found the date and CAD total/);
      fireEvent.change(screen.getByLabelText("Receipt items"), { target: { value: "Dry food" } });
      expect(mocks.deviceRead).toHaveBeenCalledWith(file, expect.any(AbortSignal));
      expect(mocks.extract).toHaveBeenCalledTimes(1);
      expect(mocks.spend).not.toHaveBeenCalled();
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
      expect((screen.getByLabelText("Purchase date") as HTMLInputElement).value).toBe(sample.spend_date);
      expect((screen.getByLabelText("Expense amount in CAD") as HTMLInputElement).value).toBe(sample.amount);
      click("Save expense");
      await screen.findByText("View purchase →");
      expect(mocks.spend).toHaveBeenCalledTimes(1);
      expect(mocks.uploadReceipt).toHaveBeenCalledWith(66, file, "r1");
    });

    it.each([408, 429, 502, 504])("uses one local attempt on %s without making another cloud request", async status => {
      mocks.extract.mockRejectedValueOnce(new HttpError("Unavailable", status, "Unavailable"));
      mocks.deviceRead.mockResolvedValueOnce({ ...sample, amount: null });
      const file = selectReceipt("partial.png");
      click(scan);
      await screen.findByText(/AI was unavailable.*total paid in CAD/);
      expect(mocks.extract).toHaveBeenCalledTimes(1);
      expect(mocks.deviceRead).toHaveBeenCalledWith(file, expect.any(AbortSignal));
      expect(mocks.deviceRead).toHaveBeenCalledTimes(1);
      expect((screen.getByLabelText("Expense amount in CAD") as HTMLInputElement).value).toBe("");
      expect(mocks.spend).not.toHaveBeenCalled();
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
    });

    it("never reads a discarded receipt locally if the cloud failure arrives late", async () => {
      let fail!: (error: Error) => void;
      mocks.extract.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
      selectReceipt("discard.png");
      click(scan);
      click("Discard result");
      await act(async () => fail(new HttpError("Gone", 503, "Unavailable")));
      expect(mocks.deviceRead).not.toHaveBeenCalled();
      expect(mocks.spend).not.toHaveBeenCalled();
      expect(screen.queryByText(/discard.png/)).toBeNull();
    });

    it("lets the owner stop a fallback and edit manually without a late overwrite", async () => {
      let finish!: (sampleValue: typeof sample) => void;
      mocks.extract.mockRejectedValueOnce(new HttpError("Unavailable", 502, "Bad Gateway"));
      mocks.deviceRead.mockImplementationOnce(() => new Promise(done => { finish = done; }));
      selectReceipt("receipt.png");
      click(scan);
      await screen.findByText(/AI is unavailable.*Reading on this device/);
      await waitFor(() => expect(mocks.deviceRead).toHaveBeenCalledTimes(1));
      click("Continue manually");
      expect(mocks.deviceRead.mock.calls[0][1].aborted).toBe(true);
      const amount = screen.getByLabelText("Expense amount in CAD") as HTMLInputElement;
      fireEvent.change(amount, { target: { value: "9.58" } });
      await act(async () => finish(sample));
      expect(amount.value).toBe("9.58");
      expect(mocks.extract).toHaveBeenCalledTimes(1);
      expect(mocks.spend).not.toHaveBeenCalled();
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
    });

    it("keeps the original photo if neither reader can confirm a date or total", async () => {
      mocks.extract.mockRejectedValueOnce(new HttpError("Unavailable", 503, "Down"));
      mocks.deviceRead.mockResolvedValueOnce({ ...sample, amount: null, spend_date: null });
      selectReceipt("blurred.png");
      click(scan);
      await screen.findByText(/Neither reader/);
      expect(screen.getByText(/Selected receipt: blurred.png/)).toBeTruthy();
      expect(mocks.spend).not.toHaveBeenCalled();
      expect(mocks.uploadReceipt).not.toHaveBeenCalled();
    });

    it("drops a late reading when cancelled and never automatically uploads a photo", async () => {
      let resolve!: (value: typeof sample) => void;
      mocks.deviceRead.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
      selectReceipt("old.png");
      click("Read on this device");
      await waitFor(() => expect(mocks.deviceRead).toHaveBeenCalled());
      click("Discard result");
      expect(mocks.deviceRead.mock.calls[0][1].aborted).toBe(true);
      await act(async () => resolve(sample));
      expect(screen.queryByText(/I found the date and CAD total/)).toBeNull();
      expect(mocks.extract).not.toHaveBeenCalled();
      expect(mocks.spend).not.toHaveBeenCalled();
    });

    it("leaves the photo attached for manual review after an unreadable local result", async () => {
      mocks.deviceRead.mockResolvedValueOnce({...sample, amount: null, spend_date: null});
      selectReceipt("blur.png");
      click("Read on this device");
      await screen.findByText(/couldn’t find a clear CAD total/);
      expect(screen.getByText(/Selected receipt: blur.png/)).toBeTruthy();
      click("Continue manually");
      expect(mocks.extract).not.toHaveBeenCalled();
      expect(mocks.spend).not.toHaveBeenCalled();
    });

    it("keeps the same receipt after an upstream failure and prompts only for missing fields", async () => {
      mocks.extract.mockRejectedValueOnce(new HttpError("Unavailable", 502, "Bad Gateway"))
        .mockResolvedValueOnce({ ...sample, amount: null, currency: null });
      mocks.deviceRead.mockRejectedValueOnce(new Error("Device OCR unavailable"));
      const original = selectReceipt("order.png");
      click(scan);
      await screen.findByText(/Neither reader/);
      expect(mocks.spend).not.toHaveBeenCalled();
      click(scan);
      expect(mocks.extract).toHaveBeenLastCalledWith(original, true, expect.any(AbortSignal));
      await screen.findByText(/I need your help with the total paid in CAD\./);
      expect((screen.getByLabelText("Receipt merchant") as HTMLInputElement).value).toBe(sample.merchant);
      expect((screen.getByLabelText("Purchase date") as HTMLInputElement).value).toBe(sample.spend_date);
      expect((screen.getByLabelText("Expense amount in CAD") as HTMLInputElement).value).toBe("");
      click("Save expense");
      expect(mocks.spend).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText("Expense amount in CAD"), { target: { value: "29.12" } });
      click("Save expense");
      await screen.findByText("View purchase →");
      expect(mocks.spend).toHaveBeenCalledTimes(1);
      expect(mocks.uploadReceipt).toHaveBeenCalledWith(66, original, "r1");
    });

    it("can finish manually while AI is slow without a late reply overwriting the purchase", async () => {
      let finish!: (result: typeof sample) => void;
      mocks.extract.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      const original = selectReceipt("bowl.png");
      click(scan);
      click("Ignore AI result and continue manually");
      expect(mocks.extract.mock.calls[0][2].aborted).toBe(true);
      const amount = screen.getByLabelText("Expense amount in CAD") as HTMLInputElement;
      fireEvent.change(amount, { target: { value: "15.10" } });
      await act(async () => finish(sample));
      expect(amount.value).toBe("15.10");
      expect(screen.queryByText(/I’ve read the receipt/)).toBeNull();
      click("Save expense");
      await screen.findByText("View purchase →");
      expect(mocks.spend).toHaveBeenCalledWith(expect.objectContaining({ amount: 15.1 }));
      expect(mocks.uploadReceipt).toHaveBeenCalledWith(66, original, "r1");
    });

    it("does not assume today or a CAD total when the receipt is incomplete", async () => {
      mocks.extract.mockResolvedValueOnce({ ...sample, spend_date: null, currency: "USD" });
      selectReceipt("undated.png");
      click(scan);
      const date = await screen.findByLabelText("Purchase date") as HTMLInputElement;
      const amount = screen.getByLabelText("Expense amount in CAD") as HTMLInputElement;
      expect(date.value).toBe("");
      expect(amount.value).toBe("");
      click("Save expense");
      expect(mocks.spend).not.toHaveBeenCalled();
      fireEvent.change(date, { target: { value: "2025-11-05" } });
      click("Save expense");
      expect(mocks.spend).not.toHaveBeenCalled();
      fireEvent.change(amount, { target: { value: "30.25" } });
      click("Save expense");
      await screen.findByText("View purchase →");
      expect(mocks.spend).toHaveBeenCalledWith(expect.objectContaining({
        amount: 30.25, spend_date: "2025-11-05", pet_id: null,
      }));
    });

    it("keeps manual purchase details and the original photo when a replacement is dismissed", async () => {
      fireEvent.change(screen.getByLabelText("Expense amount in CAD"), { target: { value: "15.70" } });
      fireEvent.change(screen.getByLabelText("Purchase date"), { target: { value: "2025-10-05" } });
      const first = selectReceipt("first.png");
      click("Continue manually");
      selectReceipt("replacement.png");
      click("Cancel attachment");
      click("Save expense");
      await screen.findByText("View purchase →");
      expect(mocks.spend).toHaveBeenCalledWith(expect.objectContaining({ amount: 15.7, spend_date: "2025-10-05" }));
      expect(mocks.uploadReceipt).toHaveBeenCalledWith(66, first, "r1");
      expect(mocks.extract).not.toHaveBeenCalled();
    });

    it("does not revive an expense or an error after New chat", async () => {
      let fail!: (error: Error) => void;
      mocks.extract.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
      selectReceipt("discard.png");
      click(scan);
      fireEvent.click(screen.getAllByRole("button", { name: "New chat" })[0]);
      expect(mocks.extract.mock.calls[0][2].aborted).toBe(true);
      await act(async () => fail(new Error("Old scan failed")));
      expect(screen.queryByText("Old scan failed")).toBeNull();
      expect(screen.queryByLabelText("Purchase date")).toBeNull();
      expect(mocks.spend).not.toHaveBeenCalled();
    });
  });

  describe("Daily check-in across Vancouver midnight", () => {
    const before = new Date("2027-01-04T06:59:59Z");
    const after = new Date("2027-01-04T07:00:01Z");
    const oldDay = "2027-01-03";
    const nextDay = "2027-01-04";
    const open = async (params = "?pet_id=2") => {
      await act(async () => openPage(<Companion />, params));
    };
    const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole("button", { name })[0]);
    const finish = async () => {
      for (const answer of ["Skip", "Skip", "Skip", "15 min"]) click(answer);
      await act(async () => { click("Save to Clover’s record"); });
    };

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(before);
    });
    afterEach(() => { cleanup(); vi.useRealTimers(); });

    it("refreshes the welcome screen at midnight and ignores yesterday’s late response", async () => {
      let resolve!: (log: unknown) => void;
      mocks.daily.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
      await open();
      expect(mocks.daily).toHaveBeenCalledWith(2, oldDay);
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(mocks.daily).toHaveBeenLastCalledWith(2, nextDay);
      await act(async () => resolve({ pet_id: 2, log_date: oldDay, mood_status: "different" }));
      expect(screen.queryByText(/logged for today/)).toBeNull();
      click("Start today’s check-in");
      await finish();
      expect(mocks.save).toHaveBeenCalledExactlyOnceWith(2, expect.objectContaining({ log_date: nextDay }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("checks the day on click even before a suspended timer resumes", async () => {
      await open();
      vi.setSystemTime(after);
      click("Start today’s check-in");
      await finish();
      expect(mocks.save).toHaveBeenCalledExactlyOnceWith(2, expect.objectContaining({ log_date: nextDay }));
    });

    it.each([oldDay, nextDay])("preserves a draft and waits for confirmation before saving on %s", async day => {
      await open("?scenario=daily&pet_id=2");
      click("Eating normally");
      vi.setSystemTime(after);
      await act(async () => { window.dispatchEvent(new Event("pageshow")); });
      for (const answer of ["Skip", "Skip", "30 min"]) click(answer);
      click("Save to Clover’s record");
      expect(mocks.save).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog").textContent).toContain("Clover");
      click("Keep editing");
      expect(mocks.save).not.toHaveBeenCalled();
      click("Save to Clover’s record");
      await act(async () => { click("Save for " + careDateLabel(day)); });
      expect(mocks.save).toHaveBeenCalledExactlyOnceWith(2, expect.objectContaining({
        log_date: day, appetite_status: "normal", activity_minutes: 30,
      }));
      expect(screen.getByRole("link", { name: /View record/ }).getAttribute("href")).toContain("#check-in-" + day);
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("retains a historical link across a day change without prompting to move it", async () => {
      await open("?scenario=daily&pet_id=2&log_date=2026-12-26&end_date=2027-01-03");
      vi.setSystemTime(after);
      await act(async () => { window.dispatchEvent(new Event("focus")); });
      await finish();
      expect(mocks.save).toHaveBeenCalledExactlyOnceWith(2, expect.objectContaining({ log_date: "2026-12-26" }));
      expect(screen.getByRole("link", { name: /View record/ }).getAttribute("href")).toBe(
        "/account/reports?pet_id=2&end_date=2027-01-03#check-in-2026-12-26");
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  describe("daily check-in review", () => {
    const day = "2024-02-29";
    const saved = {
      pet_id: 2, id: 91, log_date: day, updated_at: "2026-12-26T08:30:00Z",
      appetite_status: "changed", appetite_details: "Skipped breakfast",
      stool_status: "normal", stool_details: "", mood_status: "good", mood_details: "",
      activity_minutes: 30, activity_distance_km: "2.50", water_note: "", medication_note: "With lunch", notes: "",
    };
    const save = () => fireEvent.click(screen.getAllByRole("button", { name: "Save to Clover’s record" })[0]);
    const setup = async (first = "Skip") => {
      openPage(<Companion />, "?scenario=daily&pet_id=2&log_date=" + day);
      for (const name of [first, "Skip", "Skip", "15 min"]) {
        fireEvent.click(await screen.findByRole("button", { name }));
      }
    };
    afterEach(() => {
      mocks.daily.mockReset().mockResolvedValue(null);
      mocks.save.mockReset().mockImplementation(async (pet_id, data) => ({ pet_id, ...data }));
    });

    it("sends an explicit first-write revision for a missing day", async () => {
      await setup();
      save();
      await screen.findByRole("link", { name: /View record/ });
      expect(mocks.save).toHaveBeenCalledExactlyOnceWith(2, expect.objectContaining({ revision: null, log_date: day }));
    });

    it("asks before overwriting different answers and preserves skipped fields when confirmed", async () => {
      await setup("Eating normally");
      mocks.daily.mockResolvedValue(saved);
      save();
      const prompt = await screen.findByRole("dialog");
      expect(prompt.textContent).toContain("Skipped breakfast");
      expect(prompt.textContent).toContain("30 min");
      expect(prompt.textContent).not.toContain("With lunch");
      expect(mocks.save).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
      expect(mocks.save).not.toHaveBeenCalled();
      save();
      fireEvent.click(await screen.findByRole("button", { name: "Save my changes" }));
      await screen.findByRole("link", { name: /View record/ });
      expect(mocks.save).toHaveBeenCalledExactlyOnceWith(2, expect.objectContaining({
        revision: saved.updated_at, appetite_status: "normal", mood_status: "good",
        activity_minutes: 15, activity_distance_km: "2.50", medication_note: "With lunch",
      }));
    });

    it("rechecks after a 409 and does not reuse confirmation if the other device changed the day again", async () => {
      await setup();
      mocks.daily.mockResolvedValueOnce(null).mockResolvedValue(saved);
      mocks.save.mockRejectedValueOnce(Object.assign(new Error("Conflict"), { status: 409 }));
      save();
      await screen.findByText("30 min");
      expect(mocks.save).toHaveBeenCalledTimes(1);
      const newer = { ...saved, updated_at: "2026-12-26T08:31:00Z", activity_minutes: 45 };
      mocks.daily.mockResolvedValue(newer);
      fireEvent.click(screen.getByRole("button", { name: "Save my changes" }));
      await screen.findByText("45 min");
      expect(mocks.save).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole("button", { name: "Save my changes" }));
      await screen.findByRole("link", { name: /View record/ });
      expect(mocks.save).toHaveBeenLastCalledWith(2, expect.objectContaining({ revision: newer.updated_at }));
    });

    it("does not save again after a lost reply when the record already matches", async () => {
      await setup();
      mocks.save.mockRejectedValueOnce(new Error("Offline"));
      save();
      await screen.findByText(/could not confirm/i);
      const body = mocks.save.mock.calls[0][1];
      mocks.daily.mockResolvedValue({ ...body, id: 92, pet_id: 2, updated_at: saved.updated_at });
      save();
      await screen.findByRole("link", { name: /View record/ });
      expect(mocks.save).toHaveBeenCalledTimes(1);
    });

    it("does not treat a malformed or wrong-pet response as a blank day", async () => {
      await setup();
      for (const bad of [undefined, { ...saved, updated_at: null }, { ...saved, pet_id: 1 }]) {
        mocks.daily.mockResolvedValueOnce(bad);
        await act(async () => { save(); });
        expect(mocks.save).not.toHaveBeenCalled();
        expect(screen.queryByRole("link", { name: /View record/ })).toBeNull();
      }
    });
  });

  describe("care focus settings", () => {
    const first = { pet_id: 2, goal_keys: ["activity"], notes: "Walks", updated_at: "2026-12-26T08:00:00Z" };
    const newer = { ...first, notes: "Indoor games", updated_at: "2026-12-26T08:01:00Z" };
    const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
    const note = () => screen.getByPlaceholderText(/Optional focus note/) as HTMLTextAreaElement;
    const change = (value: string) => fireEvent.change(note(), { target: { value } });
    async function open() {
      await act(async () => openPage(<Companion />, "?pet_id=2"));
      fireEvent.click(button("Open pet record and history"));
      fireEvent.click(screen.getByText("Care Focus Settings"));
    }
    beforeEach(() => {
      mocks.focus.mockReset().mockResolvedValue(first);
      mocks.writeFocus.mockReset().mockImplementation(async (pet_id, data) => ({ ...newer, ...data, pet_id }));
    });

    it("blocks blank saves on load failure and retries only the current pet", async () => {
      mocks.focus.mockRejectedValueOnce(new Error("Offline"));
      await open();
      expect(button("Save focus").disabled).toBe(true);
      expect(note().disabled).toBe(true);
      fireEvent.click(button("Retry loading"));
      await waitFor(() => expect(note().value).toBe(first.notes));
      expect(mocks.writeFocus).not.toHaveBeenCalled();
    });

    it("never adopts a different pet's response", async () => {
      mocks.focus.mockResolvedValueOnce({ ...newer, pet_id: 1 });
      await open();
      expect(note().value).toBe("");
      expect(button("Save focus").disabled).toBe(true);
      expect(mocks.writeFocus).not.toHaveBeenCalled();
    });

    it("sends an explicit null on first save and the exact returned timestamp on edits", async () => {
      mocks.focus.mockResolvedValue({ ...first, goal_keys: [], notes: "", updated_at: null });
      await open();
      change("Walks");
      fireEvent.click(button("Save focus"));
      await screen.findByText("Saved for this pet.");
      expect(mocks.writeFocus).toHaveBeenCalledWith(2, { goal_keys: [], notes: "Walks", revision: null });
      mocks.focus.mockResolvedValue({ ...newer, notes: "Walks", goal_keys: [] });
      change("");
      fireEvent.click(button("Save focus"));
      await screen.findByText("Saved for this pet.");
      expect(mocks.writeFocus).toHaveBeenLastCalledWith(2, { goal_keys: [], notes: "", revision: newer.updated_at });
    });

    it("shows a newer saved note before writing, preserving the draft and requiring explicit confirmation", async () => {
      await open();
      change("My draft");
      mocks.focus.mockResolvedValue(newer);
      fireEvent.click(button("Save focus"));
      await screen.findByText("Indoor games");
      expect(mocks.writeFocus).not.toHaveBeenCalled();
      expect(note().value).toBe("My draft");
      expect(button("Save focus").disabled).toBe(true);
      fireEvent.click(button("Keep editing my draft"));
      expect(mocks.writeFocus).not.toHaveBeenCalled();
      fireEvent.click(button("Save focus"));
      await screen.findByText("Saved for this pet.");
      expect(mocks.writeFocus).toHaveBeenCalledWith(2, { goal_keys: ["activity"], notes: "My draft", revision: newer.updated_at });
    });

    it("keeps the draft after a 409 and failed refresh, then offers the latest version without a second write", async () => {
      await open();
      change("My draft");
      mocks.focus.mockResolvedValueOnce(first).mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(newer);
      mocks.writeFocus.mockRejectedValueOnce(Object.assign(new Error("Conflict"), { status: 409 }));
      fireEvent.click(button("Save focus"));
      await screen.findByText("Retry loading");
      expect(note().value).toBe("My draft");
      expect(button("Save focus").disabled).toBe(true);
      fireEvent.click(button("Retry loading"));
      await screen.findByText("Indoor games");
      fireEvent.click(button("Use saved version"));
      expect(note().value).toBe("Indoor games");
      expect(mocks.writeFocus).toHaveBeenCalledTimes(1);
    });

    it("recognizes a saved draft after a lost reply without a duplicate write", async () => {
      await open();
      change("Indoor games");
      mocks.writeFocus.mockRejectedValueOnce(new Error("Timeout"));
      fireEvent.click(button("Save focus"));
      await screen.findByText(/could not confirm/i);
      mocks.focus.mockResolvedValue(newer);
      fireEvent.click(button("Save focus"));
      await screen.findByText("Saved for this pet.");
      expect(mocks.writeFocus).toHaveBeenCalledTimes(1);
    });
  });

  describe("Companion care updates", () => {
    const bath = { kind: "bath", label: "Bath", due: "2026-12-25", remind_on: "2026-12-23" };
    const birthday = { kind: "birthday", label: "Birthday", due: "2027-01-01", remind_on: "2026-12-25" };
    const base = { pet_id: 2, today: "2026-12-25", plan: { favourite_kind: "salon", vet_dates: [] } };

    it("opens every due care entry for the selected pet, including bath and birthday, without counting future dates", async () => {
      mocks.reminders.mockResolvedValueOnce({ ...base, upcoming: [
        bath, birthday,
        { kind: "grooming_due", label: "Grooming", due: "2026-12-31", remind_on: "2026-12-24", note: "Contact Fixture Salon." },
        { kind: "wellness", label: "Checkup", due: "2027-01-07", remind_on: "2026-12-24", vet_index: 0 },
        { kind: "vaccine", label: "Later vaccination", due: "2027-01-02", remind_on: "2026-12-26", vet_index: 1 },
      ] });
      await act(async () => openPage(<Companion />, "?pet_id=2"));
      const shortcut = screen.getByRole("button", { name: "4 care updates" });
      fireEvent.click(shortcut);
      const title = screen.getByText("Updates & Reminders");
      const panel = title.closest("details")!;
      expect(panel.open).toBe(true);
      expect(document.activeElement).toBe(title.closest("summary"));
      expect(panel.textContent).toContain("Contact Fixture Salon.");
      expect(panel.textContent).not.toContain("Later vaccination");
      const links = Array.from(panel.querySelectorAll("a[href*='reminders=1']"));
      expect(links).toHaveLength(4);
      for (const label of ["Birthday", "Bath", "Checkup", "Grooming"]) {
        const link = links.find(item => item.textContent?.includes(label));
        expect(link?.getAttribute("href")).toBe("/account/reports?reminders=1&pet_id=2");
      }
      fireEvent.click(title);
      expect(panel.open).toBe(false);
      fireEvent.click(shortcut);
      expect(panel.open).toBe(true);
      expect(mocks.saveReminders).not.toHaveBeenCalled();
    });

    it("shows the supply update it counts and keeps the selected pet on a household stock check", async () => {
      const low = { is_low: true, remind_when_low: true, pet_id: null, id: 45, name: "Fixture kibble" };
      mocks.supplies.mockResolvedValueOnce([low, { ...low, id: 46, pet_id: 1, name: "Other food" },
        { ...low, id: 47, remind_when_low: false, name: "Muted item" }]);
      await act(async () => openPage(<Companion />, "?pet_id=2"));
      fireEvent.click(screen.getByRole("button", { name: "1 care update" }));
      const panel = screen.getByText("Updates & Reminders").closest("details")!;
      expect(panel.open).toBe(true);
      expect(panel.textContent).toContain("Fixture kibble");
      expect(panel.textContent).not.toMatch(/Other food|Muted item/);
      expect(panel.querySelector("a[href*='supplies']")?.getAttribute("href")).toBe("/account/supplies?item=45&pet_id=2");
    });

    it("groups multiple low supplies alongside a single notice about today's changes", async () => {
      const low = { is_low: true, remind_when_low: true };
      mocks.supplies.mockResolvedValueOnce([
        { ...low, pet_id: 2, id: 45, name: "Food" }, { ...low, pet_id: null, id: 46, name: "Pads" },
      ]);
      mocks.daily.mockResolvedValueOnce({
        pet_id: 2, log_date: careToday(), appetite_status: "changed", appetite_details: "Skipped breakfast",
        mood_status: "different", mood_details: "Quiet", stool_status: "normal",
      });
      await act(async () => openPage(<Companion />, "?pet_id=2"));
      fireEvent.click(screen.getByRole("button", { name: "2 care updates" }));
      const panel = screen.getByText("Updates & Reminders").closest("details")!;
      expect(panel.textContent).toContain("Skipped breakfast");
      expect(panel.textContent).toContain("Quiet");
      expect(panel.textContent).toContain("2 supplies running low");
      expect(panel.querySelector("a[href*='supplies']")?.getAttribute("href")).toBe("/account/supplies");
    });

    it("keeps birthday updates on their pet and the regular record drawer collapsed", async () => {
      mocks.reminders.mockResolvedValueOnce({ ...base, upcoming: [birthday] })
        .mockResolvedValueOnce({ ...base, pet_id: 1, today: "2026-12-24", upcoming: [birthday] });
      await act(async () => openPage(<Companion />, "?pet_id=2"));
      expect(screen.getByRole("button", { name: "1 care update" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Open pet record and history" }));
      expect(screen.getByText("Updates & Reminders").closest("details")?.open).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Close record drawer" }));
      fireEvent.click(screen.getByRole("button", { name: /^Clover/ }));
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Mochi/ })); });
      expect(mocks.reminders).toHaveBeenLastCalledWith(1);
      expect(screen.queryByRole("button", { name: /care update/ })).toBeNull();
    });
  });

  describe("Recording preventive care from chat", () => {
    const checkup = { kind: "wellness", name: "", last: "2025-06-10", due: "2026-06-10" };
    const vaccines = [
      { kind: "vaccine", name: "A", last: "2024-01-01", due: "2026-06-02" },
      { kind: "vaccine", name: "B", last: "2024-04-05", due: "2026-04-05" },
    ];
    const plan = { revision: "saved", bath_days: 28, last_bath: "2026-01-03",
      vet_dates: [vaccines[0], checkup, vaccines[1]] };
    const schedule = {
      pet_id: 2, today: "2026-12-24", guide: { products: [], wellness_options: true }, plan,
      upcoming: plan.vet_dates.map((entry, vet_index) => ({
        kind: entry.kind, label: entry.name || "Checkup", due: entry.due,
        note: "Fixture reminder", remind_on: "2026-03-01", vet_index,
      })).reverse(),
    };
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    const fill = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const ask = (question: string) => {
      fill(/Message Pet Companion about Clover/, question);
      click("Send message");
    };
    beforeEach(async () => {
      mocks.reminders.mockResolvedValueOnce(schedule);
      mocks.saveReminders.mockImplementation(async (pet_id, next) => ({
        ...schedule, pet_id, plan: { ...next, revision: "next" },
      }));
      await act(async () => openPage(<Companion />, "?pet_id=2&scenario=chat"));
    });

    it("records a repeat checkup with its original plan index, only after explicit confirmation", async () => {
      ask("When is the next checkup?");
      click("Record new checkup");
      fill(/new checkup/, checkup.last);
      click("Continue");
      expect(screen.getByText(/after your previous record/)).toBeTruthy();
      fill(/new checkup/, "2026-08-31");
      click("Continue");
      click(/Senior · 6 months/);
      expect(mocks.saveReminders).not.toHaveBeenCalled();
      click("Confirm & save reminder");
      await screen.findByText(/Saved for Clover/);
      expect(mocks.saveReminders).toHaveBeenCalledWith(2, {
        ...plan, advance_index: 1,
        vet_dates: [vaccines[0], { ...checkup, last: "2026-08-31", due: "2027-02-28",
          cycle: "senior", review_only: false }, vaccines[1]],
      });
      click("See care reminders");
      expect(screen.getByTestId("route").textContent).toBe("?reminders=1&pet_id=2");
      expect(mocks.chat).not.toHaveBeenCalled();
    });

    it("asks which vaccination to update and keeps unrelated dates intact", async () => {
      ask("Record a vaccination");
      click("Record new vaccination");
      click(/B · 2026-04-05/);
      click("Continue");
      fill(/new vaccination/, "2026-04-20");
      click("Continue");
      fill(/Next date from your clinic/, "2027-04-20");
      click("Review date");
      click("Confirm & save reminder");
      await screen.findByText(/Saved for Clover/);
      expect(mocks.saveReminders).toHaveBeenCalledWith(2, {
        ...plan, advance_index: 2,
        vet_dates: [vaccines[0], checkup, expect.objectContaining({ name: "B", last: "2026-04-20", due: "2027-04-20" })],
      });
    });

    it("keeps an edit separate from a new visit and offers recovery after a conflict", async () => {
      mocks.saveReminders.mockRejectedValueOnce(new Error("These reminders changed on another device."));
      ask("When is my vaccination due?");
      click("Edit reminder");
      click(/A · 2026-06-02/);
      click("Continue");
      fill(/last vaccination/, "2024-01-04");
      click("Continue");
      fill(/Next date from your clinic/, "2027-03-01");
      click("Review date");
      expect(screen.getByText(/This correction will replace the date/)).toBeTruthy();
      click("Confirm & save reminder");
      await screen.findByText(/changed on another device/);
      expect(mocks.saveReminders.mock.calls[0][1].advance_index).toBeUndefined();
      expect(screen.queryByText(/Saved for Clover/)).toBeNull();
      click("See care reminders");
      expect(screen.getByTestId("route").textContent).toContain("pet_id=2");
    });

    it("does not let another message replace an unfinished reminder or send on cancel", () => {
      ask("记录体检");
      click("Record new checkup");
      fill(/new checkup/, "2026-11-23");
      ask("When is the next vaccination?");
      expect((screen.getByLabelText(/new checkup/) as HTMLInputElement).value).toBe("2026-11-23");
      click("Cancel");
      expect(mocks.saveReminders).not.toHaveBeenCalled();
      expect(mocks.chat).not.toHaveBeenCalled();
      expect((screen.getByLabelText(/Message Pet Companion about Clover/) as HTMLTextAreaElement).value)
        .toBe("When is the next vaccination?");
    });
  });

  describe("AI chat consent and history", () => {
    const question = "What indoor games can we try?";
    const reply = "Try a puzzle toy.";
    const user = (content: string) => ({ role: "user", content });
    const assistant = (content: string) => ({ role: "assistant", content });
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
    const consent = () => screen.getByRole("checkbox", { name: /I agree to send/ }) as HTMLInputElement;
    const allow = () => {
      fireEvent.click(consent());
      click("Allow & get AI reply");
    };
    const send = (value: string) => {
      fireEvent.change(screen.getByLabelText("Message Pet Companion about Clover"), { target: { value } });
      click("Send message");
    };

    beforeEach(async () => {
      mocks.capability.mockResolvedValueOnce({ enabled: true });
      mocks.chat.mockResolvedValue({ reply, saved: false });
      await act(async () => openPage(<Companion />, "?pet_id=2&scenario=chat"));
    });

    it("sends the approved question once, without declined notes, receipt filenames or expenses", async () => {
      send("This note stays with me");
      click("No thanks, just keep my note");
      click("Add receipt photo or clinic document");
      const input = document.querySelector('input[type=file][capture="environment"]')!;
      fireEvent.change(input, { target: { files: [new File(["fixture"], "private-receipt.png", { type: "image/png" })] } });
      click("Continue manually");
      send("Bought a toy for $33.10");
      send(question);
      expect(mocks.chat).not.toHaveBeenCalled();
      allow();
      await screen.findByText(reply);
      expect(mocks.chat.mock.calls).toEqual([[{
        petId: 2, externalAiConsent: true, signal: expect.any(AbortSignal), messages: [user(question)],
      }]]);
      send("I paid $84 for supplies");
      send("What else?");
      await waitFor(() => expect(mocks.chat).toHaveBeenCalledTimes(2));
      expect(mocks.chat.mock.calls[1][0].messages).toEqual([user(question), assistant(reply), user("What else?")]);
    });

    it("requires a fresh choice for a replacement prompt and for a new chat", async () => {
      send("First draft");
      fireEvent.click(consent());
      send(question);
      expect(consent().checked).toBe(false);
      allow();
      await screen.findByText(reply);
      expect(mocks.chat.mock.calls[0][0].messages).toEqual([user(question)]);
      fireEvent.click(screen.getAllByRole("button", { name: "New chat" })[0]);
      send("A new question");
      expect(consent().checked).toBe(false);
      expect(mocks.chat).toHaveBeenCalledTimes(1);
    });

    it("lets the owner pause AI replies without losing the visible chat and starts fresh on re-enabling", async () => {
      send(question);
      allow();
      await screen.findByText(reply);
      click("Turn off AI replies");
      expect(screen.getByText(reply)).toBeTruthy();
      send("New topic");
      expect(mocks.chat).toHaveBeenCalledTimes(1);
      allow();
      await waitFor(() => expect(mocks.chat).toHaveBeenCalledTimes(2));
      expect(mocks.chat.mock.calls[1][0].messages).toEqual([user("New topic")]);
    });

    it("ignores a late reply after turning off AI and forgets the previous pet on switch", async () => {
      let finish!: (result: { reply: string }) => void;
      mocks.chat.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      send("A question about Clover");
      allow();
      const firstSignal = mocks.chat.mock.calls[0][0].signal;
      expect(firstSignal.aborted).toBe(false);
      click("Turn off AI replies");
      expect(firstSignal.aborted).toBe(true);
      await act(async () => finish({ reply: "Late reply" }));
      expect(screen.queryByText("Late reply")).toBeNull();
      send(question);
      allow();
      await screen.findByText(reply);
      expect(mocks.chat.mock.calls[1][0].messages).toEqual([user(question)]);
      mocks.capability.mockResolvedValueOnce({ enabled: true });
      click(/^Clover/);
      await act(async () => { click(/^Mochi/); });
      const input = await screen.findByLabelText("Message Pet Companion about Mochi");
      fireEvent.change(input, { target: { value: "A question about Mochi" } });
      click("Send message");
      expect(consent().checked).toBe(false);
      allow();
      await screen.findByText(reply);
      expect(mocks.chat.mock.calls[2][0]).toEqual({
        petId: 1, externalAiConsent: true, signal: expect.any(AbortSignal), messages: [user("A question about Mochi")],
      });
    });

    it("cancels a pending request when switching pets", async () => {
      mocks.chat.mockImplementationOnce(() => new Promise(() => {}));
      send(question);
      allow();
      const signal = mocks.chat.mock.calls[0][0].signal;
      mocks.capability.mockResolvedValueOnce({ enabled: true });
      click(/^Clover/);
      await act(async () => { click(/^Mochi/); });
      await screen.findByLabelText("Message Pet Companion about Mochi");
      expect(signal.aborted).toBe(true);
    });

    it.each([401, 403])("requires fresh consent after an authorization error (%i)", async status => {
      send(question);
      allow();
      await screen.findByText(reply);
      mocks.chat.mockRejectedValueOnce({ status });
      send("Second question");
      await screen.findByText("Your session changed. To ask AI again, send a new message and confirm.");
      send("Next question");
      expect(consent().checked).toBe(false);
      expect(mocks.chat).toHaveBeenCalledTimes(2);
      allow();
      expect(mocks.chat.mock.calls[2][0].messages).toEqual([user("Next question")]);
      await waitFor(() => expect(screen.getAllByText(reply)).toHaveLength(2));
    });

    it("falls back to guided notes if AI becomes unavailable", async () => {
      mocks.chat.mockRejectedValueOnce({ status: 503 });
      send(question);
      allow();
      await screen.findByText("AI replies are unavailable. You can still save your note.");
      expect(screen.getByText(question)).toBeTruthy();
      send("One more note");
      expect(screen.queryByRole("checkbox", { name: /I agree to send/ })).toBeNull();
      expect(mocks.chat).toHaveBeenCalledTimes(1);
    });

    it.each([408, 502, 504])("keeps the note visible and never auto-resends after %i", async status => {
      mocks.chat.mockRejectedValueOnce({ status });
      send(question);
      allow();
      await screen.findByText("No AI reply came through. You can save your note or ask again.");
      expect(screen.getByText(question)).toBeTruthy();
      expect(mocks.chat).toHaveBeenCalledTimes(1);
    });

    it("keeps at most five complete exchanges, excluding local grooming and reminder replies", async () => {
      for (let i = 1; i <= 7; i++) {
        mocks.chat.mockResolvedValueOnce({ reply: "Reply " + i });
        send("Question " + i);
        if (i === 1) allow();
        await screen.findByText("Reply " + i);
        if (i === 6) {
          send("When is my vaccine due?");
          send("Grooming");
        }
      }
      expect(mocks.chat).toHaveBeenCalledTimes(7);
      expect(mocks.chat.mock.calls[6][0].messages).toEqual([
        ...[2, 3, 4, 5, 6].flatMap(i => [user("Question " + i), assistant("Reply " + i)]),
        user("Question 7"),
      ]);
    });

    it("does not replay failed turns and keeps long replies within the API input limit", async () => {
      const longReply = "Long reply " + "A".repeat(2000);
      mocks.chat.mockRejectedValueOnce(new Error("Temporarily offline")).mockResolvedValueOnce({ reply: longReply });
      send("First question");
      allow();
      await screen.findByText("Temporarily offline");
      send(question);
      await screen.findByText(longReply);
      expect(mocks.chat.mock.calls[1][0].messages).toEqual([user(question)]);
      send("Please explain");
      await screen.findByText(reply);
      expect(mocks.chat.mock.calls[2][0].messages).toEqual([
        user(question), assistant(longReply.slice(0, 1500)), user("Please explain"),
      ]);
    });
  });

  describe("salon visibility before saving a visit", () => {
    const response = (shared: boolean) => ({
      pet_id: 2, pet_name: "Clover", partners: [
        { partner_id: 10, business_name: "North Studio", shared },
        { partner_id: 11, business_name: "South Studio", shared: false },
      ],
    });
    const button = (name: string) => screen.getByRole("button", { name });
    const review = async () => {
      openPage(<Companion />, "?scenario=medical&pet_id=2");
      fireEvent.click(await screen.findByRole("button", { name: "Today" }));
      fireEvent.change(screen.getByLabelText("Message Pet Companion about Clover"), {
        target: { value: "Follow-up appointment" },
      });
      fireEvent.click(button("Send message"));
      expect(mocks.sharing).not.toHaveBeenCalled();
      fireEvent.click(button("Review now"));
      expect(mocks.sharing).toHaveBeenCalledWith(2);
    };

    it("preserves the medical draft after a conflict without creating an extra visit automatically",async()=>{
      mocks.sharing.mockResolvedValueOnce(response(false));
      mocks.createVisit.mockRejectedValueOnce(new SubmissionConflict("visit"))
        .mockImplementationOnce(async (pet_id, visit)=>({...visit,pet_id,id:9,documents:[]}));
      await review();
      fireEvent.click(button("Save visit"));
      fireEvent.click(await screen.findByText("Keep draft as a separate visit"));
      expect(mocks.createVisit).toHaveBeenCalledTimes(1);
      expect(mocks.visitFile).not.toHaveBeenCalled();
      fireEvent.click(button("Save visit"));
      await screen.findByText("View visit →");
      const first=mocks.createVisit.mock.calls[0][1],next=mocks.createVisit.mock.calls[1][1];
      expect(first.idempotency_key).not.toBe(next.idempotency_key);
      expect({...first,idempotency_key:next.idempotency_key}).toEqual(next);
    });

    it("revokes only the selected salon, rechecks on close and keeps the visit draft intact", async () => {
      mocks.sharing.mockResolvedValueOnce(response(true)).mockResolvedValueOnce(response(false));
      mocks.grant.mockResolvedValueOnce({ pet_id: 2, partner_id: 10, shared: false, updated_at: null });
      mocks.createVisit.mockImplementationOnce(async (pet_id, visit) => ({ ...visit, id: 8, pet_id, documents: [] }));
      await review();
      await screen.findByText("North Studio");
      expect(screen.queryByText("South Studio")).toBeNull();
      expect(screen.getByText(/20 most recent visit notes/)).toBeTruthy();
      fireEvent.click(button("Review salon access"));
      const north = screen.getByRole("checkbox", { name: "Share care notes with North Studio" }) as HTMLInputElement;
      expect(north.checked).toBe(true);
      fireEvent.click(north);
      expect(mocks.grant).not.toHaveBeenCalled();
      fireEvent.click(button("Save access for North Studio"));
      await screen.findByText(/Access has been revoked/);
      expect(mocks.grant.mock.calls).toEqual([[2, 10, false]]);
      fireEvent.click(button("Back to visit"));
      await screen.findByText(/No salons currently have access to Clover/);
      expect(mocks.sharing).toHaveBeenCalledTimes(2);
      expect(mocks.createVisit).not.toHaveBeenCalled();
      fireEvent.click(button("Save visit"));
      await screen.findByText("View visit →");
      expect(mocks.createVisit).toHaveBeenCalledWith(2, expect.objectContaining({ reason: "Follow-up appointment" }));
      expect(mocks.grant).toHaveBeenCalledTimes(1);
    });

    it("does not treat another pet’s result or an outage as private and retries with the draft in place", async () => {
      mocks.sharing.mockResolvedValueOnce({ ...response(true), pet_id: 1 })
        .mockRejectedValueOnce(new Error("Temporarily unavailable")).mockResolvedValueOnce(response(true));
      await review();
      await screen.findByText(/Couldn’t check access/);
      expect(screen.queryByText("North Studio")).toBeNull();
      fireEvent.click(button("Retry access check"));
      await screen.findByText(/Couldn’t check access/);
      expect(screen.queryByText(/No salons currently/)).toBeNull();
      fireEvent.click(button("Retry access check"));
      await screen.findByText("North Studio");
      expect(mocks.sharing.mock.calls).toEqual([[2], [2], [2]]);
      expect(screen.getByText(/Reason.*Follow-up appointment/)).toBeTruthy();
      expect(mocks.grant).not.toHaveBeenCalled();
      expect(mocks.createVisit).not.toHaveBeenCalled();
    });

    it("refreshes on return and ignores an old result after a pet switch", async () => {
      let finish!: (value: unknown) => void;
      mocks.sharing.mockResolvedValueOnce(response(false))
        .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      await review();
      await screen.findByText(/No salons currently have access to Clover/);
      fireEvent.focus(window);
      expect(mocks.sharing).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByRole("button", { name: /^Clover/ }));
      fireEvent.click(screen.getByRole("button", { name: /^Mochi/ }));
      await act(async () => finish(response(true)));
      expect(screen.queryByText("North Studio")).toBeNull();
      expect(screen.queryByText(/Follow-up appointment/)).toBeNull();
      expect(mocks.createVisit).not.toHaveBeenCalled();
    });

    it("requires a matching response before confirming a change in Care History", async () => {
      mocks.sharing.mockResolvedValueOnce(response(true));
      mocks.grant.mockResolvedValueOnce({ pet_id: 2, partner_id: 11, shared: false, updated_at: null });
      openPage(<CareReports />, "?pet_id=2");
      await screen.findByText("North Studio");
      fireEvent.click(screen.getByRole("checkbox", { name: "Share care notes with North Studio" }));
      fireEvent.click(button("Save access for North Studio"));
      await screen.findByText(/Could not confirm this change/);
      expect(screen.queryByText(/Access has been revoked/)).toBeNull();
      expect(screen.getByText("Access is on")).toBeTruthy();
    });

    it("shows an error instead of an empty list if Care History cannot load settings", async () => {
      mocks.sharing.mockRejectedValueOnce(new Error("Settings unavailable")).mockResolvedValueOnce(response(false));
      openPage(<CareReports />, "?pet_id=2");
      await screen.findByText(/Settings unavailable/);
      expect(screen.queryByText(/No linked salon reports/)).toBeNull();
      fireEvent.click(button("Retry access check"));
      await screen.findByText("North Studio");
      expect(screen.getAllByText("Access is off")).toHaveLength(2);
    });
  });

  it("guides a visit in chat, keeps each answer in its field and saves only on confirmation",async()=>{
    mocks.createVisit.mockImplementation(async (pet_id,visit)=>({...visit,id:89,pet_id,documents:[]}));
    mocks.visitFile.mockRejectedValueOnce(new Error("Upload failed"));
    openPage(<Companion/>,"?pet_id=2&scenario=medical");
    const chat=await screen.findByLabelText("Message Pet Companion about Clover");
    const send=(text:string)=>{
      fireEvent.change(chat,{target:{value:text}});
      fireEvent.click(screen.getByRole("button",{name:"Send message"}));
    };
    expect(screen.queryByPlaceholderText("Reason for visit (required)")).toBeNull();
    send("2035-02-31");
    expect(screen.getByText(/Please choose today/)).toBeTruthy();
    send("2024-02-29");
    send("Annual visit");
    send("Fixture vet clinic");
    fireEvent.click(screen.getByRole("button",{name:"Skip"}));
    send("Results pending");
    send("Clinic instruction 1");
    send("Call next Tuesday");
    const file=new File(["fixture"],"visit.png",{type:"image/png"});
    fireEvent.change(await screen.findByLabelText("Add clinic documents"),{target:{files:[file]}});
    fireEvent.click(screen.getByRole("button",{name:"Continue"}));
    send("Ask for a copy");
    expect(mocks.createVisit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Save visit"}));
    expect((await screen.findByText("View visit →")).getAttribute("href")).toBe("/account/reports?pet_id=2#medical-visit-2-89");
    expect(mocks.createVisit).toHaveBeenCalledWith(2,expect.objectContaining({
      visit_date:"2024-02-29",reason:"Annual visit",clinic_name:"Fixture vet clinic",observed_signs:"Additional notes · Ask for a copy",
      clinic_findings:"Results pending",treatment:"Clinic instruction 1",follow_up:"Call next Tuesday",
    }));
    expect(screen.getByText(/couldn’t confirm the upload of/)).toBeTruthy();
    expect(mocks.visitFile).toHaveBeenCalledWith(89,file);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.spend).not.toHaveBeenCalled();
  });

  it("checks the actual clinic photo even on a retry with the same name and length", async () => {
    const button = (name: string) => screen.getByRole("button", {name});
    mocks.visitFile.mockReset();
    mocks.createVisit.mockImplementation(async (pet_id, visit) => ({
      ...visit, id: 89, pet_id, documents: [{ id: 777, filename: "image.png", size_bytes: 4 }],
    }));
    mocks.visitFile.mockResolvedValue({id: 778, filename: "image.png", size_bytes: 4});
    openPage(<Companion/>, "?pet_id=2&scenario=medical");
    const chat = await screen.findByLabelText("Message Pet Companion about Clover");
    const send = (text: string) => {
      fireEvent.change(chat, { target: { value: text } });
      fireEvent.click(button("Send message"));
    };
    send("2024-02-29");
    send("Visit");
    for (let i = 0; i < 5; i++) fireEvent.click(button("Skip"));
    const files = ["scan", "next"].map(text => new File([text], "image.png", {type: "image/png"}));
    fireEvent.change(await screen.findByLabelText("Add clinic documents"), {target: {files}});
    expect(button("Remove image.png (1/2)")).toBeTruthy();
    expect(button("Remove image.png (2/2)")).toBeTruthy();
    fireEvent.click(button("Continue"));
    send("Two images");
    fireEvent.click(button("Save visit"));
    await screen.findByText("View visit →");
    expect(mocks.visitFile).toHaveBeenCalledTimes(2);
    expect(mocks.visitFile.mock.calls[0][1]).toBe(files[0]);
    expect(mocks.visitFile.mock.calls[1][1]).toBe(files[1]);
    expect(mocks.createVisit).toHaveBeenCalledTimes(1);
  });

  it("lists an acknowledged attachment once and distinguishes same-name files by position", async () => {
    const button = (name: string) => screen.getByRole("button", {name});
    mocks.visitFile.mockReset();
    const doc = {id: 72, filename: "scan.pdf", size_bytes: 4, content_type: "application/pdf"};
    const visit = {pet_id: 2, id: 28, reason: "Routine visit", summary: "Note", visit_date: "2025-01-01",
      documents: [doc]};
    mocks.medical.mockResolvedValueOnce({pet_id: 2, page: 1, total: 1, has_more: false, items: [visit]});
    mocks.visitFile.mockResolvedValueOnce(doc).mockResolvedValueOnce({...doc, id: 73});
    openPage(<CareReports/>, "?pet_id=2");
    const add = async (contents: string) => {
      const file = new File([contents], doc.filename, {type: doc.content_type});
      fireEvent.change(await screen.findByLabelText("Choose clinic document"), { target: { files: [file] } });
      fireEvent.click(button("Attach document"));
    };
    await add("scan");
    await screen.findByText("This document is already attached to this visit.");
    expect(screen.getAllByText(/Download · scan.pdf/)).toHaveLength(1);
    await add("next");
    await screen.findByText("Document added.");
    expect(screen.getAllByText(/Download · scan.pdf/)).toHaveLength(2);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(true);
    try {
      mocks.removeFile.mockResolvedValueOnce(undefined);
      fireEvent.click(button("Delete scan.pdf (2/2)"));
      await screen.findByText("Document removed. Visit saved.");
      expect(confirm.mock.calls[0][0]).toContain("scan.pdf (2/2)");
      expect(mocks.removeFile).toHaveBeenCalledWith(73);
      expect(screen.getAllByText(/Download · scan.pdf/)).toHaveLength(1);
    } finally {
      confirm.mockRestore();
    }
  });

  it("finds a specific visit on a later page and retries one attachment without creating a visit",async()=>{
    const first={pet_id:2,id:121,reason:"Routine visit",summary:"Recent note",visit_date:"2026-02-02",documents:[]};
    const older={...first,id:24,reason:"Prior visit",treatment:"Archived item",visit_date:"2023-02-02"};
    mocks.medical.mockResolvedValueOnce({pet_id:2,page:1,total:2,has_more:true,items:[first]})
      .mockResolvedValueOnce({pet_id:2,page:2,total:2,has_more:false,items:[older]});
    openPage(<CareReports/>,"?pet_id=2#medical-visit-2-24");
    await screen.findByText("Prior visit");
    expect(mocks.medical).toHaveBeenLastCalledWith(2,2);
    expect(document.activeElement?.id).toBe("medical-visit-2-24");
    expect(screen.getByRole("link",{name:"Add a visit for Clover"}).getAttribute("href")).toBe("/account/companion?scenario=medical&pet_id=2");
    fireEvent.change(screen.getByLabelText("Search medical visits"),{target:{value:"Archived item"}});
    expect(screen.queryByText("Routine visit")).toBeNull();
    const file=new File(["fixture"],"test.png",{type:"image/png"});
    mocks.visitFile.mockResolvedValueOnce({id:5,filename:"test.png",size_bytes:7});
    fireEvent.change(screen.getByLabelText("Choose clinic document"),{target:{files:[file]}});
    fireEvent.click(screen.getByRole("button",{name:"Attach document"}));
    await screen.findByText("Download · test.png");
    expect(mocks.visitFile).toHaveBeenCalledWith(24,file);
    expect(mocks.createVisit).not.toHaveBeenCalled();
  });

  it.each([
    {status:200,deleted:undefined,removed:true},
    {status:503,deleted:true,removed:true},
    {status:503,deleted:undefined,removed:false},
    {status:503,deleted:false,removed:false},
    {status:503,deleted:"true",removed:false},
    {status:404,deleted:true,removed:false},
  ])("keeps the visit and reconciles a single document after $status with deleted=$deleted",async({status,deleted,removed})=>{
    const visit={pet_id:2,id:9,reason:"Clinic follow-up",summary:"Keep these notes",visit_date:"2025-12-01",
      documents:[{id:77,filename:"advice.pdf"},{id:78,filename:"scan.png"}]};
    mocks.medical.mockResolvedValueOnce({pet_id:2,page:1,total:1,has_more:false,items:[visit]});
    if(status===200) mocks.removeFile.mockResolvedValueOnce(undefined);
    else mocks.removeFile.mockRejectedValueOnce(new HttpError("Storage unavailable",status,"Error",{deleted}));
    const confirm=vi.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
      openPage(<CareReports/>,"?pet_id=2");
      const button=await screen.findByRole("button",{name:"Delete advice.pdf"});
      fireEvent.click(button);
      expect(mocks.removeFile).not.toHaveBeenCalled();
      fireEvent.click(button);
      if(removed) {
        await screen.findByText(status===200?/Document removed\. Visit saved/:/File cleanup is incomplete/);
        expect(screen.queryByLabelText("Delete advice.pdf")).toBeNull();
        expect(screen.queryByText(/Download · advice.pdf/)).toBeNull();
      } else {
        await screen.findByText(status===503?/Removal couldn’t be confirmed/:/Storage unavailable/);
        expect(screen.getByLabelText("Delete advice.pdf")).toBeTruthy();
      }
      expect(mocks.removeFile.mock.calls).toEqual([[77]]);
      expect(screen.getByText("Keep these notes")).toBeTruthy();
      expect(screen.getByText("Download · scan.png")).toBeTruthy();
    } finally {
      confirm.mockRestore();
    }
  });

  it("restarts a stale medical search on request and reuses only the new version",async()=>{
    const visit={pet_id:2,id:5,reason:"Previous clinic",summary:"Note",visit_date:"2025-12-01",documents:[]};
    const first={pet_id:2,page:1,total:2,has_more:true,items:[visit],page_version:"previous"};
    mocks.medical.mockResolvedValueOnce(first)
      .mockRejectedValueOnce({status:409,data:{code:"page_version_conflict"}})
      .mockResolvedValueOnce({...first,page_version:"next",items:[{...visit,id:6,reason:"Latest clinic"}]})
      .mockResolvedValueOnce({...first,page_version:"next",page:2,has_more:false,items:[{...visit,id:3,reason:"Other clinic"}]});
    openPage(<CareReports/>,"?pet_id=2");
    fireEvent.change(await screen.findByLabelText("Search medical visits"),{target:{value:"clinic"}});
    const refresh=await screen.findByText("Refresh visit history");
    expect(mocks.medical.mock.calls).toEqual([[2],[2,2,"previous"]]);
    expect(screen.queryByText("No matching visits.")).toBeNull();
    fireEvent.click(refresh);
    await screen.findByText("Other clinic");
    expect(screen.getByText("Latest clinic")).toBeTruthy();
    expect(screen.queryByText("Previous clinic")).toBeNull();
    expect((screen.getByLabelText("Search medical visits") as HTMLInputElement).value).toBe("clinic");
    expect(mocks.medical.mock.calls).toEqual([[2],[2,2,"previous"],[2],[2,2,"next"]]);
  });

  it.each(["changed version","version missing","legacy overlap","legacy total"])("stops a shifted medical history without looping on a deep link (%s)",async(mode)=>{
    const visit={pet_id:2,id:12,reason:"Known visit",summary:"Note",visit_date:"2025-12-01",documents:[]};
    const first={pet_id:2,page:1,total:2,has_more:true,items:[visit],page_version:mode.startsWith("legacy")?undefined:"one"};
    mocks.medical.mockResolvedValueOnce(first)
      .mockResolvedValueOnce({...first,page:2,has_more:false,total:mode==="legacy total"?3:2,
        page_version:mode==="changed version"?"two":undefined,
        items:[{...visit,id:mode==="legacy overlap"?12:7,reason:"Shifted visit"}]});
    openPage(<CareReports/>,"?pet_id=2#medical-visit-2-7");
    await screen.findByText("Refresh visit history");
    expect(screen.queryByText("Shifted visit")).toBeNull();
    expect(screen.queryByText(/couldn’t find this visit/i)).toBeNull();
    expect(mocks.medical).toHaveBeenCalledTimes(2);
  });

  it("keeps the snapshot when retrying a temporary outage on an older visit",async()=>{
    const visit={pet_id:2,id:12,reason:"Newer visit",summary:"Note",visit_date:"2025-12-01",documents:[]};
    const first={pet_id:2,page:1,total:2,has_more:true,items:[visit],page_version:"same"};
    mocks.medical.mockResolvedValueOnce(first).mockRejectedValueOnce({status:503})
      .mockResolvedValueOnce({...first,page:2,has_more:false,items:[{...visit,id:7,reason:"Recovered visit"}]});
    openPage(<CareReports/>,"?pet_id=2#medical-visit-2-7");
    fireEvent.click(await screen.findByText("Retry"));
    await screen.findByText("Recovered visit");
    expect(document.activeElement?.id).toBe("medical-visit-2-7");
    expect(mocks.medical.mock.calls).toEqual([[2],[2,2,"same"],[2,2,"same"]]);
  });

  it("keeps loaded visits after a later page fails and excludes another pet",async()=>{
    const first={pet_id:2,id:11,reason:"Current visit",summary:"Note",visit_date:"2025-12-01",documents:[]};
    mocks.medical.mockResolvedValueOnce({pet_id:2,page:1,total:2,has_more:true,items:[first]})
      .mockResolvedValueOnce({pet_id:1,page:2,total:2,has_more:false,items:[{...first,id:8,pet_id:1,reason:"Other pet"}]})
      .mockResolvedValueOnce({pet_id:2,page:2,total:2,has_more:false,items:[{...first,id:10,reason:"Older visit"}]});
    openPage(<CareReports/>,"?pet_id=2");
    fireEvent.click(await screen.findByText("Show older visits"));
    await screen.findByText(/Couldn’t load earlier/);
    expect(screen.queryByText("Other pet")).toBeNull();
    expect(screen.getByText("Current visit")).toBeTruthy();
    fireEvent.click(screen.getByText("Retry"));
    await screen.findByText("Older visit");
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

  const publicPick = {
    id: 2, kind: "deal", title: "Collar sale", value_label: "CA$12", source_name: "Example",
    action_url: "https://shop.example.invalid/item", ends_at: new Date(Date.now() + 86400000).toISOString(),
  };
  const mixedFeed = {
    offers: [{ id: 2, title: "Grooming coupon", partner_name: "Salon", promoted: true, updated_at: "2026-12-27T12:00:00.123456Z" }],
    listings: [
      publicPick,
      { ...publicPick, id: 4, kind: "activity", title: "Park walk", starts_at: publicPick.ends_at },
      { ...publicPick, id: 5, title: "Old deal", visible_until: new Date(0).toISOString() },
      { ...publicPick, id: 6, title: "Bad link", action_url: "javascript:void(0)" },
      { ...publicPick, id: 7, title: "Removed" },
    ],
    picks: ["public-5", "public-6", "public-7", "public-4", "server-2", "public-4", "public-2"],
    preferences: { hidden_keys: ["public-7"], saved_keys: [] },
  };
  async function showPicks() {
    openPage(<Companion />, "?pet_id=2");
    fireEvent.click(await screen.findByRole("button", { name: "Open pet record and history" }));
    fireEvent.click(await screen.findByText("Local Offers for Clover"));
  }

  it.each([
    { receipt: { counted: true, charged_credit: true, sponsored: true }, paid: true },
    { receipt: { counted: false, reason: "seen_within_30_days", sponsored: true }, paid: true },
    { receipt: { counted: true, charged_credit: true }, paid: false },
    { receipt: { counted: false, reason: "offer_changed", sponsored: true }, paid: false },
  ])("updates a Companion promotion label only on a matching paid receipt ($receipt)", async ({ receipt, paid }) => {
    const visible = vi.fn();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        visible.mockImplementation(() => callback([{ isIntersecting: true, intersectionRatio: 0.9 }]));
      }
      observe() {}
      disconnect() {}
      takeRecords() { return []; }
    });
    try {
      mocks.feed.mockResolvedValueOnce(mixedFeed);
      mocks.reach.mockResolvedValueOnce(receipt);
      await showPicks();
      await screen.findByText("Promoted");
      vi.useFakeTimers();
      visible();
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(screen.getByText(paid ? "Sponsored" : "Promoted")).toBeTruthy();
      act(() => setLanguage("fr"));
      expect(screen.getByText(paid ? "Commandité" : "En vedette")).toBeTruthy();
      act(() => setLanguage("zh"));
      expect(screen.getByText(paid ? "付费推广" : "推广")).toBeTruthy();
      expect(mocks.reach).toHaveBeenCalledExactlyOnceWith(2, 2, mixedFeed.offers[0].updated_at, true);
    } finally {
      act(() => setLanguage("en"));
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("does not count Companion picks while the page is away or the offers drawer is collapsed", async () => {
    const observers: Array<(entries: Partial<IntersectionObserverEntry>[]) => void> = [];
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) { observers.push(callback); }
      observe() {}
      disconnect() {}
      takeRecords() { return []; }
    });
    try {
      mocks.feed.mockResolvedValueOnce(mixedFeed);
      mocks.reach.mockResolvedValue({ counted: true });
      await showPicks();
      const panel = (await screen.findByText("Grooming coupon")).closest("details")!;
      const visible = [{ isIntersecting: true, intersectionRatio: 0.9 }];
      vi.useFakeTimers();
      expect(observers).toHaveLength(1);
      observers[0](visible);
      vi.advanceTimersByTime(800);
      window.dispatchEvent(new Event("pagehide"));
      vi.advanceTimersByTime(1500);
      window.dispatchEvent(new Event("pageshow"));
      observers[0](visible);
      vi.advanceTimersByTime(1500);
      expect(mocks.reach).not.toHaveBeenCalled();
      observers[1](visible);
      panel.open = false;
      vi.advanceTimersByTime(1000);
      expect(mocks.reach).not.toHaveBeenCalled();
      panel.open = true;
      observers[1](visible);
      vi.advanceTimersByTime(1000);
      expect(mocks.reach).toHaveBeenCalledExactlyOnceWith(2, 2, mixedFeed.offers[0].updated_at, true);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it.each(["save", "open"])("checks the verification cutoff on a Companion pick before %s after a suspended timer", async action => {
    const cutoff = Date.now() + 60000;
    mocks.feed.mockResolvedValueOnce({ ...mixedFeed, picks: ["public-2"], offers: [],
      listings: [{ ...publicPick, visible_until: new Date(cutoff).toISOString() }] });
    await showPicks();
    const target = action === "save" ? await screen.findByText("Save to My Coupons")
      : await screen.findByRole("link", { name: "View deal at Example" });
    const clock = vi.spyOn(Date, "now").mockReturnValue(cutoff);
    try {
      expect(fireEvent.click(target)).toBe(false);
      expect(mocks.feedback).not.toHaveBeenCalled();
      expect(screen.queryByText("Collar sale")).toBeNull();
      expect(screen.getByText(/This listing is no longer current/)).toBeTruthy();
    } finally { clock.mockRestore(); }
  });

  it("keeps cross-source order and hides expired, unsafe and unwanted picks in Companion", async () => {
    mocks.feed.mockResolvedValueOnce(mixedFeed);
    await showPicks();
    const list = (await screen.findByText("Park walk")).closest("details")!;
    expect([...list.querySelectorAll("h3")].map(el => el.textContent)).toEqual(["Park walk", "Grooming coupon", "Collar sale"]);
    const link = screen.getByRole("link", { name: "View deal at Example" });
    expect(link.getAttribute("href")).toBe(publicPick.action_url);
    expect(link.getAttribute("rel")).toContain("noreferrer");
    expect(screen.getByText("See all local offers").closest("a")?.getAttribute("href")).toBe("/account/offers?view=discover&pet_id=2");
  });

  it.each(["save", "hide"])("uses public feedback for %s without claiming a coupon", async action => {
    const prefs = action === "hide" ? { hidden_keys: ["public-2"], saved_keys: [] } : { hidden_keys: [], saved_keys: ["public-2"] };
    const feed = { ...mixedFeed, picks: ["public-2"], offers: [] };
    mocks.feed.mockResolvedValueOnce(feed).mockResolvedValueOnce({ ...feed, preferences: prefs });
    mocks.feedback.mockResolvedValueOnce(prefs);
    await showPicks();
    fireEvent.click(await screen.findByText(action === "save" ? "Save to My Coupons" : "Not interested"));
    expect(await screen.findByText(action === "save" ? /Link saved to/ : /Hidden from your recommendations/)).toBeTruthy();
    expect(mocks.feedback).toHaveBeenCalledWith("public-2", action);
    expect(screen.queryByText("Collar sale")).toBeNull();
    expect(mocks.reach).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.feed).toHaveBeenCalledTimes(2));
  });

  it("distinguishes a failed request from an empty feed and retries for the selected pet", async () => {
    mocks.feed.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(mixedFeed);
    await showPicks();
    fireEvent.click(await screen.findByText("Try again"));
    expect(await screen.findByText("Collar sale")).toBeTruthy();
    expect(mocks.feed).toHaveBeenLastCalledWith(2);
  });

  it("ignores a slow reply for the previous pet", async () => {
    let release!: (value: typeof mixedFeed) => void;
    mocks.feed.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    openPage(<Companion />, "?pet_id=2");
    fireEvent.click(await screen.findByRole("button", { name: /^Clover/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Mochi/ }));
    await waitFor(() => expect(mocks.feed).toHaveBeenLastCalledWith(1));
    await act(async () => release(mixedFeed));
    fireEvent.click(screen.getByRole("button", { name: "Open pet record and history" }));
    fireEvent.click(await screen.findByText("Local Offers for Mochi"));
    expect(await screen.findByText("No new picks for this pet right now.")).toBeTruthy();
    expect(screen.queryByText("Collar sale")).toBeNull();
  });

  it("opens Shopping Deals directly, displays CAD savings and keeps the filter when changing pets", async () => {
    const now = Date.now();
    const deal = {
      id: 8, kind: "deal", category: "supplies", title: "Treat dispenser", source_name: "PetMax Canada",
      value_label: "CA$6.39 · was CA$7.99", source_url: "https://shop.example.invalid/item",
      action_url: "https://shop.example.invalid/item", pet_types: ["cat"], pet_sizes: [], pet_breeds: [],
      description: "Check shipping.", verified_at: new Date(now - 60000).toISOString(),
      visible_until: new Date(now + 3600000).toISOString(), ends_at: new Date(now + 86400000).toISOString(),
    };
    const listings = [
      deal,
      { ...deal, id: 9, title: "Expired offer", visible_until: new Date(now - 1000).toISOString() },
      { ...deal, id: 10, title: "Play date", kind: "activity", category: "activity", starts_at: deal.ends_at },
      { ...deal, id: 11, title: "Multi-pack", source_name: "DealCanuck", value_label: "Buy one, get one free" },
    ];
    mocks.feed.mockResolvedValueOnce({ picks: [], offers: [], listings, preferences: { saved_keys: [], hidden_keys: [] } });
    openPage(<LocalOffers />, "?view=discover&category=products&pet_id=2");
    expect(await screen.findByText("Save CA$1.60")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Products" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Buy one, get one free")).toBeTruthy();
    expect(screen.getAllByText(/Price checked/)).toHaveLength(2);
    expect(screen.getByText(/Price check valid until/)).toBeTruthy();
    expect(screen.queryByText("Expired offer")).toBeNull();
    expect(screen.queryByText("Play date")).toBeNull();
    expect(screen.getByRole("link", { name: /View deal at PetMax Canada/ }).getAttribute("href")).toBe(deal.action_url);
    fireEvent.change(screen.getByRole("combobox", { name: /Change pet/ }), { target: { value: "1" } });
    await waitFor(() => expect(mocks.feed).toHaveBeenLastCalledWith(1, undefined));
    expect(screen.getByTestId("route").textContent).toBe("?view=discover&category=products&pet_id=1");
    fireEvent.click(screen.getByRole("button", { name: "For You" }));
    expect(screen.getByTestId("route").textContent).toBe("?pet_id=1");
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
      expect(screen.getByRole("link", { name: "Plan next grooming" }).getAttribute("href"))
        .toBe("/account/reports?pet_id=2&reminders=1&grooming=1");
      fireEvent.click(screen.getByRole("button", { name: /at a salon now/ }));
      expect((await screen.findByRole("combobox") as HTMLSelectElement).value).toBe("2");
      mocks.visit.mockResolvedValueOnce({ id: 44, status: "draft", pet_id: 2, pet_name: "Clover", visit_token: "fixture" });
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

  it.each([
    ["#grooming-visit-44", true],
    ["#grooming-history", true],
    ["", false],
  ])("keeps a visit link above the expanding summary without changing ordinary Care History (%s)", async (hash, first) => {
    openPage(<CareReports />, "?pet_id=2" + hash);
    const heading = await screen.findByText("Clover’s Care Summary");
    const section = document.querySelectorAll("#grooming-history");
    expect(section).toHaveLength(1);
    expect(Boolean(section[0].compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(first);
  });

  it("keeps the grooming section but drops a previous pet's visit when switching pets", async () => {
    openPage(<CareReports />, "?pet_id=2#grooming-visit-44");
    fireEvent.click(await screen.findByRole("button", { name: /Mochi/ }));
    expect(screen.getByTestId("route").textContent).toBe("?pet_id=1#grooming-history");
  });

  it("keeps same-name, same-breed labels stable after reordering or changing languages", () => {
    const pets = [
      { id: 12, name: "Maple", pet_type: "dog", breed: "Collie" },
      { id: 4, name: " Maple ", pet_type: "Dog", breed: "collie" },
      { id: 88, name: "Maple", pet_type: "dog", breed: "Pug" },
      { id: 3, name: "Maple", pet_type: "cat" },
      { id: 2, name: "Clover", pet_type: "cat" },
    ];
    const labels = () => pets.map(pet => petChoiceLabel(pet, [...pets].reverse(), uiText));
    try {
      setLanguage("zh");
      expect(labels()).toEqual(["Maple · 狗 #12", "Maple · 狗 #4", "Maple · 狗 · Pug", "Maple · 猫", "Clover"]);
      setLanguage("fr");
      expect(labels()).toEqual(["Maple · Chien #12", "Maple · Chien #4", "Maple · Chien · Pug", "Maple · Chat", "Clover"]);
    } finally {
      setLanguage("en");
    }
  });

  it("distinguishes same-name pets on a report, a stale link and a new QR without changing IDs", async () => {
    const saved = mocks.account.pets;
    mocks.account.pets = saved.map(pet => ({ ...pet, name: "Maple" }));
    try {
      await act(async () => { openPage(<CareReports />, "?pet_id=2&end_date=2024-02-29"); });
      expect(screen.getByRole("button", { name: "Maple · Cat" }).getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(screen.getByRole("button", { name: "Maple · Dog" }));
      expect(mocks.summary).toHaveBeenLastCalledWith(1, "2024-02-29");
      cleanup();
      await act(async () => { openPage(<CareReports />, "?pet_id=99"); });
      fireEvent.click(screen.getByRole("button", { name: "Maple · Cat" }));
      expect(mocks.summary).toHaveBeenLastCalledWith(2, null);
      cleanup();
      await act(async () => { openPage(<StoreQR />, "?pet_id=1"); });
      const chosen = screen.getByRole("option", { name: "Maple · Cat" }) as HTMLOptionElement;
      fireEvent.change(screen.getByRole("combobox"), { target: { value: chosen.value } });
      mocks.visit.mockResolvedValueOnce({ id: 44, status: "draft", pet_id: 2, pet_name: "Maple", visit_token: "fixture" });
      fireEvent.click(screen.getByText("Create Store QR Code"));
      expect(mocks.visit).toHaveBeenCalledWith({ pet_id: 2 });
      expect(await screen.findByAltText("Store visit QR code for Maple · Cat")).toBeTruthy();
    } finally {
      cleanup();
      mocks.account.pets = saved;
    }
  });

  it("blocks an unavailable QR target until a specific pet is chosen", async () => {
    openPage(<StoreQR />, "?pet_id=42");
    expect(screen.queryByText("Create Store QR Code")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("unavailable");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "2" } });
    mocks.visit.mockResolvedValueOnce({ id: 44, status: "draft", pet_id: 2, pet_name: "Clover", visit_token: "fixture" });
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
    await act(async () => complete({ id: 44, status: "draft", pet_id: 2, pet_name: "Clover", visit_token: "fixture" }));
    expect(screen.queryByText(/This code is linked/)).toBeNull();
    expect(screen.getByText("Create Store QR Code")).toBeTruthy();
  });
});
