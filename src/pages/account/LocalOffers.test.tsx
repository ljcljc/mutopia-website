import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimLocalOffer, recordLocalOfferReach } from "@/lib/api";
import LocalOffers from "./LocalOffers";

const fixture = vi.hoisted(() => ({
  account: { pets: [{ id: 4, name: "Maple", pet_type: "dog" }], fetchPets: vi.fn() },
  feed: vi.fn(),
  points: vi.fn(),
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
  getMyPoints: fixture.points,
  getDiscoveryFeed: async () => (await fixture.feed()) ?? ({
    offers: [fixture.coupon], picks: [], listings: [], preferences: { saved_keys: [], hidden_keys: [] },
  }),
  claimLocalOffer: vi.fn().mockResolvedValue({ id: 9, offer_title: fixture.coupon.title }),
  recordLocalOfferReach: vi.fn().mockResolvedValue({ counted: false }),
}));

afterEach(() => { cleanup(); fixture.feed.mockReset(); vi.clearAllMocks(); });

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

async function confirmFivePoints(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByText("Claim · 5 points"));
  fireEvent.click(within(dialog).getByText("Confirm claim"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

it("refreshes a changed offer without accepting the new price on the owner’s behalf", async () => {
  const { dialog } = await openCoupon();
  const updated = { ...fixture.coupon, points_cost: 8, updated_at: "2026-12-02T12:00:00Z" };
  fixture.feed.mockResolvedValueOnce({
    offers: [updated], picks: [], listings: [], preferences: { saved_keys: [], hidden_keys: [] },
  });
  vi.mocked(claimLocalOffer).mockRejectedValueOnce(Object.assign(
    new Error("The offer changed. Refresh and review the new terms before claiming."), { status: 409 },
  ));
  await confirmFivePoints(dialog);
  const fresh = await screen.findByRole("button", { name: "Claim · 8 pts" });
  expect(screen.getByRole("alert").textContent).toContain("Review the updated terms");
  expect(claimLocalOffer).toHaveBeenCalledTimes(1);
  fireEvent.click(fresh);
  const next = within(await screen.findByRole("dialog"));
  fireEvent.click(next.getByText("Claim · 8 points"));
  expect(claimLocalOffer).toHaveBeenCalledTimes(1);
  fireEvent.click(next.getByText("Confirm claim"));
  expect(await screen.findByText(/Salon discount saved/)).toBeTruthy();
  expect(claimLocalOffer).toHaveBeenLastCalledWith(8, 4, 8, updated.updated_at);
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([
  [409, "This offer has reached its claim limit.", "All coupons have been claimed"],
  [404, "This offer is not available.", "no longer available"],
])("removes a stale card after a %s rejection and keeps the reason visible", async (status, reason, expected) => {
  const { dialog } = await openCoupon();
  fixture.feed.mockResolvedValueOnce({
    offers: [], picks: [], listings: [], preferences: { saved_keys: [], hidden_keys: [] },
  });
  vi.mocked(claimLocalOffer).mockRejectedValueOnce(Object.assign(new Error(String(reason)), { status }));
  await confirmFivePoints(dialog);
  await waitFor(() => expect(fixture.feed).toHaveBeenCalledTimes(2));
  expect(screen.queryByText(fixture.coupon.title)).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain(expected);
  expect(claimLocalOffer).toHaveBeenCalledTimes(1);
});

it("sends owners to their wallet after an ambiguous response without retrying the claim", async () => {
  const { dialog } = await openCoupon();
  vi.mocked(claimLocalOffer).mockRejectedValueOnce(new Error("network interrupted"));
  await confirmFivePoints(dialog);
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toContain("couldn’t confirm");
  expect(alert.textContent).not.toContain("network interrupted");
  fireEvent.click(within(alert).getByRole("button", { name: "My Coupons" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(claimLocalOffer).toHaveBeenCalledTimes(1);
});

describe("Browsing while a coupon claim is pending", () => {
  const other = { ...fixture.coupon, id: 18, title: "Puppy class", points_cost: 3 };
  const feed = { offers: [fixture.coupon, other], picks: [], listings: [], preferences: { saved_keys: [], hidden_keys: [] } };

  async function startClaim() {
    fixture.feed.mockResolvedValueOnce(feed);
    let finish!: (result: string) => void;
    vi.mocked(claimLocalOffer).mockImplementationOnce(() => new Promise((resolve, reject) => {
      finish = result => {
        if (result === "success") resolve({ id: 9, offer_title: fixture.coupon.title } as Awaited<ReturnType<typeof claimLocalOffer>>);
        else if (result === "sold out") reject(Object.assign(new Error("This offer has reached its claim limit."), { status: 409 }));
        else reject(new Error("network interrupted"));
      };
    }));
    const { dialog } = await openCoupon();
    fireEvent.click(within(dialog).getByText("Claim · 5 points"));
    fireEvent.click(within(dialog).getByText("Confirm claim"));
    return { dialog, finish };
  }

  it("shows a pending status and never offers to cancel a submitted request", async () => {
    const { dialog, finish } = await startClaim();
    expect(within(dialog).getByRole("status")).toHaveTextContent("Saving…");
    expect(within(dialog).queryByText("Not now")).toBeNull();
    fireEvent.click(within(dialog).getByText("Close"));
    expect(screen.getByText(/Saving…/)).toHaveTextContent(fixture.coupon.title);
    await act(async () => finish("success"));
    expect(screen.queryByText(/Saving…/)).toBeNull();
    expect(claimLocalOffer).toHaveBeenCalledTimes(1);
  });

  it.each(["success", "unknown", "sold out"])("keeps the second coupon open on a late %s response", async result => {
    const { dialog, finish } = await startClaim();
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(screen.getAllByRole("button", { name: "View details" })[1]);
    const second = await screen.findByRole("dialog", { name: other.title });
    expect(within(second).getByText("Claim · 3 points")).toBeDisabled();
    if (result === "sold out") fixture.feed.mockResolvedValueOnce({ ...feed, offers: [other] });
    await act(async () => finish(result));
    expect(screen.getByRole("dialog", { name: other.title })).toBe(second);
    expect(within(second).getByText("Claim · 3 points")).toBeEnabled();
    fireEvent.click(within(second).getByText("Close"));
    if (result === "success") expect(screen.getByText(/Salon discount saved/)).toBeVisible();
    else {
      expect(screen.getByRole("alert")).toHaveTextContent(fixture.coupon.title);
      expect(screen.getByRole("alert")).toHaveTextContent(result === "sold out" ? "All coupons have been claimed" : "couldn’t confirm");
    }
    expect(claimLocalOffer).toHaveBeenCalledExactlyOnceWith(8, 4, 5, fixture.coupon.updated_at);
  });

  it("withdraws changed terms on the second coupon without waiting for the first claim", async () => {
    const { dialog, finish } = await startClaim();
    fireEvent.click(within(dialog).getByText("Close"));
    fireEvent.click(screen.getAllByRole("button", { name: "View details" })[1]);
    await screen.findByRole("dialog", { name: other.title });
    await returnToOffers([fixture.coupon, { ...other, points_cost: 8 }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(other.title);
    await act(async () => finish("success"));
    expect(claimLocalOffer).toHaveBeenCalledTimes(1);
  });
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

const spentWallet = {
  ...walletStart,
  items: [{ ...walletEntry, status: "redeemed", claim_code: "", redeemed_at: "2026-12-29T16:00:00Z" }],
  page_version: "spent",
};

describe("Wallet on return to checkout", () => {
  afterEach(() => {
    fixture.wallet.mockReset().mockResolvedValue({ items: [], balance: 15 });
    vi.restoreAllMocks();
  });

  it.each([["blur", "focus"], ["pagehide", "pageshow"]])(
    "checks a partner's redemption on %s and %s even if visibility never changes",
    async (leave, resume) => {
      fixture.wallet.mockResolvedValueOnce(walletStart).mockResolvedValueOnce(spentWallet);
      openWallet();
      await screen.findByText("Ready to use");
      act(() => {
        window.dispatchEvent(new Event(leave));
        window.dispatchEvent(new Event(resume));
        window.dispatchEvent(new Event("focus"));
        window.dispatchEvent(new Event("pageshow"));
      });
      expect(fixture.wallet).toHaveBeenCalledTimes(2);
      expect(await screen.findByText("Used", { selector: "span" })).toBeVisible();
      expect(screen.queryByText("Show code at checkout")).toBeNull();
      expect(claimLocalOffer).not.toHaveBeenCalled();
    }
  );

  it.each(["late response", "late failure"])("ignores a %s from before the app was hidden", async outcome => {
    let settle!: () => void;
    const slow = new Promise((resolve, reject) => {
      settle = () => outcome === "late failure" ? reject(new Error("old read")) : resolve(walletStart);
    });
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    fixture.wallet.mockResolvedValueOnce(walletStart).mockReturnValueOnce(slow).mockResolvedValueOnce(spentWallet);
    openWallet();
    fireEvent.click(await screen.findByText("Show code at checkout"));
    await screen.findByText("Checking this coupon…");
    act(() => {
      hidden.mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("pagehide"));
      window.dispatchEvent(new Event("pageshow"));
    });
    expect(fixture.wallet).toHaveBeenCalledTimes(2);
    act(() => {
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    expect(fixture.wallet).toHaveBeenCalledTimes(3);
    expect(await screen.findByText("Used", { selector: "span" })).toBeVisible();
    await act(async () => { settle(); await slow.catch(() => undefined); });
    expect(screen.getByText("Used", { selector: "span" })).toBeVisible();
    expect(screen.queryByText("EXAMPLE")).toBeNull();
    expect(screen.queryByText("Retry")).toBeNull();
    expect(claimLocalOffer).not.toHaveBeenCalled();
  });

  it("pauses open-code polling across a long blur until the current wallet is checked", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      fixture.wallet.mockResolvedValueOnce(walletStart).mockResolvedValueOnce(walletStart)
        .mockResolvedValueOnce(spentWallet);
      openWallet();
      fireEvent.click(await screen.findByText("Show code at checkout"));
      expect(await screen.findByText("EXAMPLE")).toBeVisible();
      act(() => { window.dispatchEvent(new Event("blur")); });
      await act(async () => { await vi.advanceTimersByTimeAsync(16_000); });
      expect(fixture.wallet).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("EXAMPLE")).toBeNull();
      act(() => { window.dispatchEvent(new Event("focus")); });
      expect(await screen.findByText("Used", { selector: "span" })).toBeVisible();
      expect(fixture.wallet).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads the actual returned balance after reconnect without replaying a claim", async () => {
    const expired = {
      ...walletEntry, claim_code: "", status: "expired", expires_at: "2026-06-01T10:00:00Z",
      points_return_status: "returned",
    };
    fixture.wallet.mockResolvedValueOnce(walletStart).mockResolvedValueOnce(walletStart)
      .mockResolvedValueOnce({ items: [expired], page_version: "refunded", balance: 15 });
    openWallet();
    fireEvent.click(await screen.findByText("Show code at checkout"));
    expect(await screen.findByText("EXAMPLE")).toBeVisible();
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(screen.queryByText("EXAMPLE")).toBeNull();
    expect(screen.queryByText("5 Paw Points returned")).toBeNull();
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(fixture.wallet).toHaveBeenCalledTimes(3);
    expect(await screen.findByText("5 Paw Points returned")).toBeVisible();
    expect(screen.getByText(/^15$/)).toBeVisible();
    expect(claimLocalOffer).not.toHaveBeenCalled();
  });

  it("invalidates a delayed points lookup on a legacy wallet read", async () => {
    let settle!: (value: { balance: number }) => void;
    const pending = new Promise<{ balance: number }>(resolve => { settle = resolve; });
    fixture.points.mockReturnValueOnce(pending);
    fixture.wallet.mockResolvedValueOnce({ ...walletStart, balance: undefined }).mockResolvedValueOnce(spentWallet);
    openWallet();
    await waitFor(() => expect(fixture.points).toHaveBeenCalledTimes(1));
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
      window.dispatchEvent(new Event("pageshow"));
    });
    await screen.findByText("Used", { selector: "span" });
    await act(async () => { settle({ balance: 99 }); await pending; });
    expect(screen.queryByText(/^99$/)).toBeNull();
    expect(screen.getByText("Used", { selector: "span" })).toBeVisible();
    expect(fixture.wallet).toHaveBeenCalledTimes(2);
  });

  it("replaces an unfinished first read if the wallet opened while offline", async () => {
    let settle!: (value: typeof walletStart) => void;
    const pending = new Promise<typeof walletStart>(resolve => { settle = resolve; });
    fixture.wallet.mockReturnValueOnce(pending).mockResolvedValueOnce(spentWallet);
    openWallet();
    await waitFor(() => expect(fixture.wallet).toHaveBeenCalledTimes(1));
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(fixture.wallet).toHaveBeenCalledTimes(2);
    await screen.findByText("Used", { selector: "span" });
    await act(async () => { settle(walletStart); await pending; });
    expect(screen.queryByText("Show code at checkout")).toBeNull();
  });

  it("recovers after an initial offline read and stops listening after unmount", async () => {
    fixture.wallet.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(walletStart);
    openWallet();
    await screen.findByText("Retry");
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(fixture.wallet).toHaveBeenCalledTimes(2);
    await screen.findByText("Ready to use");
    cleanup();
    act(() => {
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
    });
    expect(fixture.wallet).toHaveBeenCalledTimes(2);
  });
});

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

it.each(["active", "redeemed", "unavailable", "cancelled"])(
  "never displays cached coupon codes at checkout while waiting for %s",
  async (outcome) => {
    let settle!: (value: unknown) => void;
    const pending = new Promise((resolve, reject) => {
      settle = outcome === "unavailable" ? reject : resolve;
    });
    fixture.wallet.mockResolvedValueOnce(walletStart).mockReturnValueOnce(pending);
    openWallet();
    fireEvent.click(await screen.findByRole("button", { name: "Show code at checkout" }));
    expect(screen.queryByText("EXAMPLE")).toBeNull();
    expect(screen.getByText("Checking this coupon…")).toBeVisible();
    if (outcome === "cancelled") fireEvent.click(screen.getByRole("button", { name: "Hide code" }));
    const item = { ...walletEntry, status: outcome === "redeemed" ? "redeemed" : "active",
      claim_code: outcome === "redeemed" ? "" : "VERIFIEDONLY" };
    await act(async () => {
      settle(outcome === "unavailable" ? { status: 503 } : { ...walletStart, items: [item] });
      await pending.catch(() => undefined);
    });
    expect(screen.queryByText("EXAMPLE")).toBeNull();
    if (outcome === "active") expect(await screen.findByText("VERIFIEDONLY")).toBeVisible();
    else expect(screen.queryByText("VERIFIEDONLY")).toBeNull();
    if (outcome === "redeemed") expect(screen.getByText("Used", { selector: "span" })).toBeVisible();
    if (outcome === "unavailable") expect(await screen.findByText("Retry")).toBeVisible();
    expect(fixture.wallet).toHaveBeenCalledTimes(2);
    expect(claimLocalOffer).not.toHaveBeenCalled();
  }
);

describe("Paid reach receipts", () => {
  const original = fixture.coupon;
  let show: () => void;
  beforeEach(() => {
    fixture.coupon = { ...original, promoted: true };
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
        show = () => callback([{ isIntersecting: true, intersectionRatio: 1 }]);
      }
      observe() {}
      disconnect() {}
      takeRecords() { return []; }
    });
  });
  afterEach(() => {
    fixture.coupon = original;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it.each([
    { counted: true, charged_credit: true, sponsored: true, label: "Sponsored" },
    { counted: false, reason: "seen_within_30_days", sponsored: true, label: "Sponsored" },
    { counted: true, charged_credit: true, label: "Promoted" },
    { counted: true, charged_credit: false, sponsored: true, label: "Promoted" },
    { counted: false, reason: "offer_changed", sponsored: true, label: "Promoted" },
  ])("updates card and open dialog only for a confirmed receipt $label $reason", async ({ label, ...receipt }) => {
    let resolve!: (value: typeof receipt) => void;
    vi.mocked(recordLocalOfferReach).mockReturnValueOnce(new Promise<typeof receipt>(r => { resolve = r; }));
    const {container} = render(<MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}><LocalOffers /></MemoryRouter>);
    const claim = await screen.findByRole("button", { name: "Claim · 5 pts" });
    expect(screen.getByText("Promoted")).toBeTruthy();
    vi.useFakeTimers();
    show();
    act(() => { vi.advanceTimersByTime(1000); });
    vi.useRealTimers();
    fireEvent.click(claim);
    const dialog = await screen.findByRole("dialog");
    await act(async () => resolve(receipt));
    expect(within(dialog).getByText(label)).toBeTruthy();
    expect(within(container).getByText(label)).toBeTruthy();
    expect(recordLocalOfferReach).toHaveBeenCalledTimes(1);
    expect(claimLocalOffer).not.toHaveBeenCalled();
  });
  it.each(["before", "during"])("keeps sponsorship visible when a receipt arrives %s a pending claim", async timing => {
    let confirmReach!: () => void;
    vi.mocked(recordLocalOfferReach).mockImplementationOnce(() => new Promise(resolve => {
      confirmReach = () => resolve({ counted: true, charged_credit: true, sponsored: true });
    }));
    let finishClaim!: () => void;
    vi.mocked(claimLocalOffer).mockImplementationOnce(() => new Promise(resolve => {
      finishClaim = () => resolve({ id: 9, offer_title: fixture.coupon.title } as Awaited<ReturnType<typeof claimLocalOffer>>);
    }));
    const { container } = render(<MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}><LocalOffers /></MemoryRouter>);
    const claim = await screen.findByRole("button", { name: "Claim · 5 pts" });
    vi.useFakeTimers();
    show();
    act(() => { vi.advanceTimersByTime(1000); });
    vi.useRealTimers();
    fireEvent.click(claim);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByText("Claim · 5 points"));
    if (timing === "before") await act(async () => confirmReach());
    const confirm = within(dialog).getByText("Confirm claim");
    fireEvent.click(confirm);
    expect(confirm).toBeDisabled();
    if (timing === "during") await act(async () => confirmReach());
    expect(within(container).getByText("Sponsored")).toBeVisible();
    expect(within(dialog).getByText("Sponsored")).toBeVisible();
    expect(within(dialog).getByText(/Confirm using 5 Paw Points/)).toBeVisible();
    await act(async () => finishClaim());
    expect(screen.getByText(/Salon discount saved/)).toBeVisible();
    expect(recordLocalOfferReach).toHaveBeenCalledTimes(1);
    expect(claimLocalOffer).toHaveBeenCalledExactlyOnceWith(8, 4, 5, fixture.coupon.updated_at);
  });
  it("keeps a paid receipt on resume, then drops it on revision without a second charge", async () => {
    vi.mocked(recordLocalOfferReach).mockResolvedValueOnce({ counted: true, sponsored: true, charged_credit: true });
    render(<MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}><LocalOffers /></MemoryRouter>);
    await screen.findByText("Promoted");
    vi.useFakeTimers();
    show();
    await act(async () => { vi.advanceTimersByTime(1000); });
    vi.useRealTimers();
    expect(screen.getByText("Sponsored")).toBeTruthy();
    await returnToOffers([fixture.coupon]);
    expect(screen.getByText("Sponsored")).toBeTruthy();
    await returnToOffers([{ ...fixture.coupon, updated_at: "2026-12-02T00:00:00Z" }]);
    expect(screen.queryByText("Sponsored")).toBeNull();
    expect(screen.getByText("Promoted")).toBeTruthy();
    expect(recordLocalOfferReach).toHaveBeenCalledTimes(1);
  });
});

async function returnToOffers(offers: object[], hidden: string[] = []) {
  fixture.feed.mockResolvedValueOnce({
    offers, picks: [], listings: [], preferences: { saved_keys: [], hidden_keys: hidden },
  });
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
}

it.each([
  ["more points", [{ ...fixture.coupon, points_cost: 8, updated_at: "2026-12-02T01:00:00Z" }], [], "This offer changed"],
  ["new terms", [{ ...fixture.coupon, description: "Sundays only", updated_at: "2026-12-02T01:00:00Z" }], [], "This offer changed"],
  ["unavailable", [], [], "no longer available"],
  ["hidden", [fixture.coupon], ["server-8"], "no longer available"],
  ["sold out", [{ ...fixture.coupon, claim_limit: 1, remaining_claims: 0 }], [], "All coupons have been claimed"],
] as const)("drops the old claim confirmation when returning to a %s listing", async (_, offers, hidden, warning) => {
  const { dialog } = await openCoupon();
  fireEvent.click(within(dialog).getByText("Claim · 5 points"));
  expect(within(dialog).getByText("Confirm claim")).toBeTruthy();
  await returnToOffers([...offers], [...hidden]);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain(warning);
  expect(claimLocalOffer).not.toHaveBeenCalled();
});

it("keeps an unchanged coupon open without claiming it on return", async () => {
  const { dialog } = await openCoupon();
  fireEvent.click(within(dialog).getByText("Claim · 5 points"));
  await returnToOffers([fixture.coupon]);
  expect(within(dialog).getByText("Confirm claim")).toBeTruthy();
  expect(claimLocalOffer).not.toHaveBeenCalled();
});

describe("Browse all offers", () => {
  const at = (hours: number) => new Date(Date.now() + hours * 3600000).toISOString();
  async function browse() {
    const base = {
      id: 31, title: "Boréal treats", description: "Soft treats", category: "food", kind: "deal",
      value_label: "CA$6.00 · was CA$8.00", source_name: "Paw Store", region_label: "Burnaby",
      action_url: "https://example.invalid/treats", pet_breeds: [], pet_sizes: [], pet_types: ["dog"],
      pet_life_stages: [], starts_at: null, ends_at: at(24), verified_at: at(-4),
    };
    const activity = { ...base, id: 33, title: "Park walk", category: "activity", kind: "activity",
      region_label: "Richmond", source_name: "Outdoor club", description: "", starts_at: at(30), ends_at: null };
    fixture.feed.mockResolvedValueOnce({
      offers: [fixture.coupon], picks: [], preferences: { reviewed: true, topics: [], preferred_categories: [], hidden_keys: ["public-37"], saved_keys: [] },
      listings: [base, { ...base, id: 32, title: "Travel bowl", verified_at: at(-1), ends_at: at(50) },
        activity, { ...activity, id: 34, title: "Morning meetup", starts_at: at(8) },
        { ...base, id: 35, title: "Past deal", ends_at: at(-1) },
        { ...base, id: 37, title: "Hidden deal" }],
    });
    render(<MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}><LocalOffers /></MemoryRouter>);
    await screen.findByText("Boréal treats");
    return screen.getByPlaceholderText("Search offers");
  }
  const titles = () => screen.getAllByRole("article").map(item => within(item).getByRole("heading").textContent);

  it.each(["click", "auxclick", "contextmenu"])("blocks a stale public listing on %s after a suspended timer", async event => {
    const now = Date.now();
    await browse();
    const link = screen.getByRole("link", { name: /View deal.*Boréal/ });
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 25 * 3600000);
    try {
      const action = new MouseEvent(event, { bubbles: true, cancelable: true, button: event === "auxclick" ? 1 : 0 });
      fireEvent(link, action);
      expect(action.defaultPrevented).toBe(true);
      expect(screen.queryByText("Boréal treats")).toBeNull();
      expect(screen.getByText("Travel bowl")).toBeTruthy();
      expect(screen.getByText(/This listing is no longer current/)).toBeTruthy();
      expect(claimLocalOffer).not.toHaveBeenCalled();
    } finally { clock.mockRestore(); }
  });

  it("finds a store and product in either order without French accents", async () => {
    const input = await browse();
    fireEvent.change(input, { target: { value: "  BURNABY   boreal paw " } });
    expect(titles()).toEqual(["Boréal treats"]);
    expect(claimLocalOffer).not.toHaveBeenCalled();
  });
  it("matches location and event fields together and clears search without fetching again", async () => {
    const input = await browse();
    fireEvent.change(input, { target: { value: "richmond walk" } });
    expect(titles()).toEqual(["Park walk"]);
    fireEvent.click(screen.getByRole("button", {name: "Clear search"}));
    expect(titles()).toHaveLength(5);
    expect(fixture.feed).toHaveBeenCalledTimes(1);
  });
  it("sorts recently checked deals and upcoming activities in their own sections", async () => {
    await browse();
    expect(titles()).toEqual(["Salon discount", "Travel bowl", "Boréal treats", "Morning meetup", "Park walk"]);
    fireEvent.change(screen.getByRole("combobox", {name: "Sort shopping deals"}), {target:{value:"ending"}});
    expect(titles()).toEqual(["Salon discount", "Boréal treats", "Travel bowl", "Morning meetup", "Park walk"]);
    expect(recordLocalOfferReach).not.toHaveBeenCalled();
  });
  it("keeps store directories separate from search, recommendations and the wallet", async () => {
    const input = await browse();
    const sites = [
      ["Korna Pet", "https://kornapet.com/pages/current-deals"],
      ["Pet Food 'N More", "https://www.petfoodnmore.com/sale/sale-items/"],
    ];
    for (const [name, url] of sites) {
      const link = screen.getByRole("link", { name });
      expect(link.getAttribute("href")).toBe(url);
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      expect(link.getAttribute("target")).toBe("_blank");
    }
    fireEvent.change(input, { target: { value: "walk" } });
    expect(screen.queryByText("More local store sales")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    fireEvent.click(screen.getByRole("button", { name: "For You" }));
    expect(screen.queryByText("More local store sales")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "My Coupons" }));
    expect(screen.queryByText("More local store sales")).toBeNull();
    expect(recordLocalOfferReach).not.toHaveBeenCalled();
  });
  it("never searches hidden or expired listings, even with a matching name", async () => {
    const input = await browse();
    for (const value of ["past deal", "hidden deal"]) {
      fireEvent.change(input, { target: { value } });
      expect(screen.queryByRole("article")).toBeNull();
    }
  });
});

describe("Live partner coupon cutoffs", () => {
  const now = Date.parse("2026-12-29T23:45:00Z");
  const ends_at = new Date(now + 60000).toISOString();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });
  afterEach(() => vi.useRealTimers());

  async function openAtDeadline() {
    fixture.feed.mockResolvedValueOnce({
      offers: [{ ...fixture.coupon, ends_at }, { ...fixture.coupon, id: 9, title: "No end date", ends_at: null }],
      picks: [], listings: [], preferences: { hidden_keys: [], saved_keys: [] },
    });
    await act(async () => {
      render(<MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}><LocalOffers /></MemoryRouter>);
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Claim · 5 pts" })[0]);
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByText("Claim · 5 points"));
    return within(dialog).getByText("Confirm claim");
  }

  it("withdraws only the expired coupon and its open confirmation at the exact instant", async () => {
    await openAtDeadline();
    act(() => vi.advanceTimersByTime(59999));
    expect(screen.getByRole("dialog")).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Salon discount")).toBeNull();
    expect(screen.getByText("No end date")).toBeTruthy();
    expect(screen.getByText(/no longer available/)).toBeTruthy();
    expect(fixture.feed).toHaveBeenCalledTimes(1);
    expect(claimLocalOffer).not.toHaveBeenCalled();
  });

  it("checks the deadline again on the tap even if the phone suspended timers", async () => {
    const button = await openAtDeadline();
    vi.setSystemTime(now + 60000);
    await act(async () => { fireEvent.click(button); });
    expect(claimLocalOffer).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/no longer available/)).toBeTruthy();
  });

  it("never promises no deduction if a claim was already submitted before expiry", async () => {
    let finish!: () => void;
    vi.mocked(claimLocalOffer).mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ id: 9, offer_title: fixture.coupon.title } as Awaited<ReturnType<typeof claimLocalOffer>>);
    }));
    const button = await openAtDeadline();
    act(() => vi.advanceTimersByTime(59999));
    fireEvent.click(button);
    act(() => vi.advanceTimersByTime(5));
    expect(screen.queryByText(/No points were deducted/)).toBeNull();
    await act(async () => { finish(); });
    expect(screen.getByText(/Salon discount saved/)).toBeTruthy();
    expect(claimLocalOffer).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Salon discount")).toBeNull();
  });

  it("also blocks an expired free coupon tap and keeps the displayed cutoff in the dialog", async () => {
    fixture.feed.mockResolvedValueOnce({
      offers: [{ ...fixture.coupon, points_cost: 0, ends_at }],
      picks: [], listings: [], preferences: { hidden_keys: [], saved_keys: [] },
    });
    await act(async () => {
      render(<MemoryRouter initialEntries={["/?view=discover&pet_id=4"]}><LocalOffers /></MemoryRouter>);
    });
    const card = screen.getByRole("article");
    expect(card.querySelector("time")?.dateTime).toBe(ends_at);
    fireEvent.click(within(card).getByRole("button", { name: "View details" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("time")?.dateTime).toBe(ends_at);
    vi.setSystemTime(now + 60001);
    await act(async () => { fireEvent.click(within(dialog).getByText("Save coupon")); });
    expect(claimLocalOffer).not.toHaveBeenCalled();
    expect(screen.queryByRole("article")).toBeNull();
    expect(screen.getByText(/no longer available/)).toBeTruthy();
  });
});
