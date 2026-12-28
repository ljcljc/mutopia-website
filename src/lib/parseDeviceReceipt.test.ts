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
  it.each(["10 DEC 2025", "10-Dec-2025", "Dec. 10, 2025", "December 10th, 2025"])(
    "recognizes the printed purchase date %s", date => {
      const draft = parseDeviceReceipt(`Purchase ${date}\nTotal CAD 23.45\nReturn until Jan 9, 2026`);
      expect(draft.spend_date).toBe("2025-12-10");
      expect(draft.amount).toBe("23.45");
    },
  );
  it.each([
    "MARKET 10 2025", "Maybe 1, 2025", "31 Feb 2025", "2025-12/10", "10 Dec 2025\n2025-12-11",
    "Return before 2025-12-20", "Payment due 2025-12-20", "Estimated arrival Dec 20, 2025",
  ])("does not use a misleading receipt date from %s", text => {
    expect(parseDeviceReceipt(text).spend_date).toBeNull();
  });
  it.each([
    "Deposit paid $25.00", "Balance due CAD 75.00", "Amount owing: $10.00",
    "Partial payment", "Payment pending", "Payment declined", "Not paid", "Unpaid",
    "Total due CAD 100.00", "Return transaction", "Estimate only",
  ])("asks the owner to check the paid amount when the receipt says %s", line => {
    const draft = parseDeviceReceipt(`2025-12-10\nTotal CAD 100.00\n${line}`);
    expect(draft.spend_date).toBe("2025-12-10");
    expect(draft.amount).toBeNull();
  });
  it("allows a fully settled receipt without treating the return deadline as a purchase", () => {
    const draft = parseDeviceReceipt("2025-12-10\nTOTAL $23.45 CAD\nBalance due: $0.00\nReturn until 2026-01-10");
    expect([draft.spend_date, draft.amount]).toEqual(["2025-12-10", "23.45"]);
  });
});
