import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http";
import PartnerBoostPurchasePanel from "./PartnerBoostPurchasePanel";
import { checkoutKey, recordCheckout } from "./boostCheckoutAttempt";

const api = vi.hoisted(() => ({
  createPartnerBoostPurchase: vi.fn(),
  getPartnerBoostPurchase: vi.fn(),
}));
const auth = vi.hoisted(() => ({ userInfo: { id: "a" } as { id: string } | null }));
vi.mock("@/lib/api", () => api);
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: Object.assign((selector: (state: typeof auth) => unknown) => selector(auth), { getState: () => auth }),
}));

const balance = {
  balance: 10, name: "Boost", unit: "credits", items: [], checkout_enabled: true,
  packs: [1, 2].map(id => ({ id, name: "Package " + id, credits: id * 50, price: "5.00", currency: "CAD" })),
};
const paid = vi.fn();
const start = () => screen.getByRole("button", { name: "Continue to secure checkout" });
const create = api.createPartnerBoostPurchase;
const get = api.getPartnerBoostPurchase;
const keyAt = (index: number) => create.mock.calls[index][1];
const confirmed = { status: "paid", purchase_id: 42 };

function Query() {
  return <span data-testid="query">{useLocation().search}</span>;
}

function view(params = "", enabled = true) {
  return <MemoryRouter initialEntries={["/partner/workspace?tab=credits" + params]}>
    <PartnerBoostPurchasePanel balance={{ ...balance, checkout_enabled: enabled }} onPaid={paid} />
    <Query />
  </MemoryRouter>;
}

beforeEach(() => {
  vi.resetAllMocks();
  auth.userInfo = { id: "a" };
  sessionStorage.clear();
  create.mockRejectedValue(new Error("Connection lost"));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function lostReply() {
  // Router transitions can commit after the result announcement.
  const button = await screen.findByRole("button", { name: "Continue to secure checkout" });
  fireEvent.click(button);
  await screen.findByText("Connection lost");
}

it("reuses an uncertain checkout across remounts, then rotates only after confirmation", async () => {
  const first = render(view());
  await lostReply();
  first.unmount();
  render(view());
  create.mockResolvedValueOnce(confirmed);
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  fireEvent.click(start());
  await screen.findByText(/50 Boost Credits/);
  expect(get).toHaveBeenCalledWith(42);
  expect(paid).toHaveBeenCalledOnce();
  await lostReply();
  expect(keyAt(0)).toBeTruthy();
  expect(keyAt(1)).toBe(keyAt(0));
  expect(keyAt(2)).not.toBe(keyAt(0));
});

it("keeps separate attempts for each package and each account", async () => {
  const { rerender } = render(view());
  await lostReply();
  fireEvent.click(screen.getByText("Package 2"));
  await lostReply();
  fireEvent.click(screen.getByText("Package 1"));
  await lostReply();
  auth.userInfo = { id: "b" };
  rerender(view());
  await lostReply();
  expect(create.mock.calls.map(([id]) => id)).toEqual([1, 2, 1, 1]);
  expect(keyAt(2)).toBe(keyAt(0));
  expect(new Set([keyAt(0), keyAt(1), keyAt(3)]).size).toBe(3);
});

it("blocks duplicate clicks and discards late success after switching accounts", async () => {
  let resolve!: (value: typeof confirmed) => void;
  create.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const { rerender } = render(view());
  fireEvent.click(start());
  fireEvent.click(screen.getByText("Opening checkout…"));
  expect(create).toHaveBeenCalledOnce();
  auth.userInfo = { id: "b" };
  rerender(view());
  await act(async () => { resolve(confirmed); });
  expect(paid).not.toHaveBeenCalled();
  expect(screen.queryByText(/already confirmed/)).toBeNull();
  await lostReply();
  expect(keyAt(0)).not.toBe(keyAt(1));
});

it("keeps the same attempt on cancellation without claiming payment was declined", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  render(view("&boost_cancelled=1"));
  await screen.findByText(/You left checkout/);
  await lostReply();
  expect(keyAt(0)).toBe(key);
  expect(screen.getByTestId("query").textContent).toBe("?tab=credits");
});

it.each(["expired", "failed", "paid"])("clears only the linked checkout after verified %s", async status => {
  const key = checkoutKey("a", 1);
  const other = checkoutKey("a", 2);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValue({ id: 42, status, credits: 50 });
  render(view("&boost_purchase=42"));
  await waitFor(() => expect(screen.getByTestId("query").textContent).toBe("?tab=credits"));
  expect(paid).toHaveBeenCalledTimes(status === "paid" ? 1 : 0);
  await lostReply();
  expect(keyAt(0)).not.toBe(key);
  expect(checkoutKey("a", 2)).toBe(other);
});

it("rechecks a lost status reply using reads alone and does not unlock the wrong purchase", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ id: 41, status: "paid", credits: 50 })
    .mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  render(view("&boost_purchase=42"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Check payment status"));
  await screen.findByRole("alert");
  expect(paid).not.toHaveBeenCalled();
  expect(checkoutKey("a", 1)).toBe(key);
  fireEvent.click(screen.getByText("Check payment status"));
  await screen.findByText(/50 Boost Credits/);
  expect(paid).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it("a pending checkout without a URL enters read-only review", async () => {
  create.mockResolvedValueOnce({ purchase_id: 42, status: "pending" });
  get.mockResolvedValueOnce({ id: 42, status: "review", credits: 50 });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/needs review/);
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  expect(checkoutKey("a", 1)).toBe(keyAt(0));
  expect(paid).not.toHaveBeenCalled();
});

it("stops automatically after eight reads and can recheck without a second checkout", async () => {
  vi.useFakeTimers();
  get.mockResolvedValue({ id: 42, status: "pending" });
  render(view("&boost_purchase=42"));
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(get).toHaveBeenCalledTimes(8);
  expect(screen.getByText(/still processing/)).toBeTruthy();
  get.mockResolvedValue({ id: 42, status: "paid", credits: 50 });
  await act(async () => { fireEvent.click(screen.getByText("Check payment status")); });
  expect(paid).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it("does not start payment without durable storage, an account or an enabled offer", async () => {
  const { rerender } = render(view("", false));
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  auth.userInfo = null;
  rerender(view());
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  auth.userInfo = { id: "a" };
  rerender(view());
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  fireEvent.click(start());
  await screen.findByText(/Cannot safely resume/);
  expect(create).not.toHaveBeenCalled();
});

it("reports a confirmed payment even if the balance refresh fails", async () => {
  paid.mockRejectedValueOnce(new Error("network"));
  create.mockResolvedValueOnce(confirmed);
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/Refresh the page to update your balance/);
  expect(create).toHaveBeenCalledOnce();
});

it.each([409, 502])("verifies the exact closed attempt on HTTP %i before issuing a new key", async code => {
  create.mockRejectedValueOnce(new HttpError("Check status", code, "Failed", { purchase_id: 42, status: "failed" }));
  get.mockResolvedValueOnce({ id: 42, status: "failed", credits: 50 });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/This checkout closed/);
  expect(get).toHaveBeenCalledWith(42);
  expect(create).toHaveBeenCalledOnce();
  await lostReply();
  expect(keyAt(1)).not.toBe(keyAt(0));
});

it.each([409, 502, 503])("an ambiguous HTTP %i does not rotate or assume the outcome", async code => {
  create.mockRejectedValueOnce(new HttpError("Retry later", code, "Unknown"));
  render(view());
  fireEvent.click(start());
  await screen.findByText("Retry later");
  await lostReply();
  expect(get).not.toHaveBeenCalled();
  expect(keyAt(1)).toBe(keyAt(0));
});

it("a reported expiry that is already settled on recheck cannot start a replacement purchase", async () => {
  create.mockRejectedValueOnce(new HttpError("Expired", 409, "Conflict", { purchase_id: 42, status: "expired" }));
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/50 Boost Credits/);
  expect(paid).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledOnce();
});

it("a return link for a different account does not erase this account’s attempt", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockRejectedValueOnce(new HttpError("Not found", 404, "Not found"));
  render(view("&boost_purchase=10"));
  await screen.findByText(/unavailable for the current account/);
  await waitFor(() => expect(screen.getByTestId("query").textContent).toBe("?tab=credits"));
  expect(checkoutKey("a", 1)).toBe(key);
  expect(create).not.toHaveBeenCalled();
});

it("keeps the attempt if the verified result is for a different checkout", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  create.mockResolvedValueOnce({ purchase_id: 11, status: "paid" });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/Checkout details changed/);
  expect(checkoutKey("a", 1)).toBe(key);
  expect(paid).not.toHaveBeenCalled();
});

it("verifies a resumed purchase against the wallet before announcing credits", async () => {
  create.mockResolvedValueOnce(confirmed);
  get.mockResolvedValueOnce({ id: 42, status: "review", credits: 50 });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/needs review/);
  expect(get).toHaveBeenCalledWith(42);
  expect(paid).not.toHaveBeenCalled();
  expect(checkoutKey("a", 1)).toBe(keyAt(0));
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  fireEvent.click(screen.getByText("Check payment status"));
  await screen.findByText(/50 Boost Credits/);
  expect(paid).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledOnce();
});

it.each([0, -50, 1.5, "50", null, undefined])("keeps the original attempt when paid credits are invalid (%s)", async credits => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits });
  render(view("&boost_purchase=42"));
  await screen.findByText(/Could not verify this payment/);
  expect(paid).not.toHaveBeenCalled();
  expect(screen.getByTestId("query").textContent).toContain("boost_purchase=42");
  expect(checkoutKey("a", 1)).toBe(key);
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  expect(create).not.toHaveBeenCalled();
});

it("does not treat an unknown state as a pending payment", async () => {
  get.mockResolvedValueOnce({ id: 42, status: "unverified", credits: 50 });
  render(view("&boost_purchase=42"));
  await screen.findByText(/Could not verify this payment/);
  expect(get).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
  expect(paid).not.toHaveBeenCalled();
});

it("keeps the same attempt through a pause, a disabled balance refresh and reactivation", async () => {
  const message = "Boost purchases are unavailable for this account.";
  create.mockRejectedValueOnce(new HttpError(message, 403, "Forbidden", { error: message }));
  const panel = render(view());
  fireEvent.click(start());
  await screen.findByText(message);
  expect(get).not.toHaveBeenCalled();
  expect(paid).not.toHaveBeenCalled();
  panel.rerender(view("", false));
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  expect(create).toHaveBeenCalledOnce();
  panel.rerender(view());
  create.mockResolvedValueOnce(confirmed);
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  fireEvent.click(start());
  await screen.findByText(/50 Boost Credits/);
  expect(keyAt(1)).toBe(keyAt(0));
  expect(get).toHaveBeenCalledExactlyOnceWith(42);
  expect(paid).toHaveBeenCalledOnce();
});

it("keeps a reversed retry under review on repeated receipt reads without another checkout", async () => {
  create.mockRejectedValueOnce(new HttpError("Check the original credits", 409, "Conflict", {
    purchase_id: 42, status: "review",
  }));
  get.mockResolvedValue({ id: 42, status: "review", credits: 50 });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/needs review/);
  fireEvent.click(screen.getByText("Check payment status"));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await screen.findByText(/needs review/);
  expect(get.mock.calls).toEqual([[42], [42]]);
  expect(checkoutKey("a", 1)).toBe(keyAt(0));
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  expect(paid).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledOnce();
});

it("binds the checkout request to the credits and CAD price shown for the selected package", async () => {
  render(view());
  fireEvent.click(screen.getByText("Package 2"));
  await lostReply();
  expect(create).toHaveBeenCalledWith(2, keyAt(0), { price: "5.00", credits: 100 });
});

it.each(["price", "credits", "removed", "paused"])(
  "does not follow a stale checkout link when the displayed package changes (%s)",
  async change => {
    let resume!: (value: object) => void;
    create.mockReturnValueOnce(new Promise(resolve => { resume = resolve; }));
    const initialHash = window.location.hash;
    const panel = render(view());
    fireEvent.click(start());
    const next = { ...balance, checkout_enabled: change !== "paused", packs: balance.packs.map(item => ({
      ...item, price: change === "price" ? "5.01" : item.price, credits: change === "credits" ? 49 : item.credits,
    })) };
    if (change === "removed") next.packs = next.packs.slice(1);
    panel.rerender(<MemoryRouter>
      <PartnerBoostPurchasePanel balance={next} onPaid={paid} />
      <Query />
    </MemoryRouter>);
    await act(async () => { resume({ status: "pending", purchase_id: 42, url: "#stale-checkout" }); });
    expect(window.location.hash).toBe(initialHash);
    expect(screen.getByText(/Checkout changed/)).toBeTruthy();
    expect(checkoutKey("a", 1)).toBe(keyAt(0));
    expect(paid).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  },
);

const cancelReturn = "&boost_purchase=42&boost_cancelled=1";

it.each(["paid", "expired", "failed"])("checks a %s purchase on exit after its package was retired", async status => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValueOnce({ id: 42, status, credits: 50 });
  render(<MemoryRouter initialEntries={["/partner/workspace?tab=credits" + cancelReturn]}>
    <PartnerBoostPurchasePanel balance={{ ...balance, packs: [] }} onPaid={paid} />
    <Query />
  </MemoryRouter>);
  await waitFor(() => expect(screen.getByTestId("query").textContent).toBe("?tab=credits"));
  expect(get).toHaveBeenCalledExactlyOnceWith(42);
  expect(paid).toHaveBeenCalledTimes(status === "paid" ? 1 : 0);
  expect(screen.getByText(status === "paid" ? /50 Boost Credits/ : /checkout closed/)).toBeTruthy();
  expect(screen.queryByText(/resume checkout/i)).toBeNull();
  expect(create).not.toHaveBeenCalled();
});

it("resumes only the matching local attempt and verifies a late settlement after exit", async () => {
  const key = checkoutKey("a", 2);
  recordCheckout("a", 2, key, 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 100 })
    .mockResolvedValueOnce({ id: 42, status: "paid", credits: 100 });
  create.mockResolvedValueOnce(confirmed);
  render(view(cancelReturn));
  const resume = await screen.findByRole("button", { name: /resume checkout/i });
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(resume);
  await screen.findByText(/100 Boost Credits/);
  expect(create).toHaveBeenCalledExactlyOnceWith(2, key, { price: "5.00", credits: 100, resumePurchaseId: 42 });
  expect(get.mock.calls).toEqual([[42], [42]]);
  expect(paid).toHaveBeenCalledOnce();
});

it.each(["no saved attempt", "changed credits", "purchases paused", "review"])(
  "leaves only a status check after exit with %s", async reason => {
    if (reason !== "no saved attempt") recordCheckout("a", 1, checkoutKey("a", 1), 42);
    get.mockResolvedValueOnce({ id: 42, status: reason === "review" ? "review" : "pending",
      credits: reason === "changed credits" ? 100 : 50 });
    render(view(cancelReturn, reason !== "purchases paused"));
    await screen.findByText(reason === "review" ? /needs review/ : /No payment has been confirmed/);
    expect(screen.queryByRole("button", { name: /resume checkout|continue to secure checkout/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Check payment status" }).hasAttribute("disabled")).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(paid).not.toHaveBeenCalled();
  },
);

it("does not generate a replacement key when a saved attempt disappears before resume", async () => {
  recordCheckout("a", 1, checkoutKey("a", 1), 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50 });
  render(view(cancelReturn));
  const resume = await screen.findByRole("button", { name: /resume checkout/i });
  sessionStorage.clear();
  fireEvent.click(resume);
  await screen.findByRole("alert");
  expect(create).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
});

it("keeps a changed checkout read-only through another pending read and recognizes a late payment", async () => {
  const key = checkoutKey("a", 2);
  recordCheckout("a", 2, key, 42);
  get.mockResolvedValue({ id: 42, status: "pending", credits: 100 });
  create.mockRejectedValueOnce(new HttpError("Changed", 409, "Conflict", {
    code: "boost_pack_changed", purchase_id: 42, status: "pending",
  }));
  render(view(cancelReturn));
  fireEvent.click(await screen.findByRole("button", { name: /resume checkout/i }));
  await screen.findByText(/Do not pay from an old link/);
  expect(screen.queryByRole("button", { name: /resume checkout/i })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  await screen.findByText(/Do not pay from an old link/);
  expect(screen.queryByRole("button", { name: /resume checkout/i })).toBeNull();
  expect(checkoutKey("a", 2)).toBe(key);
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 100 });
  fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  await screen.findByText(/100 Boost Credits/);
  expect(get.mock.calls).toEqual([[42], [42], [42]]);
  expect(paid).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledExactlyOnceWith(2, key, { price: "5.00", credits: 100, resumePurchaseId: 42 });
});

it("keeps a rejected package read-only after refresh and a return to the catalog in this tab", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValue({ id: 42, status: "pending", credits: 50 });
  create.mockRejectedValueOnce(new HttpError("Changed", 409, "Conflict", {
    code: "boost_pack_changed", purchase_id: 42, status: "pending",
  }));
  const first = render(view(cancelReturn));
  fireEvent.click(await screen.findByRole("button", { name: /resume checkout/i }));
  await screen.findByText(/Do not pay from an old link/);
  first.unmount();
  const second = render(view(cancelReturn));
  await screen.findByText(/Do not pay from an old link/);
  expect(screen.queryByRole("button", { name: /resume checkout/i })).toBeNull();
  second.unmount();
  get.mockResolvedValueOnce({ id: 42, status: "expired", credits: 50 });
  render(view());
  fireEvent.click(start());
  await screen.findByText(/checkout closed/);
  expect(get.mock.calls).toEqual([[42], [42], [42]]);
  expect(create).toHaveBeenCalledOnce();
  expect(paid).not.toHaveBeenCalled();
  expect(checkoutKey("a", 1)).not.toBe(key);
});
