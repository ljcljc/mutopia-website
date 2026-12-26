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
  vi.mocked(getOfferInterests).mockResolvedValue(reviewed);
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

it("uses the first server revision and sends no feedback lists", async () => {
  const start = { ...reviewed, reviewed: false, revision: "first" };
  vi.mocked(getOfferInterests).mockResolvedValue(start);
  vi.mocked(setOfferInterests).mockResolvedValue({ ...reviewed, revision: "next", topics: ["travel", "social"] });
  render(<OfferInterestsPanel />);
  fireEvent.click(await screen.findByText(/Pet meetups/));
  fireEvent.click(screen.getByText("Save interests"));
  await waitFor(() => expect(setOfferInterests).toHaveBeenCalledExactlyOnceWith(["travel", "social"], ["food"], "first"));
});

it("retains new choices on the server when an old onboarding card is skipped", async () => {
  const current = { ...reviewed, topics: ["social"], revision: "current" };
  vi.mocked(getOfferInterests).mockResolvedValueOnce({ ...reviewed, reviewed: false }).mockResolvedValue(current);
  const saved = vi.fn();
  render(<OfferInterestsPanel onSaved={saved} />);
  fireEvent.click(await screen.findByText("Skip for now"));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(current));
  expect(setOfferInterests).not.toHaveBeenCalled();
});

it.each([true, false])("offers a merged draft after a different device changes interests (versioned=%s)", async versioned => {
  const original = { ...reviewed, ...(versioned ? { revision: "A" } : {}) };
  const latest = { ...reviewed, preferred_categories: ["medical"], ...(versioned ? { revision: "B" } : {}) };
  const result = { ...latest, topics: ["travel", "social"] };
  vi.mocked(getOfferInterests).mockResolvedValue(latest);
  vi.mocked(setOfferInterests).mockResolvedValue(result);
  const saved = vi.fn();
  const { rerender } = render(<OfferInterestsPanel initial={original} onSaved={saved} />);
  fireEvent.click(screen.getByText("Edit my interests"));
  fireEvent.click(screen.getByText(/Pet meetups/));
  rerender(<OfferInterestsPanel initial={latest} onSaved={saved} />);
  fireEvent.click(screen.getByText("Save interests"));
  await screen.findByText(/review the combined choices/i);
  expect(setOfferInterests).not.toHaveBeenCalled();
  expect(screen.getByText(/Pet meetups/).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText(/Food & treats/).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText(/Vet services/).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByText("Save interests"));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(result));
  if (versioned) expect(setOfferInterests).toHaveBeenCalledExactlyOnceWith(result.topics, ["medical"], "B");
  else expect(setOfferInterests).toHaveBeenCalledExactlyOnceWith(result.topics, ["medical"]);
});

it("reloads on 409 without a blind retry and allows reverting to the server selection", async () => {
  const latest = { ...reviewed, revision: "B", topics: ["outdoors"], hidden_keys: ["public-2"] };
  const initial = { ...reviewed, revision: "A" };
  vi.mocked(getOfferInterests).mockResolvedValueOnce(initial).mockResolvedValue(latest);
  vi.mocked(setOfferInterests).mockRejectedValueOnce(Object.assign(new Error("Conflict"), { status: 409 }));
  const saved = vi.fn();
  render(<OfferInterestsPanel initial={initial} onSaved={saved} />);
  fireEvent.click(screen.getByText("Edit my interests"));
  fireEvent.click(screen.getByText(/Pet meetups/));
  fireEvent.click(screen.getByText("Save interests"));
  fireEvent.click(await screen.findByText("Use saved interests"));
  expect(saved).toHaveBeenCalledWith(latest);
  expect(setOfferInterests).toHaveBeenCalledTimes(1);
});

it("does not rewrite an already saved choice after the reply was lost", async () => {
  const latest = { ...reviewed, topics: ["travel", "social"], saved_keys: ["public-1"] };
  vi.mocked(getOfferInterests).mockResolvedValueOnce(reviewed).mockResolvedValue(latest);
  vi.mocked(setOfferInterests).mockRejectedValueOnce(new Error("Timeout"));
  const saved = vi.fn();
  render(<OfferInterestsPanel initial={reviewed} onSaved={saved} />);
  fireEvent.click(screen.getByText("Edit my interests"));
  fireEvent.click(screen.getByText(/Pet meetups/));
  fireEvent.click(screen.getByText("Save interests"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Save interests"));
  await waitFor(() => expect(saved).toHaveBeenCalledWith(latest));
  expect(setOfferInterests).toHaveBeenCalledTimes(1);
});
