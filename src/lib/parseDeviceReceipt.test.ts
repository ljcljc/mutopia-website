import { describe, expect, it } from "vitest";
import { parseDeviceReceipt } from "./parseDeviceReceipt";

describe("receipt drafts from on-device text", () => {
  it("ignores subtotals, discounts, change, addresses and private details", () => {
    const receipt = "TEST PET SHOP\n123 Example Way\nPurchase 2025-12-10\nSubtotal 20.00\nTax 3.45\nTOTAL CAD $23.45\nTotal savings $2.99\nChange 1.55";
    expect(parseDeviceReceipt(receipt)).toEqual({
      currency: "CAD", amount: "23.45", spend_date: "2025-12-10", merchant: "", description: "", category: "other",
    });
  });
  it.each(["Grand total: CA$1,000.55", "Amount paid $1000.55 CAD", "Order Total CAD 1000.55"])(
    "accepts an explicit amount with %s", line => {
      expect(parseDeviceReceipt(line).amount).toBe("1000.55");
    },
  );
  it.each([
    "Total $10.00", "CAD\nTotal USD $10.00", "Total CA$2.00\nSubtotal US$1.00",
    "Total CAD 10.00\nAmount paid CAD 12.00", "CAD\nRefund\nTotal $4.00",
    "Subtotal CAD $10.00", "Total 1O.00 CAD", "Total CAD $1.000", "CAD\nTotal tax $1.00",
    "Total CAD 0.00", "Total CAD 12,42", "Total CAD 1e3", "Total CAD -5.00",
  ])("leaves an ambiguous total blank for %s", line => {
    expect(parseDeviceReceipt(line).amount).toBeNull();
  });
  it("does not invent a date when formats or days conflict", () => {
    expect(parseDeviceReceipt("01/02/2025").spend_date).toBeNull();
    expect(parseDeviceReceipt("2025-02-30").spend_date).toBeNull();
    expect(parseDeviceReceipt("2025-01-01\n2025-01-02").spend_date).toBeNull();
    expect(parseDeviceReceipt("Dec 10, 2025\nReturn by 2026/01/10").spend_date).toBe("2025-12-10");
  });
});
