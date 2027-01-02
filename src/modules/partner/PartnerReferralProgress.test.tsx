import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PartnerReferralProgress from "./PartnerReferralProgress";

const session = vi.hoisted(() => ({ owner: "first" as string | null }));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (select: (state: { userInfo: { id: string } | null }) => unknown) =>
    select({ userInfo: session.owner ? { id: session.owner } : null }),
}));

const referrals = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ getMyReferralProgress: referrals }));
referrals.mockImplementation(
  async () => ({
    items: [
      { id: "a", kind: "partner_service", status: "rewarded", title: "First salon", reward: "+100 Boost Credits" },
      { id: "b", kind: "partner_service", status: "not_credited", title: "Fourth salon", reward: "No Boost Credits added" },
      { id: "c", kind: "partner_pet_parent", status: "pending", title: "New parent", reward: "+20 Boost Credits" },
      { id: "d", kind: "pet_service", status: "rewarded", title: "Personal offer", reward: "+50 Paw Points" },
    ].map(row => ({ ...row, created_at: "2026-12-05T10:00:00Z" })),
  })
);

afterEach(() => { cleanup(); session.owner = "first"; referrals.mockClear(); });

it.each(["green", "purple"] as const)("shows only business rewards with monthly limits in %s", async theme => {
  render(<PartnerReferralProgress theme={theme} />);
  expect(await screen.findByText("1 rewarded")).toBeTruthy();
  expect(screen.getByText("No reward")).toBeTruthy();
  expect(screen.getByText("In progress")).toBeTruthy();
  expect(screen.getByText(/up to 20 per month.*up to 3 per month/)).toBeTruthy();
  expect(screen.queryByText("Personal offer")).toBeNull();
});

it("discards a late response from the first partner even on the same route", async () => {
  let release!: (result: { items: [] }) => void;
  referrals.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
  const { rerender } = render(<PartnerReferralProgress theme="green" />);
  session.owner = "second";
  rerender(<PartnerReferralProgress theme="green" />);
  await act(async () => release({ items: [] }));
  expect(await screen.findByText("1 rewarded")).toBeTruthy();
  expect(referrals).toHaveBeenCalledTimes(2);
  session.owner = null;
  rerender(<PartnerReferralProgress theme="green" />);
  expect(screen.queryByText("1 rewarded")).toBeNull();
  expect(referrals).toHaveBeenCalledTimes(2);
});
