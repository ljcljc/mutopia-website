import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimLocalOffer, recordLocalOfferReach } from "@/lib/api";
import LocalOffers from "./LocalOffers";

const fixture = vi.hoisted(() => ({
  account: { pets: [{ id: 4, name: "Maple", pet_type: "dog" }], fetchPets: vi.fn() },
  wallet: vi.fn().mockResolvedValue({items:[],balance:15}),
  coupon: {
    id: 8, promoted: false, title: "Salon discount", partner_name: "Test salon", category: "grooming",
    pet_types: ["dog"], pet_breeds: [], pet_sizes: [], pet_life_stages: [], description: "Weekdays only",
    points_cost: 5, updated_at: "2026-12-01T12:00:00Z", discount_label: "$5 off",
  },
}));
vi.mock("@/components/account/accountStore", () => ({ useAccountStore: () => fixture.account }));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: () => "fixture" }));
vi.mock("@/lib/api", () => ({
  getMyOfferClaims: fixture.wallet,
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
    expect(recordLocalOfferReach).toHaveBeenCalledExactlyOnceWith(8, 4, fixture.coupon.updated_at, false);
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
    expect(recordLocalOfferReach).toHaveBeenCalledExactlyOnceWith(8, 4, fixture.coupon.updated_at, false);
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

const walletEntry = {
  id: 77, offer_id: 3, partner_name: "Fixture shop", offer_title: "Earlier reward",
  description: "Test only", discount_label: "$5 off", claim_code: "EXAMPLE",
  pet_id: null, points_charged: 5, status: "active", claimed_at: "2026-04-11T12:00:00Z",
  expires_at: "2099-12-01T12:00:00Z", redeemed_at: null,
};
const walletStart = { items: [walletEntry], balance: 10, has_more: true, page_version: "first" };
function openWallet(){
  render(<MemoryRouter initialEntries={["/?view=coupons"]}><LocalOffers /></MemoryRouter>);
}

it.each(["409","legacy overlap","missing version","version changed","empty later page"])(
  "shows a fresh first page and balance after a wallet change (%s)", async kind => {
    const legacy = kind.startsWith("legacy");
    fixture.wallet.mockResolvedValueOnce({...walletStart,page_version:legacy ? undefined : "first"});
    if(kind==="409")fixture.wallet.mockRejectedValueOnce({status:409});
    else fixture.wallet.mockResolvedValueOnce({
      items: kind==="empty later page" ? [] : [{...walletEntry,id:legacy?77:79,offer_title:"Stale result"}],
      balance: 10, has_more:false, page_version: kind==="version changed" ? "other" : legacy||kind==="missing version"?undefined:"first",
    });
    fixture.wallet.mockResolvedValueOnce({items:[{...walletEntry,id:95,offer_title:"Latest reward"}],balance:19,has_more:false,page_version:"fresh"});
    openWallet();
    fireEvent.click(await screen.findByRole("button",{name:"Next"}));
    expect(await screen.findByText("Latest reward")).toBeTruthy();
    expect(screen.queryByText("Stale result")).toBeNull();
    expect(screen.getByText(/wallet changed/i)).toBeTruthy();
    expect(screen.getByText(/^19$/)).toBeTruthy();
    expect(fixture.wallet.mock.calls.map(call=>call[0])).toEqual([0,100,0]);
    if(!legacy)expect(fixture.wallet.mock.calls[1][1]).toBe("first");
  }
);

it("retries the same wallet page after a temporary error and keeps the snapshot",async()=>{
  fixture.wallet.mockResolvedValueOnce(walletStart).mockRejectedValueOnce({status:503})
    .mockResolvedValueOnce({...walletStart,items:[{...walletEntry,id:71,offer_title:"Older reward"}],has_more:false});
  openWallet();
  fireEvent.click(await screen.findByRole("button",{name:"Next"}));
  fireEvent.click(await screen.findByText("Retry"));
  await screen.findByText("Older reward");
  expect(fixture.wallet.mock.calls.slice(1)).toEqual([[100,"first"],[100,"first"]]);
});

it.each([
  { promoted: false, sponsored: undefined, label: null },
  { promoted: true, sponsored: undefined, label: "Promoted" },
  { promoted: true, sponsored: false, label: "Promoted" },
  { promoted: true, sponsored: true, label: "Sponsored" },
])("labels the offer and its details without treating point costs as ad spend ($label)", async ({ promoted, sponsored, label }) => {
  const original = fixture.coupon;
  fixture.coupon = { ...original, ...{ promoted, sponsored } };
  try {
    const { dialog, container } = await openCoupon();
    for (const root of [container, dialog]) {
      const labels = within(root).queryAllByText(/^(Sponsored|Promoted)$/);
      expect(labels.map(item => item.textContent)).toEqual(label ? [label] : []);
    }
    expect(claimLocalOffer).not.toHaveBeenCalled();
  } finally {
    fixture.coupon = original;
  }
});
