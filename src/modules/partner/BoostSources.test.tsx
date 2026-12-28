import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import BoostHistory from "./BoostHistory";

const mocks = vi.hoisted(() => ({ sources: vi.fn(), user: "a" }));
vi.mock("@/lib/api", () => ({ getBoostCreditSources: mocks.sources, getPartnerBoostBalance: vi.fn() }));
vi.mock("@/components/auth/authStore", () => ({ useAuthStore: () => mocks.user }));
const view = (partnerId = 1, balance = 52) => <BoostHistory partnerId={partnerId} first={{ balance, items: [] }} />;
const toggle = () => fireEvent.click(screen.getByRole("button", { name: "Where did my credits come from?" }));
const verified = { status: "verified", balance: 52, earned: 47, purchased: 5 };

afterEach(() => { cleanup(); mocks.sources.mockReset(); mocks.user = "a"; });

it("checks the full balance on demand and refreshes it on reopen", async () => {
  mocks.sources.mockResolvedValueOnce(verified).mockResolvedValueOnce({ ...verified, purchased: 0, earned: 52 });
  render(view());
  expect(mocks.sources).not.toHaveBeenCalled();
  toggle();
  expect((await screen.findByText("Purchased credits")).parentElement?.textContent).toBe("Purchased credits5");
  toggle();
  expect(screen.queryByText("Purchased credits")).toBeNull();
  toggle();
  expect((await screen.findByText("Purchased credits")).parentElement?.textContent).toBe("Purchased credits0");
  expect(mocks.sources).toHaveBeenCalledTimes(2);
});

it("never infers credit sources for mixed historical spend or a changed balance", async () => {
  mocks.sources.mockResolvedValueOnce({ status: "unavailable", balance: 52, earned: null, purchased: null })
    .mockResolvedValueOnce({ ...verified, balance: 53, earned: 48 });
  render(view());
  toggle();
  await screen.findByText(/can’t separate/);
  expect(screen.queryByText("Purchased credits")).toBeNull();
  toggle();
  toggle();
  await screen.findByText(/balance changed/);
  expect(screen.queryByText("Purchased credits")).toBeNull();
});

it("does not expose network details on error and can retry after a connection failure", async () => {
  mocks.sources.mockRejectedValueOnce(new Error("server detail")).mockResolvedValueOnce(verified);
  render(view());
  toggle();
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByText(/server detail/)).toBeNull();
  fireEvent.click(retry);
  await screen.findByText("Purchased credits");
});

it.each([{ earned: -1, purchased: 53 }, { purchased: 6 }, { earned: "47" }, { status: "unknown" }])(
  "withholds inconsistent figures and supports retry %j", async values => {
    mocks.sources.mockResolvedValueOnce({ ...verified, ...values }).mockResolvedValueOnce(verified);
    render(view());
    toggle();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByText("Earned through activity");
  },
);

it.each(["account", "partner", "balance"])("ignores a late response on %s switch", async change => {
  let resolve!: (result: typeof verified) => void;
  mocks.sources.mockReturnValueOnce(new Promise(resolveResult => { resolve = resolveResult; }));
  const { rerender } = render(view());
  toggle();
  if (change === "account") mocks.user = "b";
  rerender(view(change === "partner" ? 2 : 1, change === "balance" ? 0 : 52));
  await act(async () => resolve(verified));
  expect(screen.queryByText("Earned through activity")).toBeNull();
  expect(screen.queryByText(/Checking your balance/)).toBeNull();
});

it.each([
  [3, 5, "reward", "This would use 1 earned credit."],
  [0, 5, "purchase", "This would use 1 purchased credit."],
  [0, 0, "insufficient_credits", "No credits are available for another promoted view."],
] as const)("explains the next eligible view for %i earned and %i purchased credits", async (earned, purchased, next_view, message) => {
  const balance = earned + purchased;
  mocks.sources.mockResolvedValueOnce({ status: "verified", balance, earned, purchased, next_view });
  render(view(1, balance));
  toggle();
  await screen.findByText(message);
  expect(Boolean(screen.queryByText(/within 30 days/))).toBe(balance > 0);
  expect(screen.queryByText("Sponsored")).toBeNull();
  expect(mocks.sources).toHaveBeenCalledExactlyOnceWith(1);
});

it.each([undefined, null, "purchase", "insufficient_credits", "needs_review", "other"])(
  "hides absent, uncertain or inconsistent estimates (%s) without hiding a valid balance",
  async next_view => {
    mocks.sources.mockResolvedValueOnce({ ...verified, next_view });
    render(view());
    toggle();
    await screen.findByText("Purchased credits");
    expect(screen.queryByText("Next eligible promoted view")).toBeNull();
  },
);

it("clears the previous estimate when the wallet becomes unavailable or the balance changes", async () => {
  mocks.sources.mockResolvedValueOnce({ ...verified, next_view: "reward" })
    .mockResolvedValueOnce({ status: "unavailable", balance: 52, next_view: "reward", earned: null, purchased: null })
    .mockResolvedValueOnce({ ...verified, balance: 53, earned: 48, next_view: "reward" });
  render(view());
  toggle();
  await screen.findByText("This would use 1 earned credit.");
  for (const expected of [/can’t separate/, /balance changed/]) {
    toggle();
    toggle();
    await screen.findByText(expected);
    expect(screen.queryByText("Next eligible promoted view")).toBeNull();
  }
});
