import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SalonReport } from "@/modules/partner/SalonReport";
import StoreVisitComplete from "./StoreVisitComplete";

const { getVisit, sendInvite } = vi.hoisted(() => ({ getVisit: vi.fn(), sendInvite: vi.fn() }));
vi.mock("@/lib/api", () => ({
  getStoreVisit: getVisit, sendStoreVisitPartnerInvite: sendInvite, buildImageUrl: (url: string) => url,
}));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: () => null }));
vi.mock("@/components/common", () => ({ OrangeButton: () => null }));

function Path() {
  const location = useLocation();
  return <output>{location.pathname + location.search}</output>;
}
function open(search = "?token=fixture") {
  render(<MemoryRouter initialEntries={["/grooming/check-in/complete" + search]}><StoreVisitComplete /><Path /></MemoryRouter>);
}
const report = {
  id: 42, status: "submitted", pet_name: "Clover", store_name: "Fixture Salon", store_email: "test@example.invalid",
  analysis_status: "succeeded", analysis_summary: "Brushing complete.", analysis_results: {},
};
afterEach(() => { cleanup(); vi.resetAllMocks(); });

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
    sendInvite.mockResolvedValueOnce({ email: report.store_email });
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
  it("keeps both notes, AI observations, and every photo with its caption", () => {
    const visit = {
      ...report, visit_date: "2026-12-24", observations: {}, overall_professional_impression: "grade_a",
      overall_note: "Coat brushed", handover_note: "Check the ears", analysis_results: { skin: { status: "clear", description: "Smooth coat" } },
      photos: Array.from({ length: 8 }, (_, i) => ({ area: "coat_skin", description: "Photo " + i, url: "/test/" + i })),
    };
    const pet = { id: 1, name: "Clover", birthday: null, gender: "", pet_type: "dog", breed: "", weight_value: null, weight_unit: "", medical_history: null, visits: [visit] };
    render(<SalonReport customer={{ owner_id: 7, owner_name: "Test", owner_email: "test@example.invalid", pets: [pet] }} pet={pet} visit={visit} />);
    expect(screen.getAllByRole("img")).toHaveLength(8);
    for (const note of ["Coat brushed", "Check the ears", /Smooth coat/, /Photo 7/]) expect(screen.getByText(note)).toBeTruthy();
  });
});
