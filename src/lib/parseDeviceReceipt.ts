// A receipt is a suggestion for the owner's review, never a ledger entry.
const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function printedMonth(name: string) {
  const token = name.toLowerCase();
  if (token === "sept") return 9;
  return months.findIndex(month => token === month || token === month.slice(0, 3)) + 1;
}

function purchaseDate(text: string) {
  const dates = new Set<string>();
  function candidate(year: string, month: number, day: number) {
    if (!month) return;
    const iso = [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
    const parsed = new Date(iso + "T00:00:00Z");
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(iso)) dates.add(iso);
  }
  for (const row of text.split("\n")) {
    if (/\b(?:expires?|expiry|valid until|returns? (?:by|until|before|through)|best before|due date|payment due|arrival|delivery|ship(?:ping|ped)?)\b/i.test(row)) continue;
    for (const [,y,,m,d] of row.matchAll(/\b(20\d\d)([-/.])(\d{1,2})\2(\d{1,2})\b/g)) {
      candidate(y, Number(m), Number(d));
    }
    for (const [,m,d,y] of row.matchAll(/\b([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (20\d\d)\b/gi)) {
      candidate(y, printedMonth(m), Number(d));
    }
    for (const [,d,,m,y] of row.matchAll(/\b(\d{1,2})([ -])([a-z]{3,9})\.?\2(20\d\d)\b/gi)) {
      candidate(y, printedMonth(m), Number(d));
    }
  }
  return dates.size === 1 ? [...dates][0] : null;
}

// An invoice total can exceed the amount actually paid. Only an explicit
// zero remaining balance clears a balance-due line without owner review.
function needsPaymentReview(line: string) {
  if (/\b(?:refund(?:ed)?|void(?:ed)?|reversal|return transaction|estimate only|unpaid|not paid|partial payment|deposit paid|payment (?:pending|declined|failed))\b/i.test(line)) return true;
  const due = line.match(/\b(?:balance due|amount owing|amount due|total due|payment due)\b(.*)$/i);
  return !!due && !/^ *:? *(?:CAD *)?(?:(?:CA?)?\$ *)?0\.00(?: CAD)?$/i.test(due[1]);
}

export function parseDeviceReceipt(text: string) {
  const lines = text.replace(/[ \t]+/g, " ").split(/\r?\n/).map(line => line.trim());
  // A bare dollar sign does not establish CAD. Conflicting totals or currencies
  // need an owner decision rather than guessing based on location or font size.
  const cad = /(?:\bCAD\b|\bCA\$|\bC\$)/i.test(text)
    && !/(?:\b(?:USD|EUR|AUD|NZD|GBP|CNY|JPY|MXN|HKD|INR|CHF|SGD)\b|(?:US|AU|HK|NZ)\$|[€£¥₹])/i.test(text);
  const totals = lines.filter(line => /^(?:(?:grand|order|transaction|invoice) )?total\b|^amount paid\b/i.test(line)
    && !/^total (?:items?|savings?|discounts?|tax(?:es)?|points?|change|quantity)\b/i.test(line));
  const amounts = totals.map(line => {
    const match = line.match(/^(?:(?:(?:grand|order|transaction|invoice) )?total(?: (?:paid|due|amount))?|amount paid) *:? *(?:CAD *)?(?:(?:CA?)?\$ *)?([0-9]{1,6}|[1-9][0-9]{0,2},[0-9]{3})(\.[0-9]{2})(?: CAD)?$/i);
    if (!match) return null;
    const value = match[1].replace(",", "") + match[2];
    return Number(value) > 0 ? value : null;
  });
  const amount = cad && !lines.some(needsPaymentReview) && new Set(amounts).size === 1
    ? amounts[0] ?? null : null;
  const spend_date = purchaseDate(lines.join("\n"));
  // Never turn arbitrary OCR lines (addresses, cardholder names, etc.) into a note.
  return { amount, spend_date, currency: cad ? "CAD" : null, merchant: "", description: "", category: "other" as const };
}
