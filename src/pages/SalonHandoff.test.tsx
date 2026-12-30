import { HttpError } from "@/lib/http";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SalonReport } from "@/modules/partner/SalonReport";
import StoreVisitComplete from "./StoreVisitComplete";

const { getVisit, sendInvite, getProfile, claim, retryAnalysis, auth } = vi.hoisted(() => ({
  getVisit: vi.fn(), sendInvite: vi.fn(), getProfile: vi.fn(), claim: vi.fn(), retryAnalysis: vi.fn(),
  auth: { userInfo: null as { id: number } | null },
}));
vi.mock("@/lib/api", () => ({
  getStoreVisit: getVisit, sendStoreVisitPartnerInvite: sendInvite, buildImageUrl: (url: string) => url,
  getMyPartnerProfile: getProfile, claimStoreVisitAsPartner: claim, retryStoreVisitAnalysis: retryAnalysis,
}));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: Object.assign(() => auth.userInfo, { getState: () => auth }),
}));
vi.mock("@/components/common", () => ({ OrangeButton: () => null }));

function Path() {
  const location = useLocation();
  return <output>{location.pathname + location.search}</output>;
}
function open(search = "?token=fixture") {
  render(<MemoryRouter initialEntries={["/grooming/check-in/complete" + search]}><StoreVisitComplete /><Path /></MemoryRouter>);
}
const report = {
  id: 42, pet_id: 6, partner_claimed: false, status: "submitted", pet_name: "Clover", store_name: "Fixture Salon", store_email: "test@example.invalid",
  analysis_status: "succeeded", analysis_summary: "Brushing complete.", analysis_results: {},
};
const profile = { id: 77, partner_type: "salon", business_name: "Fixture Salon", contact_email: "TEST@example.invalid", address: "" };
afterEach(() => { cleanup(); auth.userInfo = null; vi.useRealTimers(); vi.restoreAllMocks(); vi.resetAllMocks(); });

describe("QR handoff", () => {
  it("never confirms delivery for a missing link", () => {
    open("");
    expect(screen.getByText("Report unavailable")).toBeTruthy();
    expect(getVisit).not.toHaveBeenCalled();
    expect(screen.queryByText("Grooming report submitted")).toBeNull();
  });
  it("does not show success for a draft or an expired link", async () => {
    getVisit.mockResolvedValueOnce({ ...report, status: "draft" });
    open();
    expect((await screen.findByText("Continue grooming check")).getAttribute("href")).toBe("/grooming/check-in?token=fixture");
    expect(screen.queryByText("Grooming report submitted")).toBeNull();
    cleanup();
    getVisit.mockRejectedValueOnce(new Error("Expired"));
    open();
    await screen.findByText("Report unavailable");
    expect(screen.queryByText("Grooming report submitted")).toBeNull();
  });
  it("puts setup before the AI summary and passes the visit through", async () => {
    getVisit.mockResolvedValueOnce(report);
    open();
    const register = await screen.findByText("Register or sign in to link this report");
    expect(register.compareDocumentPosition(screen.getByText(report.analysis_summary)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(register);
    await screen.findByText("/partner/setup?partner_type=salon&store_visit_token=fixture");
    expect(sendInvite).not.toHaveBeenCalled();
  });
  it("lets staff send a single invitation while generation is pending", async () => {
    getVisit.mockResolvedValueOnce({ ...report, analysis_status: "running", analysis_summary: "" });
    sendInvite.mockResolvedValueOnce({ sent: true, email: report.store_email });
    open();
    fireEvent.click(await screen.findByText("Email the salon owner"));
    const sent = await screen.findByText("Link sent");
    expect(sent.hasAttribute("disabled")).toBe(true);
    expect(sendInvite).toHaveBeenCalledTimes(1);
    expect(sendInvite).toHaveBeenCalledWith("fixture");
  });
  it("opens the specific report for a linked salon without forwarding a QR secret", async () => {
    getVisit.mockResolvedValueOnce({ ...report, partner_claimed: true });
    open();
    expect((await screen.findByText("Open salon report")).getAttribute("href")).toBe("/partner/workspace?tab=visits&visit_id=42");
    expect(screen.queryByText("Email the salon owner")).toBeNull();
  });
  it("refreshes a completed summary when the owner links from another device", async () => {
    getVisit.mockResolvedValueOnce(report).mockResolvedValueOnce({
      ...report, partner_claimed: true, store_name: "Updated Salon",
    });
    open();
    await screen.findByText("Email the salon owner");
    fireEvent.focus(window);
    await screen.findByText("Open salon report");
    expect(screen.getByText(/Updated Salon/)).toBeTruthy();
    expect(screen.queryByText("Email the salon owner")).toBeNull();
    expect(sendInvite).not.toHaveBeenCalled();
  });
  it("recovers the first read on reconnect without another submission", async () => {
    getVisit.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(report);
    open();
    await screen.findByText("Report unavailable");
    fireEvent(window, new Event("online"));
    await screen.findByText(report.analysis_summary);
    expect(getVisit).toHaveBeenCalledTimes(2);
    expect(retryAnalysis).not.toHaveBeenCalled();
  });
  it.each([
    { id: 43 }, { pet_id: 7 }, { visit_token: "other" }, { status: "draft" },
    { store_email: 1 }, { partner_claimed: undefined },
  ])("blocks an inconsistent receipt on reconnect and allows rechecking the original %j", async change => {
    getVisit.mockResolvedValueOnce(report)
      .mockResolvedValueOnce({ ...report, ...change, analysis_summary: "Unverified summary" })
      .mockResolvedValueOnce({ ...report, visit_token: "fixture" });
    open();
    await screen.findByText(report.analysis_summary);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(screen.queryByText("Unverified summary")).toBeNull();
    expect(screen.queryByText("Email the salon owner")).toBeNull();
    expect(screen.queryByText("Continue grooming check")).toBeNull();
    expect(screen.queryByText("Register or sign in to link this report")).toBeNull();
    fireEvent.click(screen.getByText("Check again"));
    await screen.findByText(report.analysis_summary);
    expect(sendInvite).not.toHaveBeenCalled();
    expect(claim).not.toHaveBeenCalled();
  });
  it("does not reopen linking when a later refresh loses the confirmed claim", async () => {
    const linked = { ...report, partner_claimed: true };
    getVisit.mockResolvedValueOnce(linked).mockResolvedValueOnce(report).mockResolvedValueOnce(linked);
    open();
    await screen.findByText("Open salon report");
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(screen.queryByText("Email the salon owner")).toBeNull();
    fireEvent.click(screen.getByText("Check again"));
    await screen.findByText("Open salon report");
  });
  it.each([
    { store_email: "corrected@fixture.invalid" }, { store_name: "Other Salon" }, { store_address: "Other branch" },
  ])("requires a new confirmation after salon details change during profile lookup %j", async change => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValueOnce(report).mockResolvedValueOnce({ ...report, ...change });
    let finish!: (value: unknown) => void;
    getProfile.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(profile);
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await act(async () => { finish(profile); });
    expect(claim).not.toHaveBeenCalled();
    expect(screen.queryByText(/partner\/setup/)).toBeNull();
    fireEvent.click(screen.getByText("Link to my salon"));
    await screen.findByText("/partner/setup?partner_type=salon&store_visit_token=fixture");
    expect(claim).not.toHaveBeenCalled();
  });
  it("preserves an in-flight confirmation on an AI-only refresh and never undoes the new claim", async () => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValueOnce(report)
      .mockResolvedValueOnce({ ...report, analysis_summary: "Updated summary" })
      .mockResolvedValueOnce(report)
      .mockResolvedValueOnce({ ...report, partner_claimed: true });
    let finish!: (value: unknown) => void;
    getProfile.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    claim.mockResolvedValueOnce({ ok: true, partner: profile });
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    fireEvent.focus(window);
    await screen.findByText("Updated summary");
    await act(async () => { finish(profile); });
    expect(screen.getByText("Open salon report")).toBeTruthy();
    fireEvent.click(screen.getByText("Refresh report"));
    await screen.findByText("Report unavailable");
    expect(screen.queryByText("Link to my salon")).toBeNull();
    fireEvent.click(screen.getByText("Check again"));
    await screen.findByText("Open salon report");
    expect(claim).toHaveBeenCalledTimes(1);
  });
  it("does not accept a different pet on retry after a mismatched read", async () => {
    const wrongPet = { ...report, pet_id: 7, analysis_summary: "Other pet" };
    getVisit.mockResolvedValueOnce(report).mockResolvedValueOnce(wrongPet)
      .mockResolvedValueOnce(wrongPet).mockResolvedValueOnce(report);
    open();
    fireEvent.click(await screen.findByText("Refresh report"));
    fireEvent.click(await screen.findByText("Check again"));
    fireEvent.click(await screen.findByText("Check again"));
    await screen.findByText(report.analysis_summary);
    expect(getVisit).toHaveBeenCalledTimes(4);
  });
  it("keeps the last receipt offline, then clears it if its QR link has expired", async () => {
    getVisit.mockResolvedValueOnce(report)
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new HttpError("Expired", 404, ""));
    open();
    fireEvent.click(await screen.findByText("Refresh report"));
    await screen.findByText(/last saved report/i);
    expect(screen.getByText(report.analysis_summary)).toBeTruthy();
    fireEvent.click(screen.getByText("Refresh report"));
    await screen.findByText("Report unavailable");
    expect(screen.queryByText(report.analysis_summary)).toBeNull();
    expect(screen.queryByText("Email the salon owner")).toBeNull();
    fireEvent.focus(window);
    expect(getVisit).toHaveBeenCalledTimes(3);
  });
  it("pauses background checks and never overlaps automatic refreshes", async () => {
    vi.useFakeTimers();
    let finish!: (report: unknown) => void;
    const delayed = new Promise(resolve => { finish = resolve; });
    getVisit.mockResolvedValueOnce({ ...report, analysis_status: "pending" }).mockReturnValueOnce(delayed);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    open();
    await act(async () => {});
    hidden.mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(getVisit).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    fireEvent.focus(window);
    await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
    expect(getVisit).toHaveBeenCalledTimes(2);
    await act(async () => { finish(report); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(screen.getByText(report.analysis_summary)).toBeTruthy();
    expect(getVisit).toHaveBeenCalledTimes(2);
  });
  it("checks the linked salon instead of sending a second invitation after a conflict", async () => {
    getVisit.mockResolvedValueOnce(report).mockResolvedValueOnce({ ...report, partner_claimed: true });
    sendInvite.mockRejectedValueOnce(new HttpError("Already linked", 409, ""));
    open();
    fireEvent.click(await screen.findByText("Email the salon owner"));
    await screen.findByText("Salon account linked");
    expect(sendInvite).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Link sent")).toBeNull();
  });
  it.each([
    [429, "salon_invite_cooldown", /wait one minute/i, false],
    [429, "salon_invite_limit", /limit of three/i, true],
    [503, "salon_invite_unavailable", /invitations are unavailable/i, false],
    [503, "salon_invite_unconfirmed", /link is inactive/i, false],
    [503, "salon_invite_rejected", /declined this invitation/i, false],
    [400, "", /check the salon email address/i, false],
    [409, "", /no longer available/i, false],
    [502, "", /couldn’t confirm this invitation/i, false],
    [0, "", /couldn’t confirm this invitation/i, false],
  ] as const)("guides the salon after %s %s without exposing server messages", async (status, code, guidance, exhausted) => {
    getVisit.mockResolvedValue(report);
    sendInvite.mockRejectedValueOnce(new HttpError("internal fixture detail", status, "", { code }));
    open();
    fireEvent.click(await screen.findByText("Email the salon owner"));
    await screen.findByText(guidance);
    expect(screen.queryByText(/internal fixture/)).toBeNull();
    expect(screen.queryByText("Link sent")).toBeNull();
    expect((screen.getByText("Email the salon owner") as HTMLButtonElement).disabled).toBe(exhausted);
    expect(sendInvite).toHaveBeenCalledTimes(1);
  });
  it("does not confirm an email acknowledgement for another recipient", async () => {
    getVisit.mockResolvedValue(report);
    sendInvite.mockResolvedValueOnce({ sent: true, email: "other@example.invalid" });
    open();
    fireEvent.click(await screen.findByText("Email the salon owner"));
    await screen.findByText(/could not confirm delivery/i);
    expect(screen.queryByText("Link sent")).toBeNull();
    expect(screen.queryByText(/other@example/)).toBeNull();
  });
  it("never confirms an unacknowledged email", async () => {
    getVisit.mockResolvedValueOnce(report);
    sendInvite.mockResolvedValueOnce({ sent: false, email: report.store_email });
    open();
    fireEvent.click(await screen.findByText("Email the salon owner"));
    await screen.findByText(/could not confirm/i);
    expect(screen.queryByText("Link sent")).toBeNull();
  });
  it("routes a signed-in owner with no partner profile to setup", async () => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValueOnce(report);
    getProfile.mockRejectedValueOnce(new HttpError("No profile", 404, ""));
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    await screen.findByText("/partner/setup?partner_type=salon&store_visit_token=fixture");
    expect(claim).not.toHaveBeenCalled();
  });
  it.each([
    { business_name: "Other Salon" }, { contact_email: "other@example.invalid" }, { address: "Another branch" },
  ])("reviews the salon before linking a mismatched receipt %o", async (diff) => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValueOnce({ ...report, store_address: "Main branch" });
    getProfile.mockResolvedValueOnce({ ...profile, address: "Main branch", ...diff });
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    await screen.findByText("/partner/setup?partner_type=salon&store_visit_token=fixture");
    expect(claim).not.toHaveBeenCalled();
    expect(sendInvite).not.toHaveBeenCalled();
  });
  it("does not confirm an unrelated salon in the claim response", async () => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValue(report);
    getProfile.mockResolvedValueOnce(profile);
    claim.mockResolvedValueOnce({ ok: true, partner: { ...profile, id: 80 } });
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    await screen.findByText(/couldn’t confirm the link/i);
    expect(screen.queryByText("Salon account linked")).toBeNull();
    expect(claim).toHaveBeenCalledTimes(1);
  });
  it("does not send an expired claim to setup as a missing salon profile", async () => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValueOnce(report).mockRejectedValueOnce(new HttpError("Expired", 404, ""));
    getProfile.mockResolvedValueOnce(profile);
    claim.mockRejectedValueOnce(new HttpError("Expired", 404, ""));
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    await screen.findByText("Report unavailable");
    expect(screen.queryByText(/partner\/setup/)).toBeNull();
  });
  it("does not claim with a different account after a delayed profile lookup", async () => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValueOnce(report);
    let finish!: (profile: unknown) => void;
    getProfile.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    auth.userInfo = { id: 4 };
    await act(async () => { finish({ partner_type: "salon" }); });
    expect(claim).not.toHaveBeenCalled();
    expect(screen.queryByText(/partner\/setup/)).toBeNull();
  });
  it("reconciles an AI retry with a lost response without repeating the request", async () => {
    getVisit.mockResolvedValueOnce({ ...report, analysis_status: "failed" }).mockResolvedValueOnce(report);
    retryAnalysis.mockRejectedValueOnce(new Error("network"));
    open();
    fireEvent.click(await screen.findByText("Retry AI summary"));
    await screen.findByText(report.analysis_summary);
    expect(retryAnalysis).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Retry AI summary")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("keeps an acknowledged salon claim when an earlier refresh completes late", async () => {
    auth.userInfo = { id: 3 };
    let finish!: (report: unknown) => void;
    getVisit.mockResolvedValueOnce(report).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    getProfile.mockResolvedValueOnce(profile);
    claim.mockResolvedValueOnce({ ok: true, partner: { ...profile, business_name: "Confirmed Salon" } });
    open();
    fireEvent.click(await screen.findByText("Refresh report"));
    const signal = getVisit.mock.calls[1][1];
    fireEvent.click(screen.getByText("Link to my salon"));
    await screen.findByText("Open salon report");
    expect(signal.aborted).toBe(true);
    await act(async () => { finish(report); });
    expect(screen.getByText(/Confirmed Salon/)).toBeTruthy();
    expect(screen.queryByText("Email the salon owner")).toBeNull();
    expect(claim).toHaveBeenCalledTimes(1);
  });
  it("cancels pending reads and ignores a profile lookup when the receipt is closed", async () => {
    auth.userInfo = { id: 3 };
    let finish!: (profile: unknown) => void;
    getVisit.mockResolvedValueOnce(report).mockReturnValueOnce(new Promise(() => {}));
    getProfile.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    fireEvent.focus(window);
    const signal = getVisit.mock.calls[1][1];
    cleanup();
    expect(signal.aborted).toBe(true);
    await act(async () => { finish({ partner_type: "salon" }); });
    expect(claim).not.toHaveBeenCalled();
  });
  it("keeps a non-salon partner on the receipt with the staff option", async () => {
    auth.userInfo = { id: 3 };
    getVisit.mockResolvedValueOnce(report);
    getProfile.mockResolvedValueOnce({ partner_type: "daycare" });
    open();
    fireEvent.click(await screen.findByText("Link to my salon"));
    await screen.findByText(/registered for another service/);
    expect(screen.getByText("Email the salon owner")).toBeTruthy();
    expect(claim).not.toHaveBeenCalled();
    expect(screen.queryByText(/partner\/setup/)).toBeNull();
  });
  it("does not label an incomplete area as clear when the overall report is ready", async () => {
    getVisit.mockResolvedValueOnce({
      ...report,
      analysis_results: {
        ear: { status: "attention_needed", description: "Ear note" },
        eye: { status: "failed", description: "Unfinished check" },
      },
    });
    open();
    await screen.findByText("Ear note");
    expect(screen.queryByText("Unfinished check")).toBeNull();
    expect(screen.queryByText(/No concern flagged/)).toBeNull();
  });
  it("shows saved observations on the handoff even if the AI service is unavailable", async () => {
    getVisit.mockResolvedValueOnce({
      ...report, analysis_status: "failed", overall_note: "Short trim", photos: [],
      observations: { observation_tags: ["unusually_restless", "severe_scratching"] },
    });
    open();
    await screen.findByText("Grooming report submitted");
    expect(screen.getByText("Short trim")).toBeVisible();
    expect(screen.getByText("Unusually Restless")).toBeVisible();
    expect(screen.getByText("Severe scratching")).toBeVisible();
    expect(screen.getByText("Keep this visit for your salon")).toBeVisible();
    expect(screen.queryByText(report.analysis_summary)).toBeNull();
  });
  it("keeps both notes, AI observations, and every photo with its caption", () => {
    const visit = {
      ...report, visit_date: "2026-12-24", observations: { observation_tags: ["chewing_on_self"] }, overall_professional_impression: "grade_a",
      overall_note: "Coat brushed", handover_note: "Check the ears", analysis_results: { skin: { status: "clear", description: "Smooth coat" } },
      photos: Array.from({ length: 8 }, (_, i) => ({ area: "coat_skin", description: "Photo " + i, url: "/test/" + i })),
    };
    const pet = { id: 1, name: "Clover", birthday: null, gender: "", pet_type: "dog", breed: "", weight_value: null, weight_unit: "", medical_history: null, visits: [visit] };
    render(<SalonReport customer={{ owner_id: 7, owner_name: "Test", owner_email: "test@example.invalid", pets: [pet] }} pet={pet} visit={visit} />);
    expect(screen.getAllByRole("img")).toHaveLength(8);
    for (const note of ["Grade A · Optimal", "Chewing on self", "Coat brushed", "Check the ears", /Smooth coat/, /Photo 7/]) expect(screen.getByText(note)).toBeTruthy();
  });
});
