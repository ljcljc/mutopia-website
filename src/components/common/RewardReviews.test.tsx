import { HttpError } from "@/lib/http";
import { setLanguage } from "@/i18n/language";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getRewardReviews, submitRewardReview, type RewardReview } from "@/lib/api";
import RewardReviews from "./RewardReviews";

vi.mock("@/lib/api", () => ({ getRewardReviews: vi.fn(), submitRewardReview: vi.fn() }));
const list = vi.mocked(getRewardReviews);
const submit = vi.mocked(submitRewardReview);
const item: RewardReview = {
  id: 12, reason: "missing", activity_date: "2025-01-05", details: "Check my invitation", entry_id: null,
  status: "submitted", reply: "", created_at: "2025-01-06T03:00:00Z", updated_at: "2025-01-06T03:00:00Z",
};
const point = { id: 4, points_delta: 2, event_type: "pet_spend", description: "Receipt", created_at: item.created_at };
const credit = { id: 9, credits_delta: -5, event_type: "promotion", description: "Promotion", created_at: item.created_at };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  list.mockResolvedValue({ items: [], has_more: false });
  submit.mockResolvedValue({ item, created: true });
});
afterEach(() => {
  cleanup();
  setLanguage("en");
});

describe("Reward reviews", () => {
  it("loads on demand, preserves the note and safely retries the original missing reward request", async () => {
    render(<RewardReviews wallet="points" entries={[]} />);
    expect(list).not.toHaveBeenCalled();
    click("Need help with Paw Points?");
    await screen.findByText("No requests yet.");
    click("Request a review");
    fill(/When did you earn/, item.activity_date);
    fill(/What should we check/, "  Check my invitation  ");
    submit.mockRejectedValueOnce(new Error("private network error"));
    click("Send request");
    expect((await screen.findByRole("alert")).textContent).toContain("try again");
    expect(screen.queryByText(/private network/)).toBeNull();
    list.mockResolvedValueOnce({ items: [item], has_more: false });
    click("Send request");
    await screen.findByText(/Request #12 sent/);
    expect(submit.mock.calls[0]).toEqual(["points", {
      request_id: expect.stringMatching(/^[0-9a-f-]{36}$/), reason: "missing",
      activity_date: "2025-01-05", details: item.details,
    }]);
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
    await screen.findByText("Submitted");
  });

  it("ties a credit review to a specific entry and explains duplicates", async () => {
    render(<RewardReviews wallet="boost" entries={[credit]} />);
    click("Need help with Boost Credits?");
    await screen.findByText("No requests yet.");
    expect(list).toHaveBeenCalledWith("boost", undefined);
    click("Request a review");
    fill(/What happened/, "amount");
    expect(screen.getByText(/2025-01-05 · -5 · Promotion/)).toBeTruthy();
    expect(screen.queryByLabelText(/When did you earn/)).toBeNull();
    fill(/What should we check/, "It should be three");
    expect((screen.getByRole("button", { name: "Send request" }) as HTMLButtonElement).disabled).toBe(true);
    fill(/Which recent transaction/, "9");
    submit.mockResolvedValueOnce({ item: { ...item, reason: "amount", entry_id: 9, details: "It should be three" }, created: false });
    click("Send request");
    await screen.findByText(/already on file/);
    expect(submit).toHaveBeenCalledWith("boost", {
      request_id: expect.any(String), reason: "amount", details: "It should be three", entry_id: 9,
    });
  });

  it.each([
    ["points", "Paw Points", point, "amount", "This is the original note"],
    ["boost", "Boost Credits", credit, "unknown", "My new note"],
  ] as const)("keeps an unsaved draft when the existing %s case differs", async (wallet, unit, entry, reason, details) => {
    const original = { ...item, reason, entry_id: entry.id, details };
    render(<RewardReviews wallet={wallet} entries={[entry]} />);
    click(`Need help with ${unit}?`);
    await screen.findByText("No requests yet.");
    click("Request a review");
    fill(/What happened/, "amount");
    fill(/Which recent transaction/, String(entry.id));
    fill(/What should we check/, "My new note");
    submit.mockResolvedValueOnce({ item: original, created: false });
    list.mockResolvedValueOnce({ items: [original], has_more: false });
    click("Send request");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Request #12");
    expect(alert.textContent).toContain("changes weren’t saved");
    expect(screen.getByDisplayValue("My new note")).toBeTruthy();
    expect(screen.queryByText(/already on file|Request #12 sent/)).toBeNull();
    await screen.findByText("Submitted");
    expect(submit).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenLastCalledWith(wallet, undefined);
    expect((screen.getByRole("button", { name: "Send request" }) as HTMLButtonElement).disabled).toBe(true);
    fill(/What happened/, "missing");
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("button", { name: "Send request" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("refreshes after a confirmed conflict and uses a fresh ID only on explicit retry", async () => {
    render(<RewardReviews wallet="points" entries={[]} />);
    click("Need help with Paw Points?");
    await screen.findByText("No requests yet.");
    click("Request a review");
    fill(/When did you earn/, item.activity_date);
    fill(/What should we check/, item.details);
    submit.mockRejectedValueOnce(new HttpError("internal conflict details", 409, "Conflict"));
    click("Send request");
    expect((await screen.findByRole("alert")).textContent).toContain("Check your requests");
    expect(screen.queryByText(/internal conflict/)).toBeNull();
    expect(screen.getByDisplayValue(item.details)).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenCalledTimes(1);
    click("Send request");
    await screen.findByText(/Request #12 sent/);
    const first = submit.mock.calls[0][1], second = submit.mock.calls[1][1];
    expect(second.request_id).not.toBe(first.request_id);
    expect(second).toEqual({ ...first, request_id: second.request_id });
  });

  it("keeps history when paging and shows a closed reply as plain text", async () => {
    list.mockResolvedValueOnce({ items: [item], has_more: true }).mockResolvedValueOnce({
      items: [{ ...item, id: 1, status: "resolved", reason: "unknown", entry_id: 4, reply: "<strong>Checked</strong>" }],
      has_more: false,
    });
    render(<RewardReviews wallet="points" entries={[point]} />);
    click("Need help with Paw Points?");
    await screen.findByText("Older requests");
    click("Older requests");
    await screen.findByText("<strong>Checked</strong>");
    expect(list).toHaveBeenLastCalledWith("points", 12);
    expect(screen.getByText("Submitted")).toBeTruthy();
    expect(screen.getByText(/Transaction #4/)).toBeTruthy();
    expect(screen.queryByText("Older requests")).toBeNull();
  });

  it("can reload unavailable history and keeps an unfinished note when minimized", async () => {
    list.mockRejectedValueOnce(new Error());
    render(<RewardReviews wallet="points" entries={[point]} />);
    click("Need help with Paw Points?");
    await screen.findByRole("alert");
    click("Refresh");
    await screen.findByText("No requests yet.");
    click("Request a review");
    fill(/What happened/, "unknown");
    fill(/Which recent transaction/, "4");
    fill(/What should we check/, "Which receipt was this?");
    click("Need help with Paw Points?");
    click("Need help with Paw Points?");
    await waitFor(() => expect(screen.queryByText("Loading requests…")).toBeNull());
    expect(screen.getByDisplayValue("Which receipt was this?")).toBeTruthy();
    click("Cancel");
    expect(submit).not.toHaveBeenCalled();
  });
});
const viewer = vi.hoisted(() => ({ userInfo: { id: "viewer-a" } }));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: (selector: (state: typeof viewer) => unknown) => selector(viewer),
}));

describe("Account-scoped adjustment notes", () => {
  it.each(["points", "boost"] as const)("shows the %s ledger result independently of case status", async wallet => {
    list.mockResolvedValueOnce({ items: [{ ...item, entry_id: 9, evidence: "matching_reversal" }], has_more: false });
    render(<RewardReviews wallet={wallet} entries={[]} />);
    const unit = wallet === "points" ? "Paw Points" : "Boost Credits";
    click(`Need help with ${unit}?`);
    expect((await screen.findByText(/history shows a reversal/)).textContent).toContain(unit);
    expect(screen.getByText(/Cash refunds are tracked separately/)).toBeTruthy();
    expect(screen.getByText("Submitted")).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it("translates the adjustment and unsaved draft without translating private notes or resending", async () => {
    const previous = { ...item, entry_id: credit.id, reason: "amount" as const, details: "Earlier note" };
    const receipt = { ...previous, id: 11, entry_id: 10, evidence: "matching_reversal" as const, details: "Saved" };
    list.mockResolvedValue({ items: [receipt], has_more: false });
    submit.mockResolvedValueOnce({ item: previous, created: false });
    render(<RewardReviews wallet="boost" entries={[credit]} />);
    click("Need help with Boost Credits?");
    await screen.findByText(/Cash refunds are tracked separately/);
    click("Request a review");
    fill(/What happened/, "amount");
    fill(/Which recent transaction/, String(credit.id));
    fill(/What should we check/, "New note");
    click("Send request");
    await screen.findByRole("alert");
    act(() => setLanguage("zh"));
    expect(screen.getByRole("alert").textContent).toContain("申诉 #12");
    expect(screen.getByText(/现金退款需另行核对/).textContent).toContain("推广额度");
    expect(screen.getByText("Earlier note")).toBeTruthy();
    act(() => setLanguage("fr"));
    expect(screen.getByRole("alert").textContent).toContain("demande nº 12");
    expect(screen.getByText(/remboursements en argent/).textContent).toContain("Crédits de promotion");
    expect(screen.getByDisplayValue("New note")).toBeTruthy();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("keeps the reply and distinguishes a mismatched amount from a missing adjustment on older pages", async () => {
    list.mockResolvedValueOnce({ items: [{ ...item, status: "resolved", reply: "We reviewed this.", evidence: "reply_only" }], has_more: true });
    list.mockResolvedValueOnce({ items: [
      { ...item, id: 11, entry_id: 4, evidence: "amount_mismatch" },
      { ...item, id: 10, status: "resolved", evidence: "missing_evidence" },
    ], has_more: false });
    render(<RewardReviews wallet="points" entries={[]} />);
    click("Need help with Paw Points?");
    await screen.findByText(/No matching Paw Points reversal/);
    click("Older requests");
    await screen.findByText(/differs.*#11/);
    expect(screen.getByText(/couldn’t verify.*#10/)).toBeTruthy();
    expect(screen.getByText(/We reviewed this/)).toBeTruthy();
    expect(list).toHaveBeenLastCalledWith("points", 12);
  });

  it("does not infer a correction for older replies, open cases, unlinked entries or unknown evidence", async () => {
    list.mockResolvedValueOnce({ items: [
      { ...item, status: "resolved", reply: "Thanks" },
      { ...item, id: 11, evidence: "missing_evidence" },
      { ...item, id: 10, evidence: "matching_reversal" },
      { ...item, id: 9, entry_id: 1, status: "resolved", evidence: "unknown" as RewardReview["evidence"] },
    ], has_more: false });
    render(<RewardReviews wallet="points" entries={[]} />);
    click("Need help with Paw Points?");
    await screen.findByText(/Thanks/);
    expect(screen.queryByText(/adjustment differs|history shows|couldn’t verify|No matching/)).toBeNull();
  });

  it("drops old replies, open notes and evidence when the account or wallet changes", async () => {
    list.mockResolvedValue({ items: [{ ...item, entry_id: 9, evidence: "matching_reversal" }], has_more: false });
    const { rerender } = render(<RewardReviews wallet="points" entries={[]} />);
    click("Need help with Paw Points?");
    await screen.findByText(/history shows/);
    click("Request a review");
    fill(/What should we check/, "My draft");
    rerender(<RewardReviews wallet="boost" entries={[]} />);
    expect(screen.queryByDisplayValue("My draft")).toBeNull();
    expect(screen.queryByText(/history shows/)).toBeNull();
    click("Need help with Boost Credits?");
    await screen.findByText(/history shows/);
    viewer.userInfo.id = "viewer-b";
    rerender(<RewardReviews wallet="boost" entries={[]} />);
    expect(screen.queryByText(/history shows|Check my invitation/)).toBeNull();
    viewer.userInfo.id = "viewer-a";
  });
});

it.each([
  ["points", "Paw Points", point, "爪印积分调整", "Ajustement des points Patte"],
  ["boost", "Boost Credits", credit, "推广额度调整", "Ajustement des crédits de promotion"],
] as const)("keeps a %s adjustment private and selected when changing the review language", async (wallet, unit, entry, zh, fr) => {
  render(<RewardReviews wallet={wallet} entries={[
    { ...entry, event_type: "manual_adjustment", description: "Internal staff note" },
  ]} />);
  click(`Need help with ${unit}?`);
  await screen.findByText("No requests yet.");
  click("Request a review");
  fill(/What happened/, "amount");
  fill(/Which recent transaction/, String(entry.id));
  expect(screen.queryByText(/Internal staff note/)).toBeNull();
  const choice = screen.getByLabelText(/Which recent transaction/) as HTMLSelectElement;
  act(() => setLanguage("zh"));
  expect(choice.selectedOptions[0].textContent).toContain(zh);
  act(() => setLanguage("fr"));
  expect(choice.selectedOptions[0].textContent).toContain(fr);
  expect(choice.value).toBe(String(entry.id));
  expect(submit).not.toHaveBeenCalled();
});
