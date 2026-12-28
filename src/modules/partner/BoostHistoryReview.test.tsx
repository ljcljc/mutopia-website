import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import GroomerPromotionsPage from "@/modules/groomer/pages/GroomerPromotionsPage";
import PartnerWorkspace from "./PartnerWorkspace";

const load = vi.hoisted(() => vi.fn());
const sources = vi.hoisted(() => vi.fn());
const submit = vi.hoisted(() => vi.fn());
const profile = vi.hoisted(() => vi.fn());
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: () => "fixture-account" }));
vi.mock("@/components/auth/LoginModal", () => ({ LoginModal: () => null }));
vi.mock("@/lib/api", () => ({
  buildImageUrl: (url: string) => url,
  getMyPartnerProfile: profile,
  getPartnerBoostBalance: load,
  getBoostCreditSources: sources,
  getPartnerOffers: async () => ({ items: [], boost_balance: 42 }),
  getRewardReviews: async () => ({ items: [], has_more: false }),
  submitRewardReview: submit,
}));
vi.mock("@/components/layout/AccountContentContainer", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("./PartnerReferralProgress", () => ({ default: () => null }));
vi.mock("./PartnerBoostPurchasePanel", () => ({ default: () => null }));
vi.mock("./OfferAudienceFields", () => ({ default: () => null }));

const entry = (id: number) => ({
  id, credits_delta: id === 1 ? -1 : 5, description: "Credit row " + id,
  event_type: "service", created_at: "2026-12-25T10:30:00Z",
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it.each(["salon", "independent_groomer"])("%s can review the 51st loaded credit entry without losing a draft", async type => {
  profile.mockResolvedValue({ id: 9, partner_type: type, business_name: "Fixture", address: "", contact_email: "" });
  load.mockResolvedValueOnce({
    balance: 42, items: Array.from({ length: 50 }, (_, n) => entry(51 - n)),
    has_more: true, next_before_id: 2,
  }).mockResolvedValueOnce({ items: [entry(1)], balance: 999, has_more: false, next_before_id: null });
  submit.mockResolvedValue({ item: { id: 23 }, created: true });
  render(<MemoryRouter initialEntries={["/partner/workspace?tab=credits"]}>
    {type === "salon" ? <PartnerWorkspace /> : <GroomerPromotionsPage />}
  </MemoryRouter>);
  sources.mockResolvedValue({ status: "verified", balance: 42, earned: 40, purchased: 2 });
  fireEvent.click(await screen.findByText("Where did my credits come from?"));
  expect((await screen.findByText("Earned through activity")).parentElement?.textContent).toContain("40");
  expect(sources).toHaveBeenCalledExactlyOnceWith(9);
  fireEvent.click(await screen.findByText("Need help with Boost Credits?"));
  fireEvent.click(await screen.findByText("Request a review"));
  fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: "amount" } });
  const note = "Please check the older activity";
  fireEvent.change(screen.getByLabelText(/What should we check/), { target: { value: note } });
  const select = () => screen.getByLabelText(/Which recent transaction/) as HTMLSelectElement;
  expect(select().options).toHaveLength(51); // First 50 rows and the placeholder.
  fireEvent.click(screen.getByText("Load older activity"));
  await screen.findByText("250 added · 1 used");
  expect(load).toHaveBeenLastCalledWith(2);
  expect(select().options).toHaveLength(52);
  fireEvent.change(select(), { target: { value: "1" } });
  fireEvent.click(screen.getByText("Added"));
  expect(select().value).toBe("1");
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Send request"));
  await screen.findByText(/Request #23 sent/);
  expect(submit).toHaveBeenCalledExactlyOnceWith("boost", expect.objectContaining({
    reason: "amount", entry_id: 1, details: note,
  }));
});
