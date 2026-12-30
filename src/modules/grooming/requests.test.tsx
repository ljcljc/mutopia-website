import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { setLanguage } from "@/i18n/language";
import { MemoryRouter } from "react-router-dom";
import { afterEach, it, expect, vi } from "vitest";
import { draftPrices } from "./rates";
import { localInput, type Dashboard } from "./requests";
import { RequestCards } from "./RequestCards";
import { NewRequest } from "./NewRequest";
import { PriceBook } from "./PriceBook";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/readOnDevice", () => ({ readPriceText: vi.fn() }));
vi.mock("@/lib/http", () => ({ http: { post: send } }));
vi.mock("@/lib/api", () => ({ getPaymentSessionRedirectUrl: () => null }));
const data: Dashboard = {
  services: [{ id: 1, name: "Bath" }],
  areas: [{ id: 1, city: "Richmond" }],
  defaults: ["home"],
  provider: null,
  hosting: true,
  travel: true,
  name: "Test",
  inbox: [],
  mine: [],
  claims: [],
  pets: [
    {
      id: 1,
      name: "Maple",
      breed: "Lab",
      pet_type: "dog",
      weight_unit: "kg",
      weight_value: "12",
    },
  ],
};
const run = async (task: () => Promise<string>) => {
  await task();
};
afterEach(() => {
  cleanup();
  setLanguage("en");
  vi.clearAllMocks();
});
it("reads ranges and extras into drafts and keeps unclear amounts out", () => {
  const result = draftPrices(
    "Dog Bath\n0-10 kg $35\n10+ kg $55\nAdd-on: Nails $7\n20+ kg $45 or $80",
    data.services
  );
  expect(result.prices.map((x) => [x.low, x.high, x.price])).toEqual([
    ["0", "10", "35"],
    ["10", null, "55"],
  ]);
  expect(result.extras).toEqual([{ label: "Nails", price: "7" }]);
  expect(result.skipped).toHaveLength(1);
});
it("uses Pacific time", () =>
  expect(localInput("2026-07-12T17:00:00Z")).toBe("2026-07-12T10:00"));
it("can combine a studio with home service without submitting prices automatically", () => {
  render(<PriceBook data={data} run={run} />);
  fireEvent.click(screen.getByText("Studio"));
  fireEvent.click(screen.getByText("Add a rate"));
  expect(screen.getByLabelText("Public listing name")).toBeTruthy();
  expect(screen.getByLabelText("Price · CAD")).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});
const secondPet = { ...data.pets[0], name: "Clover", id: 42, breed: "Spaniel" };

it("does not silently replace a missing pet when the household refreshes", () => {
  const form = (pets: Dashboard["pets"]) => (
    <MemoryRouter>
      <NewRequest data={{ ...data, pets }} initialPet={42} places={[]} run={run} visit={false} claimId={0} />
    </MemoryRouter>
  );
  const page = render(form([...data.pets, secondPet]));
  expect(screen.getByDisplayValue("Spaniel")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Special requests"), { target: { value: "Clover only" } });
  fireEvent.click(screen.getByRole("checkbox"));
  page.rerender(form(data.pets));
  expect(screen.queryByRole("button", { name: "Request quotes" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Choose Maple/ }));
  expect(screen.getByDisplayValue("Lab")).toBeTruthy();
  expect(screen.queryByDisplayValue("Clover only")).toBeNull();
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it("resets private notes and sharing consent when switching pets", () => {
  render(
    <MemoryRouter>
      <NewRequest data={{ ...data, pets: [...data.pets, secondPet] }} places={[]} run={run} visit={false} claimId={0} />
    </MemoryRouter>
  );
  fireEvent.change(screen.getByLabelText("Special requests"), { target: { value: "Maple only" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByLabelText("Pet"), { target: { value: "42" } });
  expect(screen.queryByDisplayValue("Maple only")).toBeNull();
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  expect(screen.getByDisplayValue("Spaniel")).toBeTruthy();
});

it("allows an unchanged retry after a lost response and explains the existing receipt", async () => {
  const result = vi.fn();
  const capture = async (task: () => Promise<string>) => {
    try { result(await task()); } catch { /* The page displays the error above the form. */ }
  };
  send.mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ data: { id: 97, replayed: true } });
  render(
    <MemoryRouter>
      <NewRequest data={{ ...data, home: { address: "Test street", service_area_id: 1, postal_code: "X0X 0X0" } }}
        places={[]} run={capture} visit={false} claimId={0} />
    </MemoryRouter>
  );
  fireEvent.change(screen.getByLabelText("Service"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText(/Preferred date/), { target: { value: "2027-01-02T14:30" } });
  fireEvent.click(screen.getByRole("checkbox"));
  const button = screen.getByRole("button", { name: /Request quotes/ });
  fireEvent.click(button);
  expect((await screen.findByRole("link", { name: "My requests" })).getAttribute("href"))
    .toBe("/grooming/requests?tab=mine");
  fireEvent.click(button);
  await waitFor(() => expect(result).toHaveBeenCalledWith(expect.stringMatching(/#97.*already/i)));
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][1]).toEqual(send.mock.calls[1][1]);
});

it("a wallet link submits only to its location with an unredeemed coupon", async () => {
  send.mockResolvedValue({ data: { id: 8 } });
  render(
    <MemoryRouter>
      <NewRequest
        data={{
          ...data,
          claims: [
            {
              id: 5,
              pet: 1,
              title: "Bath offer",
              target: 2,
              expires: "2027-02-01T01:00:00Z",
            },
          ],
        }}
        places={[
          {
            id: 2,
            modes: ["studio"],
            name: "Test studio",
            city: "Richmond",
            reviews: 0,
            favorite: false,
            rating: null,
          },
        ]}
        run={run}
        visit
        claimId={5}
      />
    </MemoryRouter>
  );
  fireEvent.change(screen.getByLabelText("Service"), {
    target: { value: "1" },
  });
  fireEvent.change(screen.getByLabelText(/Preferred date/), {
    target: { value: "2027-01-02T14:30" },
  });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: /Request appointment/ }));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0]).toEqual([
    "/api/grooming-requests/new",
    expect.objectContaining({ target: 2, mode: "studio", claim: 5, pet: 1 }),
  ]);
});
function couponRequest(pet = 1, visit = true) {
  send.mockResolvedValue({ data: { id: 9 } });
  render(
    <MemoryRouter>
      <NewRequest
        data={{
          ...data,
          claims: [
            { id: 5, pet, target: 2, title: "Bath offer", expires: "2027-06-10T17:00:00Z" },
          ],
        }}
        places={[
          { id: 2, modes: ["studio"], name: "Studio", city: "Richmond", reviews: 0, favorite: false, rating: null },
        ]}
        run={run}
        visit={visit}
        claimId={5}
      />
    </MemoryRouter>
  );
}

it("only links a coupon to a visit before expiry, in Pacific time", async () => {
  couponRequest();
  fireEvent.change(screen.getByLabelText("Service"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("checkbox"));
  const time = screen.getByLabelText(/Preferred date/);
  const book = screen.getByRole("button", { name: /Request appointment/ });
  fireEvent.change(time, { target: { value: "2027-06-10T10:00" } });
  expect(screen.getByRole("alert").textContent).toMatch(/earlier time/i);
  expect(book.hasAttribute("disabled")).toBe(true);
  fireEvent.submit(book.closest("form")!);
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(time, { target: { value: "2027-06-10T09:59" } });
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(book);
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][1]).toMatchObject({ claim: 5, pet: 1 });
});

it("allows a later visit without redeeming or silently dropping a coupon", async () => {
  couponRequest();
  fireEvent.change(screen.getByLabelText("Service"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByLabelText(/Preferred date/), { target: { value: "2027-06-11T10:00" } });
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/Link a coupon/), { target: { value: "" } });
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Request appointment/ }));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][1]).toMatchObject({ claim: null, target: 2 });
});

it("never substitutes a different pet when the wallet pet is unavailable", () => {
  couponRequest(99);
  expect(screen.getByRole("link", { name: "My Coupons" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Request appointment/ })).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it("does not carry a wallet location or pet into the at-your-door tab", () => {
  couponRequest(1, false);
  expect(screen.getByText("At your door grooming")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Request quotes/ })).toBeTruthy();
  expect(screen.queryByText("Studio")).toBeNull();
  expect(screen.queryByLabelText(/Link a coupon/)).toBeNull();
  expect(screen.getByLabelText("Pet").hasAttribute("disabled")).toBe(false);
});

function visitCard(status: string, state: string, inbox = false, pets = data.pets, hidden = false, canConfirm?: boolean) {
  const job = {
    id: 12, service: "Bath", city: "Burnaby", location: "Cloud Studio",
    time: "2027-02-07T19:00:00Z", closes: "2027-02-03T19:00:00Z",
    mode: "studio" as const, pet_id: hidden ? undefined : 1, state, claim: { title: "Bath coupon", status },
    details: hidden ? {} : { name: "Maple", breed: "Lab", weight: "12", unit: "kg", notes: "", pet_type: "dog" },
    quotes: [], waiting: 0, can_confirm: canConfirm,
  };
  render(
    <MemoryRouter>
      <RequestCards inbox={inbox} run={run} data={{ ...data, pets, mine: [job], inbox: [job] }} go={() => {}} />
    </MemoryRouter>
  );
}

it("keeps Decline but hides confirmation for a stale location", async () => {
  visitCard("active", "open", true, data.pets, true, false);
  expect(screen.queryByRole("button", { name: "Confirm this time" })).toBeNull();
  expect(screen.getByText(/no longer matches your location/)).toBeTruthy();
  expect(screen.queryByText("Maple")).toBeNull();
  send.mockResolvedValueOnce({ data: { state: "declined" } });
  fireEvent.click(screen.getByRole("button", { name: "Decline" }));
  await waitFor(() => expect(send).toHaveBeenCalledWith("/api/grooming-requests/12/decision", { action: "decline" }));
  expect(send).toHaveBeenCalledTimes(1);
});

it.each([["confirmed", false], ["open", undefined]] as const)(
  "never offers a decline action for a hidden %s visit without an explicit decline-only state",
  (state, canConfirm) => {
    visitCard("active", state, true, data.pets, true, canConfirm);
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Confirm this time" })).toBeNull();
  }
);

it.each(["expired", "redeemed", "revoked"])("does not invite redemption of a %s coupon", (status) => {
  visitCard(status, "confirmed");
  expect(screen.getByText(/Bath coupon/).textContent).toContain(status);
  expect(screen.queryByText(/Redeem separately/i)).toBeNull();
  expect(screen.getByRole("link", { name: "My Coupons" }).getAttribute("href")).toBe("/account/offers?view=coupons");
  expect(send).not.toHaveBeenCalled();
});

it("separates an expired booking from an active coupon in the wallet", () => {
  visitCard("active", "expired");
  expect(screen.getByText(/didn’t confirm in time/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "My Coupons" })).toBeTruthy();
  expect(screen.queryByText(/Redeem separately/i)).toBeNull();
  expect(screen.queryByRole("link", { name: "Open handoff QR" })).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it("gives a confirmed owner a wallet and handoff without exposing either to the salon", () => {
  visitCard("active", "confirmed");
  expect(screen.getByRole("link", { name: "My Coupons" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open handoff QR" }).getAttribute("href")).toBe("/grooming/store-qr?pet_id=1");
  cleanup();
  visitCard("active", "confirmed", true);
  expect(screen.queryByRole("link", { name: "My Coupons" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Open handoff QR" })).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it.each([true, false])("keeps only the confirmed visit and coupon history when private details are hidden (inbox=%s)", (inbox) => {
  visitCard("active", "confirmed", inbox, data.pets, true);
  expect(screen.getByText("Bath")).toBeTruthy();
  expect(screen.getByText(/Pet details are no longer shared/)).toBeTruthy();
  expect(screen.getByText(/Bath coupon/)).toBeTruthy();
  expect(screen.queryByText(/Maple|Pay in person|at checkout/)).toBeNull();
  expect(screen.queryByRole("link", { name: "Open handoff QR" })).toBeNull();
});

it("keeps the visit and wallet but removes handoff when a matching pet is no longer active", () => {
  visitCard("active", "confirmed", false, [{ ...data.pets[0], id: 77 }]);
  expect(screen.queryByRole("link", { name: "Open handoff QR" })).toBeNull();
  expect(screen.getByText(/no longer available for this visit/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "My Coupons" })).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it("reviewing a quote does not start a payment", () => {
  const job = {
    id: 1,
    service: "Bath",
    time: "2027-01-02T19:00:00Z",
    closes: "2027-01-02T19:00:00Z",
    city: "Burnaby",
    mode: "home" as const,
    state: "open",
    details: {
      name: "Maple",
      breed: "Lab",
      weight: "12",
      unit: "kg",
      notes: "",
      pet_type: "dog",
    },
    waiting: 3,
    quotes: [
      {
        id: 5,
        name: "Sky",
        note: "",
        time: "2027-01-02T19:00:00Z",
        parts: { base: "20", extras: [] },
        totals: { payable_amount: "21", gst_amount: "1" },
      },
    ],
  };
  render(
    <MemoryRouter>
      <RequestCards
        inbox={false}
        run={run}
        data={{ ...data, mine: [job] }}
        go={() => {}}
      />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByText("Review quote"));
  expect(screen.getByText("Choose Sky · CA$21.00")).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it("shows ignored photo lines and requires manual confirmation of the draft", async () => {
  const { readPriceText } = await import("@/lib/readOnDevice");
  vi.mocked(readPriceText).mockResolvedValue(
    "Dog Bath\nBreed: Toy Poodle\n0-10 kg $70\n10+ kg $100 or $150"
  );
  render(<PriceBook data={data} run={run} />);
  fireEvent.change(screen.getByLabelText("Scan a price list"), {
    target: {
      files: [new File(["image"], "prices.jpg", { type: "image/jpeg" })],
    },
  });
  expect(await screen.findByText("Check unrecognized lines (1)")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain(
    "Added 1 draft rate and 0 extras."
  );
  expect(screen.getByRole("listitem").textContent).toBe("10+ kg $100 or $150");
  expect(screen.getByDisplayValue("Toy Poodle")).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  send.mockResolvedValue({ data: {} });
  fireEvent.click(screen.getByText(/Confirm services/));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][1].prices).toEqual([
    expect.objectContaining({
      breed: "Toy Poodle",
      price: "70",
      high: "10",
      low: "0",
      pet: "dog",
    }),
  ]);
});

it("flags overlapping rates, then accepts touching ranges", async () => {
  render(<PriceBook data={data} run={run} />);
  for (const price of [40, 50]) {
    fireEvent.click(screen.getByText("Add a rate"));
    fireEvent.change(screen.getAllByLabelText("Price · CAD").slice(-1)[0], {
      target: { value: String(price) },
    });
  }
  const save = screen.getByText(/Confirm services/);
  expect(screen.getByRole("alert").textContent).toMatch(
    /Rates 1 and 2 overlap/
  );
  expect(save.hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getAllByLabelText("Below")[0], {
    target: { value: "10" },
  });
  fireEvent.change(screen.getAllByLabelText("From")[1], {
    target: { value: "10" },
  });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(save.hasAttribute("disabled")).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it("keeps held quotes accessible without a second checkout", () => {
  const job = {
    id: 42, booking: 53, state: "quote_review", mode: "home" as const,
    time: "2027-01-02T19:00:00Z", closes: "2027-01-02T19:00:00Z",
    city: "Burnaby", service: "Bath", waiting: 0, quotes: [],
    details: { name: "Sky", pet_type: "dog", breed: "Lab", weight: "10", unit: "kg", notes: "" },
  };
  render(
    <MemoryRouter>
      <RequestCards inbox={false} run={run} data={{ ...data, mine: [job] }} go={() => {}} />
    </MemoryRouter>
  );
  expect(screen.getByText(/Please don’t pay again/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Order details" }).getAttribute("href")).toBe("/account/bookings/53");
  expect(screen.queryByText("Continue to secure payment")).toBeNull();
  expect(screen.queryByText(/Confirmed ·/)).toBeNull();
});

it.each([
  ["zh", "查找美容店或工作室", "选择服务地点并提交预约申请，到店付款。"],
  ["fr", "Trouver un salon ou un studio", "Choisissez un établissement et demandez un rendez-vous. Payez sur place."],
])("explains in-person payment before selecting a salon (%s)", (lang, title, payment) => {
  setLanguage(lang);
  render(<MemoryRouter><NewRequest data={data} places={[{ id: 7, name: "Cloud", city: "Burnaby", favorite: false, modes: ["studio"], rating: null, reviews: 0 }]} run={run} visit claimId={0} /></MemoryRouter>);
  expect(screen.getByRole("heading", { name: title })).toBeTruthy();
  expect(screen.getByText(payment)).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it("preserves a pet name that looks like a translated button", () => {
  setLanguage("fr");
  const pets = [{ ...data.pets[0], name: "Favorites" }];
  render(<MemoryRouter><NewRequest data={{...data,pets}} places={[]} initialPet={99} run={run} visit={false} claimId={0} /></MemoryRouter>);
  expect(screen.getByRole("button", { name: /Favorites/ })).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it.each([
  ["zh", "打开宠物二维码"],
  ["fr", "Afficher le code QR de l’animal"],
  ["en", "Open pet QR code"],
])("offers handoff rather than an empty search with no bookable salons (%s)", (lang, qr) => {
  setLanguage(lang);
  render(<MemoryRouter><NewRequest data={{...data,hosting:false,pets:[...data.pets,secondPet]}} places={[]} initialPet={42} visit run={run} claimId={0} /></MemoryRouter>);
  expect(screen.getByRole("link", {name:qr}).getAttribute("href")).toBe("/grooming/store-qr?pet_id=42");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(document.querySelector('a[href="/partner/join"]')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it("shows a host’s settings without forwarding a stale pet ID", () => {
  render(<MemoryRouter><NewRequest data={data} places={[]} initialPet={234} visit run={run} claimId={0} /></MemoryRouter>);
  expect(screen.getByRole("link", {name:"Open pet QR code"}).getAttribute("href")).toBe("/grooming/store-qr");
  expect(document.querySelector('a[href="/grooming/requests?tab=rates"]')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

it("keeps a coupon tied to its original location even if no listing is available", () => {
  render(<MemoryRouter><NewRequest data={data} places={[]} visit run={run} claimId={7} /></MemoryRouter>);
  expect(document.querySelector('a[href="/account/offers?view=coupons"]')).toBeTruthy();
  expect(screen.queryByRole("link", {name:"Open pet QR code"})).toBeNull();
  expect(send).not.toHaveBeenCalled();
});
it.each([null, 9])("requires an explicit decision if a manually linked coupon disappears (replacement %s)", async nextId => {
  const coupon = { id: 5, pet: 1, target: 2, title: "Bath offer", expires: "2027-06-10T17:00:00Z" };
  const visit = (claims: Dashboard["claims"]) => (
    <MemoryRouter>
      <NewRequest data={{ ...data, claims }}
        places={[{ id: 2, modes: ["studio"], name: "Studio", city: "Richmond", reviews: 0, favorite: false, rating: null }]}
        run={run} visit claimId={0} />
    </MemoryRouter>
  );
  send.mockResolvedValue({ data: { id: 9 } });
  const view = render(visit([coupon]));
  fireEvent.click(screen.getByRole("button", { name: "Book a visit" }));
  fireEvent.change(screen.getByLabelText("Service"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText(/Preferred date/), { target: { value: "2027-03-22T10:30" } });
  fireEvent.change(screen.getByLabelText("Special requests"), { target: { value: "Tidy paws" } });
  fireEvent.change(screen.getByLabelText(/Link a coupon/), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("checkbox"));
  view.rerender(visit(nextId ? [{ ...coupon, id: nextId, title: "Second offer" }] : []));
  const book = screen.getByRole("button", { name: /Request appointment/ });
  expect(book.hasAttribute("disabled")).toBe(true);
  fireEvent.submit(book.closest("form")!);
  expect(send).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toMatch(/no longer available/i);
  const picker = screen.getByLabelText(/Link a coupon/) as HTMLSelectElement;
  expect(picker.selectedOptions[0].disabled).toBe(true);
  expect(picker.value).toBe("5");
  fireEvent.change(picker, { target: { value: nextId ? String(nextId) : "" } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(book.hasAttribute("disabled")).toBe(false);
  fireEvent.click(book);
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(send.mock.calls[0][1]).toMatchObject({
    target: 2, claim: nextId, notes: "Tidy paws", pet: 1, time: "2027-03-22T10:30",
  });
});
