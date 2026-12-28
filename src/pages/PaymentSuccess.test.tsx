import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { getBookingDetail, getMembershipInfo, type BookingDetailOut } from "@/lib/api";
import PaymentSuccess from "./PaymentSuccess";

vi.mock("@/lib/api", () => ({ getBookingDetail: vi.fn(), getMembershipInfo: vi.fn().mockResolvedValue({ is_member: false }) }));

const booking = {
  id: 42,
  status: "pending",
  package_snapshot: { name: "Bath" },
  addons_snapshot: [{ name: "Teeth brushing" }],
  address_snapshot: { address: "123 Main Street", city: "Vancouver", province: "BC" },
  preferred_time_slots: [{ date: "2026-12-04", slot: "morning" }],
  package_amount: "80",
  addons_amount: "10",
  membership_fee: "0",
  discount_rate: "0",
  discount_amount: "7.25",
  coupon_amount: "5",
  payable_amount: "77.75",
  deposit_amount: "77.75",
  final_amount: "0",
} satisfies BookingDetailOut;

it("restores order details from the checkout return URL", async () => {
  vi.mocked(getBookingDetail).mockResolvedValueOnce(booking);

  render(
    <MemoryRouter initialEntries={["/success?session_id=checkout&booking_id=42"]}>
      <PaymentSuccess />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Bath + Teeth brushing")).toBeInTheDocument();
  expect(getBookingDetail).toHaveBeenCalledWith(42, "checkout");
  expect(screen.getByText("123 Main Street")).toBeInTheDocument();
  expect(screen.getByText(/2026\.12\.04/)).toBeInTheDocument();
  expect(screen.getByText("You saved $12.25")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Add membership" })).toBeInTheDocument();
});

it("shows only the matching check-in adjustment and its savings", async () => {
  vi.mocked(getBookingDetail).mockResolvedValueOnce({
    ...booking,
    checkout_adjustment: {
      display_items: [{ label: "Paw Treatment", amount: "3.00" }],
      savings: "0.30",
    },
  });

  render(
    <MemoryRouter initialEntries={["/success?session_id=cs_adjustment&booking_id=42"]}>
      <PaymentSuccess />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Check-in adjustment")).toBeInTheDocument();
  expect(getBookingDetail).toHaveBeenCalledWith(42, "cs_adjustment");
  expect(screen.getByText("Paw Treatment")).toBeInTheDocument();
  expect(screen.getByText("$3.00")).toBeInTheDocument();
  expect(screen.getByText("You saved $0.30")).toBeInTheDocument();
  expect(screen.queryByText(/Teeth brushing|123 Main Street|Next step|You saved \$12.25/)).not.toBeInTheDocument();
});

it.each([
  { daysLeft: 30, visible: true },
  { daysLeft: 31, visible: false },
])("sets membership visibility for $daysLeft days remaining", async ({ daysLeft, visible }) => {
  const now = Date.parse("2026-12-06T00:00:00Z");
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    vi.mocked(getBookingDetail).mockResolvedValueOnce(booking);
    vi.mocked(getMembershipInfo).mockResolvedValueOnce({
      is_member: true,
      end_at: new Date(now + daysLeft * 86_400_000).toISOString(),
    });

    render(
      <MemoryRouter initialEntries={["/success?session_id=checkout&booking_id=42"]}>
        <PaymentSuccess />
      </MemoryRouter>,
    );

    await screen.findByText("Bath + Teeth brushing");
    if (visible) {
      expect(await screen.findByRole("button", { name: "Add membership" })).toBeInTheDocument();
    } else {
      expect(screen.queryByRole("button", { name: "Add membership" })).not.toBeInTheDocument();
    }
  } finally {
    clock.mockRestore();
  }
});

it("never confirms a paid quote that requires manual review", async () => {
  vi.mocked(getBookingDetail).mockResolvedValueOnce({ ...booking, status: "quote_review" });
  const calls = vi.mocked(getMembershipInfo).mock.calls.length;
  render(
    <MemoryRouter initialEntries={["/success?session_id=checkout&booking_id=42"]}>
      <PaymentSuccess />
    </MemoryRouter>,
  );
  expect(screen.queryByText("Appointment confirmed")).toBeNull();
  expect(await screen.findByText("Appointment under review")).toBeInTheDocument();
  expect(screen.getByText(/Please don’t pay again/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View my requests" })).toHaveAttribute("href", "/grooming/requests?tab=mine");
  expect(screen.queryByText("Appointment confirmed")).toBeNull();
  expect(screen.queryByText("Add membership")).toBeNull();
  expect(getMembershipInfo).toHaveBeenCalledTimes(calls);
});

it("checks delayed confirmation without starting another payment", async () => {
  const quote = { ...booking, address_snapshot: { ...booking.address_snapshot, travel_mode: "home" } };
  vi.mocked(getBookingDetail)
    .mockResolvedValueOnce({ ...quote, status: "awaiting_payment" })
    .mockResolvedValueOnce({ ...quote, status: "quote_review" });
  render(
    <MemoryRouter initialEntries={["/success?session_id=checkout&booking_id=42"]}>
      <PaymentSuccess />
    </MemoryRouter>,
  );
  const checkAgain = await screen.findByRole("button", { name: "Check status again" });
  expect(screen.queryByText("Appointment confirmed")).toBeNull();
  fireEvent.click(checkAgain);
  expect(await screen.findByText("Appointment under review")).toBeInTheDocument();
  expect(screen.queryByText("Appointment confirmed")).toBeNull();
  expect(screen.queryByText("Check status again")).toBeNull();
});

it("does not claim a canceled quote was refunded without a receipt", async () => {
  vi.mocked(getBookingDetail).mockResolvedValueOnce({
    ...booking, status: "canceled", cancellation_refund_status: "review",
  });
  render(
    <MemoryRouter initialEntries={["/success?session_id=checkout&booking_id=42"]}>
      <PaymentSuccess />
    </MemoryRouter>,
  );
  expect(await screen.findByText("Refund under review")).toBeInTheDocument();
  expect(screen.getByText(/checking whether your payment was refunded/)).toBeInTheDocument();
  expect(screen.queryByText("Appointment confirmed")).toBeNull();
  expect(screen.queryByText("Service canceled and refunded")).toBeNull();
  expect(screen.queryByText("Add membership")).toBeNull();
});
