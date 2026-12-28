import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, it, expect, vi } from "vitest";
import { draftPrices } from "./rates";
import { localInput, type Dashboard } from "./requests";
import { RequestCards } from "./RequestCards";
import { NewRequest } from "./NewRequest";
import { PriceBook } from "./PriceBook";

const send = vi.hoisted(() => vi.fn());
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
