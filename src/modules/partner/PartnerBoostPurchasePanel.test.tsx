import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLanguage } from "@/i18n/language";
import { HttpError } from "@/lib/http";
import PartnerBoostPurchasePanel from "./PartnerBoostPurchasePanel";
import { checkoutKey, recordCheckout, restrictCheckout, restrictedPurchase } from "./boostCheckoutAttempt";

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
  setLanguage("en");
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

it("does not resume on a malformed package check", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50, package_matches: "false" });
  render(view(cancelReturn));
  await screen.findByText(/Could not verify this payment/);
  expect(screen.queryByRole("button", { name: /resume checkout/i })).toBeNull();
  expect(checkoutKey("a", 1)).toBe(key);
  expect(create).not.toHaveBeenCalled();
});

it("pauses ordinary receipt polling while hidden and checks immediately on return", async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50 })
    .mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  await act(async () => { render(view("&boost_purchase=42")); });
  expect(get).toHaveBeenCalledOnce();
  hidden.mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(window, new Event("pagehide"));
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(get).toHaveBeenCalledOnce();
  expect(paid).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  await act(async () => {
    fireEvent(window, new Event("pageshow"));
    fireEvent(document, new Event("visibilitychange"));
  });
  expect(screen.getByText(/50 Boost Credits/)).toBeTruthy();
  expect(screen.getByTestId("query").textContent).toBe("?tab=credits");
  expect(get.mock.calls).toEqual([[42], [42]]);
  expect(paid).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it("ignores an old normal return response when the current receipt needs review", async () => {
  let previous!: (data: unknown) => void;
  get.mockReturnValueOnce(new Promise(resolve => { previous = resolve; }))
    .mockResolvedValueOnce({ id: 42, status: "review", credits: 50 });
  render(view("&boost_purchase=42"));
  fireEvent(window, new Event("pagehide"));
  await act(async () => { fireEvent(window, new Event("pageshow")); });
  await act(async () => { previous({ id: 42, status: "paid", credits: 50 }); });
  expect(get.mock.calls).toEqual([[42], [42]]);
  expect(screen.getByText(/This payment needs review/)).toBeTruthy();
  expect(screen.queryByText(/added to your balance|Resume checkout/)).toBeNull();
  expect(paid).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

it("checks a cancelled receipt once on mobile return and shows a late payment without another checkout", async () => {
  recordCheckout("a", 1, checkoutKey("a", 1), 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50, package_matches: true })
    .mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  render(view(cancelReturn));
  await screen.findByRole("button", { name: "Resume checkout" });
  const hidden = vi.spyOn(document, "hidden", "get");
  hidden.mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event("pageshow"));
  expect(get).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Resume checkout")).toBeNull();
  hidden.mockReturnValue(false);
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(window, new Event("pageshow"));
  await screen.findByText(/50 Boost Credits/);
  expect(get.mock.calls).toEqual([[42], [42]]);
  expect(paid).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByTestId("query").textContent).toBe("?tab=credits"));
  fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event("pageshow"));
  expect(get).toHaveBeenCalledTimes(2);
});

it("does not reuse a stale resume button after a failed mobile return check", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50 })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ id: 42, status: "pending", credits: 50, package_matches: false });
  render(view(cancelReturn));
  await screen.findByRole("button", { name: "Resume checkout" });
  fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event("pageshow"));
  await screen.findByText(/Could not verify this payment/);
  expect(screen.queryByText("Resume checkout")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  await screen.findByText(/Do not pay from an old link/);
  expect(screen.queryByText("Resume checkout")).toBeNull();
  expect(get.mock.calls).toEqual([[42], [42], [42]]);
  expect(checkoutKey("a", 1)).toBe(key);
  expect(create).not.toHaveBeenCalled();
});

it("ignores a pre-suspension reply after a fresh mobile return read", async () => {
  let stale!: (value: object) => void;
  recordCheckout("a", 1, checkoutKey("a", 1), 42);
  get.mockReturnValueOnce(new Promise(resolve => { stale = resolve; }))
    .mockResolvedValueOnce({ id: 42, status: "review", credits: 50 });
  render(view(cancelReturn));
  expect(get).toHaveBeenCalledTimes(1);
  fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event("pageshow"));
  await screen.findByText(/needs review/);
  await act(async () => { stale({ id: 42, status: "pending", credits: 50, package_matches: true }); });
  expect(screen.queryByText("Resume checkout")).toBeNull();
  expect(get).toHaveBeenCalledTimes(2);
  expect(create).not.toHaveBeenCalled();
  expect(paid).not.toHaveBeenCalled();
});

it("discards an old checkout link after mobile return instead of navigating or resubmitting", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  const hash = window.location.hash;
  let reply!: (value: object) => void;
  create.mockReturnValueOnce(new Promise(resolve => { reply = resolve; }));
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50 })
    .mockResolvedValueOnce({ id: 42, status: "pending", credits: 50, package_matches: false });
  render(view(cancelReturn));
  fireEvent.click(await screen.findByRole("button", { name: "Resume checkout" }));
  fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event("pageshow"));
  await screen.findByText(/Do not pay from an old link/);
  await act(async () => { reply({ status: "pending", purchase_id: 42, url: "#old-session" }); });
  expect(window.location.hash).toBe(hash);
  expect(checkoutKey("a", 1)).toBe(key);
  expect(screen.queryByText("Resume checkout")).toBeNull();
  expect(create).toHaveBeenCalledOnce();
  expect(get.mock.calls).toEqual([[42], [42]]);
});

it("keeps a server-rejected package read-only when the rejection arrives after mobile return", async () => {
  recordCheckout("a", 1, checkoutKey("a", 1), 42);
  let rejectOld!: (reason: Error) => void;
  create.mockReturnValueOnce(new Promise((_, reject) => { rejectOld = reject; }));
  get.mockResolvedValue({ id: 42, status: "pending", credits: 50, package_matches: true });
  render(view(cancelReturn));
  fireEvent.click(await screen.findByRole("button", { name: "Resume checkout" }));
  fireEvent(window, new Event("pagehide"));
  fireEvent(window, new Event("pageshow"));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await act(async () => {
    rejectOld(new HttpError("Changed", 409, "Conflict", {
      code: "boost_pack_changed", purchase_id: 42, status: "pending",
    }));
  });
  expect(restrictedPurchase("a", 1)).toBe(42);
  expect(screen.queryByText("Resume checkout")).toBeNull();
  expect(create).toHaveBeenCalledOnce();
  expect(paid).not.toHaveBeenCalled();
});

it("checks the original price before offering to resume, and permits a fresh read without a POST", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  const pending = { id: 42, status: "pending", credits: 50 };
  get.mockResolvedValueOnce({ ...pending, package_matches: false })
    .mockResolvedValueOnce({ ...pending, package_matches: true });
  render(view(cancelReturn));
  await screen.findByText(/Do not pay from an old link/);
  expect(screen.queryByRole("button", { name: /resume checkout/i })).toBeNull();
  expect(checkoutKey("a", 1)).toBe(key);
  fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  expect(await screen.findByRole("button", { name: /resume checkout/i })).toBeEnabled();
  expect(get.mock.calls).toEqual([[42], [42]]);
  expect(create).not.toHaveBeenCalled();
  expect(paid).not.toHaveBeenCalled();
});

it("checks again after the package changes and still recognizes a late settlement", async () => {
  recordCheckout("a", 1, checkoutKey("a", 1), 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50, package_matches: false })
    .mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  render(view(cancelReturn));
  await screen.findByText(/Do not pay from an old link/);
  fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  await screen.findByText(/50 Boost Credits/);
  expect(create).not.toHaveBeenCalled();
  expect(paid).toHaveBeenCalledOnce();
});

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

function HistoryNavigation() {
  const navigate = useNavigate();
  return <>
    <button onClick={() => navigate(-1)}>Back to wallet</button>
    <button onClick={() => navigate("?tab=credits&boost_purchase=77")}>View other receipt</button>
  </>;
}

function historyView(withReceipt = false) {
  const wallet = "/partner/workspace?tab=credits";
  return <MemoryRouter initialEntries={withReceipt ? [wallet, wallet + "&boost_purchase=42"] : [wallet]}>
    <PartnerBoostPurchasePanel balance={balance} onPaid={paid} />
    <HistoryNavigation />
    <Query />
  </MemoryRouter>;
}

it("clears an interrupted receipt check on Back and reuses the original attempt", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  let reply!: (v: unknown) => void;
  get.mockReturnValueOnce(new Promise(done => { reply = done; }));
  render(historyView(true));
  await screen.findByText(/Checking your Stripe payment/);
  fireEvent.click(screen.getByText("Back to wallet"));
  await screen.findByRole("button", { name: "Continue to secure checkout" });
  await act(async () => { reply({ id: 42, status: "paid", credits: 50 }); });
  expect(paid).not.toHaveBeenCalled();
  expect(screen.queryByText(/Checking your Stripe payment/)).toBeNull();
  fireEvent.click(start());
  await screen.findByText("Connection lost");
  expect(create).toHaveBeenCalledOnce();
  expect(keyAt(0)).toBe(key);
});

it.each(["response", "error"])("ignores the previous checkout's late %s while viewing another receipt", async type => {
  let reply!: () => void;
  create.mockReturnValueOnce(new Promise((resolve, reject) => {
    reply = () => type === "response" ? resolve(confirmed) : reject(new Error("Old request failed"));
  }));
  get.mockResolvedValue({ id: 77, status: "review", credits: 100 });
  render(historyView());
  fireEvent.click(start());
  fireEvent.click(screen.getByText("View other receipt"));
  await screen.findByText(/needs review/);
  await act(async () => { reply(); });
  expect(screen.getByTestId("query").textContent).toBe("?tab=credits&boost_purchase=77");
  expect(screen.queryByText("Old request failed")).toBeNull();
  expect(screen.getByText("Check payment status").hasAttribute("disabled")).toBe(false);
  expect(get.mock.calls).toEqual([[77]]);
  expect(paid).not.toHaveBeenCalled();
});

it("does not attach a previous balance refresh failure to the next receipt", async () => {
  let fail!: () => void;
  paid.mockReturnValueOnce(new Promise((_, reject) => { fail = () => reject(new Error("network")); }));
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 })
    .mockResolvedValueOnce({ id: 77, status: "review", credits: 100 });
  render(historyView(true));
  await screen.findByText(/50 Boost Credits/);
  await waitFor(() => expect(screen.getByTestId("query").textContent).toBe("?tab=credits"));
  fireEvent.click(screen.getByText("View other receipt"));
  await screen.findByText(/needs review/);
  await act(async () => { fail(); });
  expect(screen.queryByText(/Refresh the page to update your balance/)).toBeNull();
  expect(get.mock.calls).toEqual([[42], [77]]);
  expect(paid).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it("changes the language during a receipt read without another request or purchase", async () => {
  setLanguage("zh");
  let complete!: () => void;
  get.mockReturnValueOnce(new Promise(resolve => {
    complete = () => resolve({ id: 42, status: "review", credits: 50 });
  }));
  render(view("&boost_purchase=42"));
  await screen.findByText("正在核实 Stripe 付款状态…");
  act(() => setLanguage("fr"));
  expect(screen.getByRole("status").textContent).toBe("Vérification de votre paiement Stripe…");
  await act(async () => complete());
  expect(screen.getByRole("status").textContent).toMatch(/Ce paiement doit être vérifié/);
  act(() => setLanguage("zh"));
  expect(screen.getByRole("status").textContent).toMatch(/这笔付款需要核查/);
  expect(get).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
  expect(paid).not.toHaveBeenCalled();
});

it("reformats paid credits and balance refresh warnings without reposting the purchase", async () => {
  setLanguage("fr");
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 12000 });
  paid.mockRejectedValueOnce(new Error("offline"));
  render(view("&boost_purchase=42"));
  await screen.findByText(/Paiement confirmé/);
  expect(screen.getByRole("status").textContent).toBe(
    `Vous avez reçu ${(12000).toLocaleString("fr-CA")} crédits de promotion.`,
  );
  act(() => setLanguage("zh"));
  expect(screen.getByRole("status").textContent).toBe("已增加 12,000 个推广额度。");
  expect(screen.getByRole("alert").textContent).toBe("付款已确认，请刷新页面更新余额。");
  act(() => setLanguage("en"));
  expect(screen.getByRole("status").textContent).toBe("12,000 Boost Credits were added to your balance.");
  expect(get).toHaveBeenCalledOnce();
  expect(paid).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it("keeps a checkout closure warning readable when switching back to English", async () => {
  setLanguage("zh");
  get.mockResolvedValueOnce({ id: 42, status: "expired", credits: 50 });
  render(view("&boost_purchase=42"));
  await screen.findByText(/收银台已关闭/);
  act(() => setLanguage("en"));
  expect(screen.getByRole("alert").textContent).toMatch(/^This checkout closed/);
  expect(get).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
});

it.each([
  ["paid", "removeItem"],
  ["paid", "setItem"],
  ["expired", "getItem"],
  ["failed", "removeItem"],
] as const)("keeps a verified %s receipt read-only when storage %s fails", async (status, method) => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  const other = method === "setItem" ? checkoutKey("a", 2) : null;
  const storage = vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new Error("private browser error");
  });
  get.mockResolvedValue({ id: 42, status, credits: 50 });
  render(view("&boost_purchase=42&boost_cancelled=1"));
  await screen.findByText(status === "paid" ? /50 Boost Credits were added/ : /This checkout closed/);
  expect(screen.queryByText(/Could not verify|private browser error/)).toBeNull();
  expect(screen.getByText(/Allow site storage/)).toBeTruthy();
  expect(screen.getByTestId("query").textContent).toContain("boost_purchase=42");
  expect(screen.queryByText("Resume checkout")).toBeNull();
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  expect(paid).toHaveBeenCalledTimes(status === "paid" ? 1 : 0);
  expect(get).toHaveBeenCalledOnce();
  await act(async () => {
    fireEvent(window, new Event("pagehide"));
    fireEvent(window, new Event("pageshow"));
  });
  expect(get).toHaveBeenCalledOnce();
  expect(screen.getByText(/Allow site storage/)).toBeTruthy();
  storage.mockRestore();
  if (status === "paid") {
    act(() => setLanguage("fr"));
    expect(screen.getByText(/Autorisez le stockage/)).toBeTruthy();
    act(() => setLanguage("zh"));
    expect(screen.getByText(/请允许网站存储数据/)).toBeTruthy();
    act(() => setLanguage("en"));
    expect(get).toHaveBeenCalledOnce();
  }
  expect(checkoutKey("a", 1)).toBe(key);
  fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  await waitFor(() => expect(screen.getByTestId("query").textContent).toBe("?tab=credits"));
  expect(screen.queryByText(/Allow site storage/)).toBeNull();
  expect(checkoutKey("a", 1)).not.toBe(key);
  if (other) expect(checkoutKey("a", 2)).toBe(other);
  expect(get).toHaveBeenCalledTimes(2);
  expect(create).not.toHaveBeenCalled();
});

it("resumes a stored checkout when the browser refuses redundant writes", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50 })
    .mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  create.mockResolvedValueOnce(confirmed);
  render(view(cancelReturn));
  const resume = await screen.findByRole("button", { name: "Resume checkout" });
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("private storage error");
  });
  fireEvent.click(resume);
  await screen.findByText(/50 Boost Credits were added/);
  expect(write).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledOnce();
  expect(keyAt(0)).toBe(key);
  expect(paid).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledTimes(2);
});

it("keeps the original key and translates a storage failure while recording a new checkout", async () => {
  const key = checkoutKey("a", 1);
  create.mockResolvedValueOnce({ purchase_id: 42, status: "pending", url: "https://checkout.example.invalid" });
  render(view());
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("private storage error");
  });
  fireEvent.click(start());
  await screen.findByRole("alert");
  write.mockRestore();
  expect(screen.queryByText(/private storage error/)).toBeNull();
  expect(screen.getByText(/Cannot safely resume/)).toBeTruthy();
  act(() => setLanguage("zh"));
  expect(screen.getByText(/浏览器的网站存储/)).toBeTruthy();
  act(() => setLanguage("fr"));
  expect(screen.getByText(/stockage du site/)).toBeTruthy();
  act(() => setLanguage("en"));
  expect(create).toHaveBeenCalledOnce();
  expect(get).not.toHaveBeenCalled();
  expect(paid).not.toHaveBeenCalled();
  expect(checkoutKey("a", 1)).toBe(key);
  await lostReply();
  expect(keyAt(1)).toBe(key);
});

it.each(["completed", "closed"])("does not assign a different package’s receipt on a %s response", async result => {
  const firstKey = checkoutKey("a", 1);
  recordCheckout("a", 1, firstKey, 42);
  const secondKey = checkoutKey("a", 2);
  const before = sessionStorage.getItem("mutopia:boost:attempts:a");
  if (result === "completed") create.mockResolvedValueOnce(confirmed);
  else create.mockRejectedValueOnce(new HttpError("Check status", 502, "Failed", { purchase_id: 42, status: "failed" }));
  get.mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  render(view());
  fireEvent.click(screen.getByText("Package 2"));
  fireEvent.click(start());
  await screen.findByText(/Checkout details changed/);
  expect(get).not.toHaveBeenCalled();
  expect(paid).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("mutopia:boost:attempts:a")).toBe(before);
  expect(checkoutKey("a", 1)).toBe(firstKey);
  expect(keyAt(0)).toBe(secondKey);
  expect(create).toHaveBeenCalledOnce();
});

it.each(["catalog", "receipt"])("keeps conflicting saved packages read-only from the %s", async source => {
  const storage = "mutopia:boost:attempts:a";
  const before = JSON.stringify({ 1: { key: "one", purchaseId: 42 }, 2: { key: "two", purchaseId: 42 } });
  sessionStorage.setItem(storage, before);
  get.mockResolvedValueOnce({ id: 42, status: "failed", credits: 50 });
  render(view(source === "catalog" ? "" : "&boost_purchase=42"));
  if (source === "catalog") fireEvent.click(start());
  await screen.findByText(/Please contact support before paying again/);
  expect(get).toHaveBeenCalledExactlyOnceWith(42);
  expect(create).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(storage)).toBe(before);
  expect(screen.getByTestId("query").textContent).toContain("boost_purchase=42");
  expect(screen.queryByText(/Allow site storage|Resume checkout|Continue to secure checkout/)).toBeNull();
  expect(screen.getByText("Check payment status")).toBeEnabled();
});

it("never removes a read-only restriction when recording a late response", () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  restrictCheckout("a", 1, 42);
  expect(() => recordCheckout("a", 1, key, 42)).toThrow(/Checkout details changed/);
  expect(restrictedPurchase("a", 1)).toBe(42);
});

const pausedMessage = "Paid Boost top-ups are not enabled for this environment.";

it.each([
  { error: pausedMessage },
  { code: "boost_checkout_disabled", error: "Updated copy" },
])("hides a stale purchase button when the server explicitly reports a paused catalog - $error", async data => {
  create.mockRejectedValueOnce(new HttpError(data.error, 503, "Unavailable", data));
  const panel = render(view());
  fireEvent.click(start());
  await screen.findByRole("alert");
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  expect(screen.getByText(/Top-ups are paused/)).toBeTruthy();
  act(() => setLanguage("zh"));
  expect(screen.getByText(/已暂停购买推广额度/)).toBeTruthy();
  act(() => setLanguage("fr"));
  expect(screen.getByText(/est suspendu/)).toBeTruthy();
  act(() => setLanguage("en"));
  expect(create).toHaveBeenCalledOnce();
  expect(get).not.toHaveBeenCalled();
  panel.rerender(view("", false));
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  panel.rerender(view());
  expect(screen.queryByText(/Top-ups are paused/)).toBeNull();
  await lostReply();
  expect(keyAt(1)).toBe(keyAt(0));
});

it("preserves receipt checks after a purchase pause without reopening the saved checkout", async () => {
  const key = checkoutKey("a", 1);
  recordCheckout("a", 1, key, 42);
  get.mockResolvedValueOnce({ id: 42, status: "pending", credits: 50 })
    .mockResolvedValueOnce({ id: 42, status: "pending", credits: 50 })
    .mockResolvedValueOnce({ id: 42, status: "paid", credits: 50 });
  create.mockRejectedValueOnce(new HttpError(pausedMessage, 503, "Unavailable", { error: pausedMessage }));
  render(view(cancelReturn));
  fireEvent.click(await screen.findByRole("button", { name: "Resume checkout" }));
  await screen.findByRole("alert");
  expect(screen.queryByText("Resume checkout")).toBeNull();
  const check = () => fireEvent.click(screen.getByRole("button", { name: "Check payment status" }));
  check();
  await screen.findByText(/No payment has been confirmed/);
  expect(screen.queryByText("Resume checkout")).toBeNull();
  expect(checkoutKey("a", 1)).toBe(key);
  check();
  await screen.findByText(/50 Boost Credits were added/);
  expect(screen.queryByText("Continue to secure checkout")).toBeNull();
  expect(paid).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledTimes(3);
});

it.each([
  ["This checkout key is already linked to another package.", "其他套餐", "autre forfait"],
  ["This account does not have a partner profile.", "商户档案", "profil de partenaire"],
  ["This purchase changed. Check its status before continuing.", "订单状态", "état"],
])("translates Boost errors without resubmitting: %s", async (message, zh, fr) => {
  create.mockRejectedValueOnce(new HttpError(message, 409, "Conflict", { error: message }));
  render(view());
  fireEvent.click(start());
  await screen.findByText(message);
  act(() => setLanguage("zh"));
  expect(screen.getByRole("alert").textContent).toContain(zh);
  act(() => setLanguage("fr"));
  expect(screen.getByRole("alert").textContent).toContain(fr);
  expect(create).toHaveBeenCalledOnce();
});

it("shows localized package units and Canadian amounts without changing the selected terms", async () => {
  render(view());
  fireEvent.click(screen.getByRole("button", { name: /Package 2/ }));
  act(() => setLanguage("fr"));
  expect(screen.getByText("100 crédits")).toBeTruthy();
  expect(screen.getAllByText("5,00 $ CA")).toHaveLength(2);
  act(() => setLanguage("zh"));
  expect(screen.getByText("100 个推广额度")).toBeTruthy();
  act(() => setLanguage("en"));
  expect(screen.getByText("100 credits")).toBeTruthy();
  expect(screen.getAllByText("C$5.00")).toHaveLength(2);
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(start());
  await screen.findByText("Connection lost");
  expect(create).toHaveBeenCalledExactlyOnceWith(2, keyAt(0), { price: "5.00", credits: 100 });
});
