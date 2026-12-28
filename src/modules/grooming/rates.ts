import type { Rate, Extra, Dashboard } from "./requests";
// Only prefill rows that can be read unambiguously. A person reviews every row.
export function draftPrices(text: string, services: Dashboard["services"]) {
  const prices: Rate[] = [],
    extras: Extra[] = [],
    skipped: string[] = [];
  let service = 0,
    pet = "";
  for (const raw of text.split(/\r?\n/)) {
    const row = raw.trim().replace(/[–—]/g, "-");
    if (!row) continue;
    const matches = services.filter((s) =>
      row.toLowerCase().includes(s.name.toLowerCase())
    );
    if (matches.length) service = matches.length === 1 ? matches[0].id : 0;
    const species = row.match(/\b(cat|dog)s?\b/i);
    if (species) pet = species[1].toLowerCase();
    const amount = row.match(/\$\s*(\d{1,4}(?:\.\d{1,2})?)\s*$/);
    if (!amount || row.split("$").length !== 2) {
      if (/\d/.test(row)) skipped.push(raw);
      continue;
    }
    const description = row.slice(0, amount.index).trim();
    if (/^(?:add[- ]?on|extra)\s*[: -]/i.test(description)) {
      const label = description.replace(
        /^(?:add[- ]?on|extra)\s*[: -]+\s*/i,
        ""
      );
      if (label) extras.push({ label, price: amount[1] });
      else skipped.push(raw);
      continue;
    }
    const tier = description.match(
      /(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?)|(\+))\s*(lbs?|kg|cm|in)\s*$/i
    );
    if (
      !pet ||
      !service ||
      !tier ||
      /\d/.test(description.slice(0, tier.index))
    ) {
      skipped.push(raw);
      continue;
    }
    prices.push({
      pet,
      service,
      breed: "",
      unit: tier[4].toLowerCase().replace(/^lb$/, "lbs"),
      low: tier[1],
      high: tier[2] ?? null,
      price: amount[1],
    });
  }
  return { prices, extras, skipped };
}
