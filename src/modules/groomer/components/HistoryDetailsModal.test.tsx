import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryDetailsModal } from "./HistoryDetailsModal";
import { replyGroomerReview } from "@/lib/api";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  replyGroomerReview: vi.fn(),
  reportGroomerReview: vi.fn(),
}));

describe("HistoryDetailsModal review", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows successful transactions in payment order without inventing missing details", () => {
    render(<HistoryDetailsModal open onClose={vi.fn()} appointment={{ id: "42", petName: "Max", breed: "Poodle" }} detail={{
      id: 42, transactions: [
        { kind: "service", amount: "95.00", items: [{ label: "Full grooming", amount: "95.00" }] },
        { kind: "refund", amount: "10.00" },
        { kind: "service", amount: "15.00" },
        { kind: "tip", amount: "5.00" },
      ],
    }} />);
    expect(screen.getByText("Services provided")).toBeInTheDocument();
    expect(screen.getByText("Full grooming")).toBeInTheDocument();
    expect(screen.getByText("Service paid 1")).toBeInTheDocument();
    expect(screen.getByText("Refund total")).toBeInTheDocument();
    expect(screen.getByText("Service paid 2")).toBeInTheDocument();
    expect(screen.getByText("Tips")).toBeInTheDocument();
    expect(screen.getByText("Details unavailable")).toBeInTheDocument();
  });

  it("renders the receipt groups with payment dates, tax and linked refunds", () => {
    render(<HistoryDetailsModal open onClose={vi.fn()} appointment={{ id: "42", petName: "Max", breed: "Poodle" }} detail={{
      receipt_services: {
        gst_label: "GST (5%)", has_refund: true, groups: [
          {
            id: 1, kind: "deposit", created_at: "Dec 12, 2026 · 6:33 PM",
            items: [{ label: "Premium bath", amount: "42.00" }], subtotal: "42.00", gst: "2.10", total: "44.10",
            refunds: [{
              id: 3, status: "paid", subtotal: "10.00", gst: "0.50", total: "10.50", created_at: "Dec 20, 2026 · 8:00 AM",
            }],
          },
          {
            id: 2, kind: "additional", created_at: "Dec 19, 2026 · 7:34 AM",
            items: [{ label: "Paw Treatment", amount: "18.00" }], subtotal: "18.00", gst: "0.90", total: "18.90",
            refunds: [],
          },
        ],
        unlinked_refunds: [{
          id: 4, status: "paid", subtotal: "5.00", gst: "0.00", total: "5.00", created_at: "Dec 20, 2026 · 9:00 AM",
        }],
      },
    }} />);
    expect(screen.getByRole("heading", { name: "Service paid 1 · Dec 12, 2026 · 6:33 PM" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Service paid 2 · Dec 19, 2026 · 7:34 AM" })).toBeInTheDocument();
    expect(screen.getAllByText("Subtotal")).toHaveLength(2);
    expect(screen.getAllByText("GST (5%)")).toHaveLength(3);
    expect(screen.getByText("$2.10")).toBeInTheDocument();
    expect(screen.getByText("$0.90")).toBeInTheDocument();
    expect(screen.getByText("Paw Treatment")).toBeInTheDocument();
    expect(screen.getAllByText("Service total (Paid)")).toHaveLength(2);
    expect(screen.getByText("-$10.50")).toBeInTheDocument();
    expect(screen.getAllByText("Refund total")).toHaveLength(2);
  });

  it("hides the review card when this booking has no review", () => {
    render(<HistoryDetailsModal open onClose={vi.fn()} appointment={{ id: "42", petName: "Max", breed: "Poodle" }} detail={{ id: 42, review: null }} />);
    expect(screen.queryByRole("button", { name: "Report review" })).not.toBeInTheDocument();
  });

  it("uses initials when the client has no avatar", () => {
    render(<HistoryDetailsModal open onClose={vi.fn()} appointment={{ id: "42", petName: "Max", breed: "Poodle" }} detail={{
      id: 42, user_name: "Taylor", review: { id: 7, rating: 5, comment: "Great visit" },
    }} />);
    expect(screen.getByRole("img", { name: "Taylor avatar placeholder" })).toHaveTextContent("T");
  });

  it("shows the booking review regardless of age and updates its reply", async () => {
    vi.mocked(replyGroomerReview).mockResolvedValue({ ok: true });
    render(<HistoryDetailsModal open onClose={vi.fn()} appointment={{ id: "42", petName: "Max", breed: "Poodle" }} detail={{
      id: 42,
      user_name: "Taylor",
      review: { id: 7, rating: 5, comment: "Great visit", avatar_url: "/media/users/12/avatar/photo.jpg", created_at: "2020-01-01T00:00:00Z" },
    }} />);

    expect(screen.getByText("Taylor")).toBeInTheDocument();
    const avatar = screen.getByRole("img", { name: "Taylor" });
    expect(avatar).toHaveAttribute("src", "/media/users/12/avatar/photo.jpg");
    fireEvent.error(avatar);
    expect(screen.getByRole("img", { name: "Taylor avatar placeholder" })).toHaveTextContent("T");
    expect(screen.getByText('"Great visit"')).toBeInTheDocument();
    expect(screen.queryByText("Client feedback in 72 hours")).not.toBeInTheDocument();
    const replyButton = screen.getByRole("button", { name: "Reply" });
    expect(replyButton.querySelector("svg path")).toHaveAttribute("d", "M6 5L3 8L6 11M3.5 8H9.25C11.3211 8 13 9.67893 13 11.75V12");
    expect(screen.getByRole("button", { name: "Report review" }).firstElementChild).toHaveClass("underline", "text-[#8B6357]");
    fireEvent.click(replyButton);
    expect(screen.getByRole("button", { name: "Send" })).toHaveClass("h-[48px]", "w-full");
    expect(screen.getByRole("button", { name: "Cancel" }).firstElementChild).toHaveClass("font-comfortaa", "text-[13px]", "text-[#8B6357]", "underline");
    fireEvent.change(screen.getByRole("textbox", { name: "Reply to Taylor's review" }), { target: { value: "Thank you" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(replyGroomerReview).toHaveBeenCalledWith(7, { reply: "Thank you" }));
    expect(await screen.findByText("Thank you")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Report review" }));
    expect(screen.getByPlaceholderText("Share your reasons")).toBeInTheDocument();
  });
});
