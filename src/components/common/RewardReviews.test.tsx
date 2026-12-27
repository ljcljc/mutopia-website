import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
afterEach(cleanup);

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
    submit.mockResolvedValueOnce({ item: { ...item, reason: "amount", entry_id: 9 }, created: false });
    click("Send request");
    await screen.findByText(/already on file/);
    expect(submit).toHaveBeenCalledWith("boost", {
      request_id: expect.any(String), reason: "amount", details: "It should be three", entry_id: 9,
    });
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
