import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import GroomerPromotionsPage from "@/modules/groomer/pages/GroomerPromotionsPage";
import PartnerWorkspace from "./PartnerWorkspace";

const load = vi.hoisted(() => vi.fn());
const sources = vi.hoisted(() => vi.fn());
const submit = vi.hoisted(() => vi.fn());
const listOffers = vi.hoisted(() => vi.fn(async () => ({ items: [], boost_balance: 42 })));
const profile = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({
  userInfo: { id: "one" } as { id: string } | null,
  isResolvingUserInfo: false,
}));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (select: (value: typeof session) => unknown) => select(session),
}));
vi.mock("@/components/auth/LoginModal", () => ({ LoginModal: () => null }));
vi.mock("@/lib/api", () => ({
  buildImageUrl: (url: string) => url,
  getMyPartnerProfile: profile,
  getPartnerBoostBalance: load,
  getBoostCreditSources: sources,
  getPartnerOffers: listOffers,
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
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  session.userInfo = { id: "one" };
  session.isResolvingUserInfo = false;
});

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

const promotions = () => <MemoryRouter><GroomerPromotionsPage /></MemoryRouter>;
const groomer = (id: number) => ({
  id, partner_type: "independent_groomer", business_name: "Shop " + id, address: "", contact_email: "",
});
const credits = (id: number) => ({ balance: id, items: [entry(id)], has_more: false });

it.each(["credits", "profile", "offers"] as const)("keeps promotion forms closed when the initial %s request fails and lets the groomer retry", async (step) => {
  profile.mockResolvedValue(groomer(10));
  load.mockResolvedValue(credits(10));
  const requests = { credits: load, profile, offers: listOffers };
  requests[step].mockRejectedValueOnce(new Error("Connection interrupted"));
  render(promotions());
  await screen.findByText("Connection interrupted");
  expect(screen.queryByLabelText("Public business name")).toBeNull();
  expect(screen.queryByLabelText("Offer title")).toBeNull();
  expect(screen.queryByText("Your published offers will appear here.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByDisplayValue("Shop 10");
  await screen.findByText("Credit row 10");
  expect(screen.getByLabelText("Offer title")).toBeTruthy();
  expect(screen.queryByText("Connection interrupted")).toBeNull();
});

it("keeps the current groomer's offer draft when a later refresh fails", async () => {
  profile.mockResolvedValue(groomer(10));
  load.mockResolvedValueOnce(credits(10)).mockRejectedValueOnce(new Error("Connection interrupted"));
  render(promotions());
  await screen.findByDisplayValue("Shop 10");
  fireEvent.change(screen.getByLabelText("Offer title"), { target: { value: "Spring grooming" } });
  fireEvent.click(screen.getByRole("button", { name: "Refresh partner tools" }));
  await screen.findByText("Connection interrupted");
  expect(screen.getByDisplayValue("Spring grooming")).toBeTruthy();
  expect(screen.getByDisplayValue("Shop 10")).toBeTruthy();
});

it("drops the previous groomer's draft, profile and credit activity when switching accounts", async () => {
  profile.mockResolvedValueOnce(groomer(10)).mockResolvedValueOnce(groomer(20));
  load.mockResolvedValueOnce(credits(10)).mockResolvedValueOnce(credits(20));
  const view = render(promotions());
  await screen.findByDisplayValue("Shop 10");
  await screen.findByText("Credit row 10");
  fireEvent.change(screen.getByLabelText("Offer title"), { target: { value: "Draft A" } });
  session.userInfo = { id: "two" };
  view.rerender(promotions());
  expect(screen.queryByDisplayValue("Draft A")).toBeNull();
  expect(screen.queryByDisplayValue("Shop 10")).toBeNull();
  expect(screen.queryByText("Credit row 10")).toBeNull();
  await screen.findByDisplayValue("Shop 20");
  await screen.findByText("Credit row 20");
  expect((screen.getByLabelText("Offer title") as HTMLInputElement).value).toBe("");
});

it("does not provision or display a groomer account during sign-in checks or after sign-out", () => {
  session.isResolvingUserInfo = true;
  const view = render(promotions());
  expect(load).not.toHaveBeenCalled();
  session.isResolvingUserInfo = false;
  session.userInfo = null;
  view.rerender(promotions());
  expect(load).not.toHaveBeenCalled();
  expect(profile).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Offer title")).toBeNull();
});

it("does not follow a late balance response with profile requests in a different account", async () => {
  let finish!: (value: ReturnType<typeof credits>) => void;
  load.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(credits(20));
  profile.mockResolvedValue(groomer(20));
  const view = render(promotions());
  session.userInfo = { id: "two" };
  view.rerender(promotions());
  await screen.findByDisplayValue("Shop 20");
  await act(async () => { finish(credits(10)); });
  expect(profile).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Credit row 10")).toBeNull();
  expect(screen.getByText("Credit row 20")).toBeTruthy();
});
