import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimLocalOffer, recordLocalOfferReach } from "@/lib/api";
import LocalOffers from "./LocalOffers";

const fixture = vi.hoisted(() => ({
  account: { pets: [{ id: 4, name: "Maple", pet_type: "dog" }], fetchPets: vi.fn() },
  coupon: {
    id: 8, title: "Salon discount", partner_name: "Test salon", category: "grooming",
    pet_types: ["dog"], pet_breeds: [], pet_sizes: [], pet_life_stages: [], description: "Weekdays only",
    points_cost: 5, updated_at: "2026-12-01T12:00:00Z", discount_label: "$5 off",
  },
}));
vi.mock("@/components/account/accountStore", () => ({ useAccountStore: () => fixture.account }));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: () => "fixture" }));
vi.mock("@/lib/api", () => ({
  getMyOfferClaims: async () => ({ items: [], balance: 15 }),
  getDiscoveryFeed: async () => ({
    offers: [fixture.coupon], picks: [], listings: [], preferences: { saved_keys: [], hidden_keys: [] },
  }),
  claimLocalOffer: vi.fn().mockResolvedValue({ id: 9, offer_title: fixture.coupon.title }),
  recordLocalOfferReach: vi.fn().mockResolvedValue({ counted: false }),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

async function openCoupon() {
  const { container } = render(
    <MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}>
      <LocalOffers />
      <nav aria-label="Account navigation"><button>Account</button></nav>
    </MemoryRouter>
  );
  const trigger = await screen.findByRole("button", { name: "Claim · 5 pts" });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: fixture.coupon.title });
  return { container, dialog, trigger };
}

it("opens outside the account navigation, isolates background controls and restores focus on Escape", async () => {
  const { container, dialog, trigger } = await openCoupon();
  expect(container.contains(dialog)).toBe(false);
  expect(screen.queryByRole("button", { name: "Account" })).toBeNull();
  fireEvent.click(within(dialog).getByText("Claim · 5 points"));
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect(screen.getByRole("button", { name: "Account" })).toBeTruthy();
  expect(claimLocalOffer).not.toHaveBeenCalled();
});

it("only sends the reviewed cost and version after explicit confirmation", async () => {
  const { dialog } = await openCoupon();
  const modal = within(dialog);
  fireEvent.click(modal.getByText("Claim · 5 points"));
  fireEvent.click(modal.getByText("Not now"));
  expect(claimLocalOffer).not.toHaveBeenCalled();
  fireEvent.click(modal.getByText("Claim · 5 points"));
  fireEvent.click(modal.getByText("Confirm claim"));
  expect(await screen.findByText(/Salon discount saved/)).toBeTruthy();
  expect(claimLocalOffer).toHaveBeenCalledExactlyOnceWith(8, 4, 5, fixture.coupon.updated_at);
  expect(screen.queryByRole("dialog")).toBeNull();
});

describe("Partner coupon visibility", () => {
  const callbacks: Array<(entries: Partial<IntersectionObserverEntry>[]) => void> = [];
  beforeEach(async () => {
    callbacks.length = 0;
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        callbacks.push(callback);
      }
      observe() {}
      disconnect() {}
      takeRecords() { return []; }
    });
    render(<MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}><LocalOffers /></MemoryRouter>);
    await screen.findByRole("button", { name: "Claim · 5 pts" });
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const show = (ratio: number, ...more: number[]) => callbacks[callbacks.length - 1](
    [ratio, ...more].map(intersectionRatio => ({ isIntersecting: true, intersectionRatio })),
  );

  it("requires a full second in the foreground after returning to a hidden tab", () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    show(0.5);
    vi.advanceTimersByTime(750);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(2000);
    expect(recordLocalOfferReach).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    show(0.5);
    vi.advanceTimersByTime(999);
    expect(recordLocalOfferReach).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(recordLocalOfferReach).toHaveBeenCalledExactlyOnceWith(8, 4);
  });

  it("honours the last visibility change in a batch and resets after any dip below half", () => {
    show(0.8, 0.49);
    vi.advanceTimersByTime(1500);
    expect(recordLocalOfferReach).not.toHaveBeenCalled();
    show(0.6);
    vi.advanceTimersByTime(800);
    show(0.1, 0.75);
    vi.advanceTimersByTime(999);
    expect(recordLocalOfferReach).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    show(0.2, 1);
    vi.advanceTimersByTime(1500);
    expect(recordLocalOfferReach).toHaveBeenCalledExactlyOnceWith(8, 4);
  });

  it("does not count the page under a coupon dialog or a stale observer callback", () => {
    show(0.9);
    const stale = callbacks[callbacks.length - 1];
    vi.advanceTimersByTime(750);
    fireEvent.click(screen.getByRole("button", { name: "Claim · 5 pts" }));
    stale([{ isIntersecting: true, intersectionRatio: 1 }]);
    vi.advanceTimersByTime(1500);
    expect(recordLocalOfferReach).not.toHaveBeenCalled();
  });
});
