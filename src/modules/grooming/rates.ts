import type { Rate, Extra, Dashboard } from "./requests";

type Heading = Pick<Rate, "service" | "pet" | "breed">;
const empty: Heading = { service: 0, pet: "", breed: "" };
const normalize = (text: string) =>
  text.trim().replace(/\s+/g, " ").toLowerCase();

// A heading can cover several rows. Reject unknown qualifiers rather than
// silently quoting a breed-specific or discounted price for every pet.
function heading(
  text: string,
  previous: Heading,
  services: Dashboard["services"]
): Heading | null {
  const breed = text.match(/^breed\s*:\s*([\p{L}][\p{L} .'-]{0,119})$/iu);
  if (breed && previous.pet && previous.service) {
    return { ...previous, breed: breed[1] };
  }

  const label = normalize(text).replace(/:$/, "");
  const species = label.match(/\b(dog|cat)s?\b/g) ?? [];
  if (species.length > 1) return null;
  const pet = species[0]?.slice(0, 3) ?? previous.pet;
  const serviceLabel = label
    .replace(/^(?:dogs?|cats?)\b\s*:?\s*|\s*\b(?:dogs?|cats?)$/g, "")
    .trim();
  if (!serviceLabel && species.length) {
    return { ...empty, pet, service: previous.pet ? 0 : previous.service };
  }
  const matches = services.filter(({ name }) => {
    const key = normalize(name);
    return key === serviceLabel || key === label;
  });
  return matches.length === 1
    ? { service: matches[0].id, pet, breed: "" }
    : null;
}

export function draftPrices(text: string, services: Dashboard["services"]) {
  const prices: Rate[] = [],
    extras: Extra[] = [],
    skipped: string[] = [];
  let context = empty;
  const skip = (raw: string) => {
    skipped.push(raw);
    context = empty;
  };

  for (const raw of text.split(/\r?\n/)) {
    const row = raw.trim().replace(/[–—]/g, "-");
    if (!row) continue;
    if (!row.includes("$")) {
      const next = heading(row, context, services);
      if (next) context = next;
      else skip(raw);
      continue;
    }

    const amount = row.match(/\$\s*(\d{1,4}(?:\.\d{1,2})?)$/);
    if (
      !amount ||
      row.indexOf("$") !== amount.index ||
      Number(amount[1]) <= 0 ||
      Number(amount[1]) > 9999
    ) {
      skip(raw);
      continue;
    }
    const price = amount[1];
    const description = row.slice(0, amount.index).trim();
    const extra = description.match(/^(?:add[- ]?on|extra)[: -]+(.+)$/i);
    if (extra) {
      const label = extra[1].trim();
      if (label && label.length <= 80) extras.push({ label, price });
      else skipped.push(raw);
      continue;
    }
    const tier = description.match(
      /(?:^|\s)(\d{1,4}(?:\.\d{1,2})?)\s*(?:-\s*(\d{1,4}(?:\.\d{1,2})?)|(\+))\s*(lbs?|kg|cm|in)$/i
    );
    const basis = tier ?? description.match(/(?:^|\s)flat(?: fee)?$/i);
    if (!basis) {
      skip(raw);
      continue;
    }
    const prefix = description.slice(0, basis.index).trim();
    const next = prefix ? heading(prefix, context, services) : context;
    const low = tier?.[1] ?? "0",
      high = tier?.[2] ?? null;
    if (
      !next?.pet ||
      !next.service ||
      Number(low) > 9999 ||
      (high !== null && (Number(high) <= Number(low) || Number(high) > 9999))
    ) {
      skip(raw);
      continue;
    }
    context = next;
    prices.push({
      ...context,
      unit: tier ? tier[4].toLowerCase().replace(/^lb$/, "lbs") : "flat",
      low,
      high,
      price,
    });
  }
  return { prices, extras, skipped };
}

/** Mirror provider setup validation so a repeated scan identifies the rows to edit. */
export function rateConflict(prices: Rate[]): string | null {
  const groups = new Map<string, number[]>();
  for (const [i, row] of prices.entries()) {
    if (row.high !== null && Number(row.high) <= Number(row.low)) {
      return (
        "Rate " + (i + 1) + " needs an upper limit above its starting value."
      );
    }
    const key = JSON.stringify([
      row.service,
      row.pet,
      row.breed.trim().toLowerCase(),
    ]);
    const group = groups.get(key) ?? [];
    for (const j of group) {
      const prev = prices[j];
      const pair = "Rates " + (j + 1) + " and " + (i + 1);
      if (prev.unit !== row.unit) {
        return (
          pair + " must use the same unit for this service, pet and breed."
        );
      }
      if (
        (prev.high === null || Number(prev.high) > Number(row.low)) &&
        (row.high === null || Number(row.high) > Number(prev.low))
      ) {
        return pair + " overlap. Edit a range or remove a duplicate.";
      }
    }
    group.push(i);
    groups.set(key, group);
  }
  return null;
}
