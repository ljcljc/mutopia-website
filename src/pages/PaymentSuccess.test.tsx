import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { getBookingDetail, type BookingDetailOut } from "@/lib/api";
import PaymentSuccess from "./PaymentSuccess";

vi.mock("@/lib/api", () => ({ getBookingDetail: vi.fn() }));

it("restores order details from the checkout return URL", async () => {
  vi.mocked(getBookingDetail).mockResolvedValueOnce({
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
  } satisfies BookingDetailOut);

  render(
    <MemoryRouter initialEntries={["/success?session_id=checkout&booking_id=42"]}>
      <PaymentSuccess />
    </MemoryRouter>,
  );

  expect(await screen.findByText("Bath + Teeth brushing")).toBeInTheDocument();
  expect(getBookingDetail).toHaveBeenCalledWith(42);
  expect(screen.getByText("123 Main Street")).toBeInTheDocument();
  expect(screen.getByText(/2026\.12\.04/)).toBeInTheDocument();
  expect(screen.getByText("You saved $12.25")).toBeInTheDocument();
});
