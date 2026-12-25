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
