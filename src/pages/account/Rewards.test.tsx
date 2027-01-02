import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import Rewards from "./Rewards";

const session = vi.hoisted(() => ({ owner: "first" as string | null }));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (select: (state: { userInfo: { id: string } | null }) => unknown) =>
    select({ userInfo: session.owner ? { id: session.owner } : null }),
}));

const currentUser = vi.hoisted(() => vi.fn());
const invitations = vi.hoisted(() => vi.fn().mockResolvedValue({ items: [] }));
vi.mock("@/lib/api", () => ({
  getCurrentUser: currentUser,
  getMyPoints: async () => ({ balance: 10, items: [] }),
  getMyReferralProgress: invitations,
}));
vi.mock("@/components/common/RewardReviews", () => ({ default: () => null }));

afterEach(() => { cleanup(); session.owner = "first"; invitations.mockReset().mockResolvedValue({ items: [] }); currentUser.mockReset(); vi.unstubAllGlobals(); });

function openPage() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator), { clipboard: { writeText } }));
  const { container } = render(
    <MemoryRouter>
      <Rewards />
      <nav><button>Account</button></nav>
    </MemoryRouter>
  );
  return { container, writeText };
}

it.each([
  ["Invite a pet parent", "/?invite_code="],
  ["Invite a pet service", "/partner/join?owner_invite_code="],
])("isolates %s from bottom navigation and offers the same encoded link if copying fails", async (name, path) => {
  currentUser.mockResolvedValue({ id: "first", invite_code: "A + B" });
  const { container, writeText } = openPage();
  expect(currentUser).not.toHaveBeenCalled();
  const trigger = screen.getByRole("button", { name });
  expect(screen.getByText(name === "Invite a pet parent" ? /Up to 5 pet parent referrals/ : /Up to 3 pet service referrals/)).toBeTruthy();
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog");
  const rule = name === "Invite a pet parent" ? /Up to 5 pet parent referrals/ : /Up to 3 pet service referrals/;
  expect(within(dialog).getByText(rule)).toBeTruthy();
  expect(container.contains(dialog)).toBe(false);
  expect(screen.queryByRole("button", { name: "Account" })).toBeNull();
  const button = await within(dialog).findByRole("button", { name: "Copy invite link" });
  expect(writeText).not.toHaveBeenCalled();
  writeText.mockRejectedValueOnce(new Error("unavailable"));
  fireEvent.click(button);
  const link = window.location.origin + path + "A%20%2B%20B";
  expect(await within(dialog).findByText(link)).toBeTruthy();
  expect(writeText).toHaveBeenCalledExactlyOnceWith(link);
  fireEvent.click(button);
  expect(await within(dialog).findByText("Link copied")).toBeTruthy();
  expect(within(dialog).queryByText(link)).toBeNull();
  fireEvent.keyDown(dialog, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("counts only credited owner referrals and keeps uncredited milestones separate from pending", async () => {
  const row = { created_at: "2026-12-05T10:00:00Z", kind: "pet_service" };
  invitations.mockResolvedValueOnce({ items: [
    { ...row, id: "1", status: "not_credited", title: "Fourth salon", reward: "No Paw Points added" },
    { ...row, id: "2", status: "pending", title: "Pending salon", reward: "+50 Paw Points after first service milestone" },
    { ...row, id: "3", status: "rewarded", title: "First salon", reward: "+50 Paw Points" },
    { ...row, id: "4", kind: "partner_service", status: "rewarded", title: "Other wallet", reward: "+100 Boost Credits" },
  ] });
  openPage();
  expect(await screen.findByText("1 rewarded")).toBeTruthy();
  expect(screen.getByText("No reward")).toBeTruthy();
  expect(screen.getByText("In progress")).toBeTruthy();
  expect(screen.queryByText("Other wallet")).toBeNull();
});

it("retries failed or empty invitation data without exposing a broken link", async () => {
  currentUser.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ id: "first", invite_code: " " })
    .mockResolvedValueOnce({ id: "first", invite_code: "EXAMPLE" });
  const { writeText } = openPage();
  fireEvent.click(screen.getByText("Invite a pet service"));
  for (let i = 0; i < 2; i++) {
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(screen.queryByText("Copy invite link")).toBeNull();
    fireEvent.click(retry);
  }
  expect(await screen.findByText("Copy invite link")).toBeTruthy();
  expect(currentUser).toHaveBeenCalledTimes(3);
  expect(writeText).not.toHaveBeenCalled();
});

it("closes an open invite and removes the previous household's list on account change", async () => {
  currentUser.mockResolvedValueOnce({ id: "first", invite_code: "INITIAL" });
  const row = { kind: "pet_service", created_at: "2026-12-05T10:00:00Z", status: "pending", reward: "Pending" };
  invitations.mockResolvedValueOnce({ items: [{ ...row, id: "1", title: "Old invitation" }] })
    .mockResolvedValueOnce({ items: [{ ...row, id: "2", title: "Current invitation" }] });
  const page = () => <MemoryRouter><Rewards /></MemoryRouter>;
  const { rerender } = render(page());
  expect(await screen.findByText("Old invitation")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Invite a pet parent" }));
  expect(await screen.findByText("Copy invite link")).toBeTruthy();
  session.owner = "second";
  rerender(page());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("Old invitation")).toBeNull();
  expect(await screen.findByText("Current invitation")).toBeTruthy();
  session.owner = null;
  rerender(page());
  expect(screen.queryByText("Current invitation")).toBeNull();
  expect(screen.queryByText("Invite a pet parent")).toBeNull();
});

it("does not offer an invite code returned for a different account", async () => {
  currentUser.mockResolvedValueOnce({ id: "other", invite_code: "UNRELATED" });
  openPage();
  fireEvent.click(screen.getByRole("button", { name: "Invite a pet parent" }));
  await screen.findByRole("dialog");
  await waitFor(() => expect(currentUser).toHaveBeenCalledTimes(1));
  expect(screen.queryByText("Copy invite link")).toBeNull();
  expect(screen.queryByText(/UNRELATED/)).toBeNull();
  expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
});
