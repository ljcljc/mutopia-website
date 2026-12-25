import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import Rewards from "./Rewards";

const currentUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({
  getCurrentUser: currentUser,
  getMyPoints: async () => ({ balance: 10, items: [] }),
  getMyReferralProgress: async () => ({ items: [] }),
}));
vi.mock("@/components/common/RewardReviews", () => ({ default: () => null }));

afterEach(() => { cleanup(); currentUser.mockReset(); vi.unstubAllGlobals(); });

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
  currentUser.mockResolvedValue({ invite_code: "A + B" });
  const { container, writeText } = openPage();
  expect(currentUser).not.toHaveBeenCalled();
  const trigger = screen.getByRole("button", { name });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog");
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

it("retries failed or empty invitation data without exposing a broken link", async () => {
  currentUser.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ invite_code: " " })
    .mockResolvedValueOnce({ invite_code: "EXAMPLE" });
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
