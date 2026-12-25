import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OfferInterestsPanel } from "./OfferInterests";
import { getOfferInterests, setOfferInterests } from "@/lib/api";

vi.mock("@/lib/api", () => ({ getOfferInterests: vi.fn(), setOfferInterests: vi.fn() }));
const reviewed = { topics: ["travel"], reviewed: true, preferred_categories: ["food"], saved_keys: [], hidden_keys: [] };
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("recovers interests independently without writing a blank draft", async () => {
  vi.mocked(getOfferInterests).mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ ...reviewed, reviewed: false });
  render(<OfferInterestsPanel />);
  fireEvent.click(await screen.findByText("Retry interests"));
  const selected = await screen.findByText(/Food & treats/);
  expect(selected.getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByText(/Retry interests/)).toBeNull();
  expect(setOfferInterests).not.toHaveBeenCalled();
});

it("cancels without writing and shows refreshed interests on reopening", () => {
  const saved = vi.fn();
  const { rerender } = render(<OfferInterestsPanel initial={reviewed} onSaved={saved} />);
  fireEvent.click(screen.getByText("Edit my interests"));
  fireEvent.click(screen.getByText(/Pet meetups/));
  rerender(<OfferInterestsPanel initial={{ ...reviewed, preferred_categories: ["medical"] }} onSaved={saved} />);
  expect(screen.getByText(/Pet meetups/).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByText("Cancel"));
  expect(setOfferInterests).not.toHaveBeenCalled();
  expect(saved).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Edit my interests"));
  expect(screen.getByText(/Pet meetups/).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText(/Food & treats/).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText(/Vet services/).getAttribute("aria-pressed")).toBe("true");
});

it("lets a first-time owner skip without saving tentative selections", async () => {
  vi.mocked(getOfferInterests).mockResolvedValue({ ...reviewed, reviewed: false });
  vi.mocked(setOfferInterests).mockResolvedValue(reviewed);
  const saved = vi.fn();
  render(<OfferInterestsPanel onSaved={saved} />);
  fireEvent.click(await screen.findByText(/Pet meetups/));
  fireEvent.click(screen.getByText("Skip for now"));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(reviewed));
  expect(setOfferInterests).toHaveBeenCalledExactlyOnceWith(["travel"], ["food"]);
  expect(screen.queryByText("Skip for now")).toBeNull();
});

it("retains the draft on a failed save, then submits topics and categories separately", async () => {
  const next = { ...reviewed, topics: ["travel", "social"], preferred_categories: [] };
  vi.mocked(setOfferInterests).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(next);
  const saved = vi.fn();
  render(<OfferInterestsPanel initial={reviewed} onSaved={saved} />);
  fireEvent.click(screen.getByText("Edit my interests"));
  fireEvent.click(screen.getByText(/Pet meetups/));
  fireEvent.click(screen.getByText(/Food & treats/));
  fireEvent.click(screen.getByText("Save interests"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByText("Save interests"));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(next));
  expect(setOfferInterests).toHaveBeenLastCalledWith(next.topics, []);
});
