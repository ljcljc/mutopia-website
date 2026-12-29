import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import GroomerPromotionsPage from "@/modules/groomer/pages/GroomerPromotionsPage";
import PartnerWorkspace from "./PartnerWorkspace";

const api = vi.hoisted(() => ({
  getMyPartnerProfile: vi.fn(), getPartnerOffers: vi.fn(),
  uploadPartnerOfferImage: vi.fn(), changePartnerOfferStatus: vi.fn(), updatePartnerOffer: vi.fn(),
  getPartnerBoostBalance: async () => ({ balance: 4, items: [] }),
}));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: () => "fixture-account" }));
vi.mock("@/components/auth/LoginModal", () => ({ LoginModal: () => null }));
vi.mock("@/lib/api", () => api);
vi.mock("@/components/layout/AccountContentContainer", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("./PartnerReferralProgress", () => ({ default: () => null }));
vi.mock("./PartnerBoostPurchasePanel", () => ({ default: () => null }));
vi.mock("./OfferAudienceFields", () => ({ default: () => null }));

const offer = {
  id: 42, title: "Winter", discount_label: "10% off", status: "live", updated_at: "2026-12-28T10:11:12.123456+00:00",
  description: "", category: "grooming", region: "", pet_types: [], pet_sizes: [], pet_breeds: [],
  pet_life_stages: [], points_cost: 0, starts_at: null, ends_at: null, promoted: false, metrics: null,
};

afterEach(() => { cleanup(); vi.resetAllMocks(); });

it.each(["salon", "independent_groomer"])("%s keeps the original draft version after a list change", async type => {
  api.getMyPartnerProfile.mockResolvedValue({ id: 9, partner_type: type, business_name: "Fixture", address: "", contact_email: "" });
  api.getPartnerOffers.mockResolvedValue({ items: [offer], boost_balance: 4 });
  api.changePartnerOfferStatus.mockResolvedValue({ ...offer, status: "paused", updated_at: "2026-12-28T11:00:00+00:00" });
  api.updatePartnerOffer.mockRejectedValue(new Error("This offer changed. Refresh the page and reopen the offer before trying again."));
  render(<MemoryRouter initialEntries={["/partner/workspace?tab=offers"]}>
    {type === "salon" ? <PartnerWorkspace /> : <GroomerPromotionsPage />}
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }, { timeout: 7000 }));
  fireEvent.change(screen.getByDisplayValue("Winter"), { target: { value: "My draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  await screen.findByRole("button", { name: "Resume" });
  expect(api.changePartnerOfferStatus).toHaveBeenCalledExactlyOnceWith(offer, "paused");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Refresh");
  expect(api.updatePartnerOffer).toHaveBeenCalledExactlyOnceWith(
    { id: offer.id, updated_at: offer.updated_at }, expect.objectContaining({ title: "My draft" }),
  );
  expect(screen.getByDisplayValue("My draft")).toBeTruthy();
});

it.each(["salon", "independent_groomer"])("%s retains the draft on an image conflict", async type => {
  api.getMyPartnerProfile.mockResolvedValue({ id: 9, partner_type: type, business_name: "Fixture", address: "", contact_email: "" });
  api.getPartnerOffers.mockResolvedValue({ items: [offer], boost_balance: 4 });
  api.uploadPartnerOfferImage.mockRejectedValue(new Error("This offer changed. Refresh the page and reopen the offer before trying again."));
  render(<MemoryRouter initialEntries={["/partner/workspace?tab=offers"]}>
    {type === "salon" ? <PartnerWorkspace /> : <GroomerPromotionsPage />}
  </MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }, { timeout: 7000 }));
  fireEvent.change(screen.getByDisplayValue("Winter"), { target: { value: "Keep this draft" } });
  const input = screen.getByLabelText("Upload image");
  const file = new File(["fixture"], "new.png", { type: "image/png" });
  fireEvent.change(input, { target: { files: [file] } });
  expect((await screen.findByRole("alert")).textContent).toContain("Refresh");
  expect(api.uploadPartnerOfferImage).toHaveBeenCalledExactlyOnceWith(offer, file);
  expect(screen.getByDisplayValue("Keep this draft")).toBeTruthy();
});
