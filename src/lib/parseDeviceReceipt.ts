// A receipt is a suggestion for the owner's review, never a ledger entry.
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function purchaseDate(text: string) {
  const dates = new Set<string>();
  function candidate(year: string, month: number, day: number) {
    const iso = [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
    const parsed = new Date(iso + "T00:00:00Z");
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(iso)) dates.add(iso);
  }
  for (const row of text.split("\n")) {
    if (/\b(?:expires?|expiry|valid until|return by|best before|due date|delivery|ship(?:ping|ped)?)\b/i.test(row)) continue;
    for (const [,y,m,d] of row.matchAll(/\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
      candidate(y, Number(m), Number(d));
    }
    for (const [,m,d,y] of row.matchAll(/\b([a-z]{3,9})\.? +(\d{1,2}),? +(20\d\d)\b/gi)) {
      const index = months.indexOf(m.toLowerCase().slice(0, 3));
      if (index >= 0) candidate(y, index + 1, Number(d));
    }
  }
  return dates.size === 1 ? [...dates][0] : null;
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
  const amount = cad && !/\b(?:refund(?:ed)?|void(?:ed)?|reversal)\b/i.test(text) && new Set(amounts).size === 1
    ? amounts[0] ?? null : null;
  const spend_date = purchaseDate(lines.join("\n"));
  // Never turn arbitrary OCR lines (addresses, cardholder names, etc.) into a note.
  return { amount, spend_date, currency: cad ? "CAD" : null, merchant: "", description: "", category: "other" as const };
}
