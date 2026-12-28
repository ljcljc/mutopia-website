import { expect, it } from "vitest";
import { draftPrices, rateConflict } from "./rates";

const services = [
  { id: 1, name: "Bath" },
  { id: 2, name: "Bath & Brush" },
  { id: 3, name: "Full Grooming" },
];
const scan = (text: string) => draftPrices(text, services);

it("keeps explicit breed tiers separate from general rates", () => {
  const result = scan(
    "Dog Bath\nBreed: Toy Poodle\n0-10 lb $65\n10+ lbs $80\nDog Bath\n0+ kg $40"
  );
  expect(result.prices.map((p) => [p.breed, p.price])).toEqual([
    ["Toy Poodle", "65"],
    ["Toy Poodle", "80"],
    ["", "40"],
  ]);
  expect(result.skipped).toEqual([]);
});

it("matches the full service name and reads shoulder height and flat fees", () => {
  const result = scan(
    "Dogs: Bath & Brush\n0–40 cm $49.50\n40+ cm $70\nCat Full Grooming flat fee $89"
  );
  expect(result.prices.map((p) => [p.service, p.pet, p.unit, p.price])).toEqual(
    [
      [2, "dog", "cm", "49.50"],
      [2, "dog", "cm", "70"],
      [3, "cat", "flat", "89"],
    ]
  );
});

it("does not turn a breed or an unknown service into a generic rate", () => {
  for (const text of [
    "Poodle",
    "Dog Poodle Bath",
    "Full Grooming for puppies",
    "Cats & dogs",
    "Cat coat repair",
    "Dog Bath from",
    "Dog Bathing",
    "Breed:",
  ]) {
    const result = scan("Dog Bath\n" + text + "\n0-10 kg $80");
    expect(result.prices, text).toEqual([]);
    expect(result.skipped).toContain("0-10 kg $80");
  }
});

it("does not use add-on names as pet or service headings", () => {
  const result = scan(
    "Dogs\nBath\n0-10 kg $45\nExtra: Cat Full Grooming $9\n10+ kg $60"
  );
  expect(result.extras).toEqual([{ label: "Cat Full Grooming", price: "9" }]);
  expect(result.prices.map((p) => [p.pet, p.service, p.price])).toEqual([
    ["dog", 1, "45"],
    ["dog", 1, "60"],
  ]);
});

it("leaves ambiguous and invalid OCR lines for manual review", () => {
  for (const line of [
    "Dog Bath -5-10 kg $20",
    "Dog Bath 10–10 kg $20",
    "Dog Bath 10-5 kg $50",
    "Dog Bath 0-10 kg $40 or $55",
    "Dog Bath 0-10 kg $0",
    "Extra: Nails $0",
    "Dog Bath 0-10 kg $10000",
    "Dog Bath 0.001-9 kg $19",
    "Dog Bath 10+ kg $19.999",
    "Dog Bath 0-10 kg from $88",
    "Dog Bath 0-10 kg -$60",
    "Dog Bath toy 0+ kg $10",
  ]) {
    const result = scan(line);
    expect(result, line).toEqual({ prices: [], extras: [], skipped: [line] });
  }
});

it("never guesses between two identical service labels", () => {
  const result = draftPrices("Dog Bath 0+ kg $8", [
    ...services,
    { id: 7, name: "BATH" },
  ]);
  expect(result.prices).toEqual([]);
  expect(result.skipped).toHaveLength(1);
});
it("groups by service, species and breed before checking units and limits", () => {
  const [base] = scan("Dog Bath 0+ kg $42").prices;
  const custom = { ...base, breed: "Toy Poodle", unit: "cm" };
  expect(
    rateConflict([
      base,
      custom,
      { ...custom, pet: "cat" },
      { ...custom, service: 3 },
    ])
  ).toBeNull();
  expect(
    rateConflict([
      base,
      custom,
      { ...custom, breed: " TOY poodle ", unit: "kg" },
    ])
  ).toMatch(/Rates 2 and 3.*unit/);
  expect(rateConflict([{ ...base, low: "9", high: "7" }])).toMatch(
    /Rate 1.*upper limit/
  );
  expect(
    rateConflict([
      { ...base, low: "10" },
      { ...base, high: "10" },
    ])
  ).toBeNull();
});
