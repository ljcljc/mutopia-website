import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setLanguage } from "@/i18n/language";
import { HttpError } from "@/lib/http";
import RequestsPage from "./RequestsPage";

const { get, post, account } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  account: { userInfo: { id: "current" } },
}));
vi.mock("@/lib/http", async (load) => ({
  ...(await load<typeof import("@/lib/http")>()),
  http: { get, post },
}));
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: Object.assign(
    (read: (s: typeof account) => unknown) => read(account),
    {
      getState: () => account,
    }
  ),
}));
vi.mock("@/components/auth/LoginModal", () => ({ LoginModal: () => null }));
vi.mock("@/lib/api", () => ({ getPaymentSessionRedirectUrl: vi.fn() }));

const pet = {
  id: 5,
  name: "Maple",
  breed: "Lab",
  pet_type: "dog",
  weight_unit: "kg",
};
const row = {
  id: 23,
  service: "Bath",
  mode: "studio",
  location: "Cedar Studio",
  city: "Burnaby",
  time: "2027-03-01T18:00:00Z",
  closes: "2027-02-25T18:00:00Z",
  state: "open",
  details: { ...pet, notes: "Fixture note", weight: "12", unit: "kg" },
  pet_id: pet.id,
  claim: { title: "Bath coupon", status: "active" },
  quotes: [],
  waiting: 0,
};
function dashboard(state = "open", hidden = false) {
  const visit = {
    ...row,
    state,
    ...(hidden ? { pet_id: undefined, details: {} } : {}),
  };
  return {
    hosting: true,
    travel: false,
    provider: null,
    name: "Fixture",
    pets: hidden ? [] : [pet],
    services: [],
    areas: [],
    defaults: [],
    claims: [],
    mine: [visit],
    inbox: ["withdrawn", "expired", "declined"].includes(state) ? [] : [visit],
  };
}
let current: ReturnType<typeof dashboard> | ReturnType<typeof homeDashboard> = dashboard();
let offline = false;
let directoryOffline = false;

function open(tab: "mine" | "inbox" = "mine") {
  render(
    <MemoryRouter initialEntries={["/grooming/requests?tab=" + tab]}>
      <RequestsPage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  account.userInfo.id = "current";
  offline = false;
  directoryOffline = false;
  current = dashboard();
  vi.stubGlobal("scrollTo", vi.fn());
  get.mockImplementation(async (path: string) => {
    if (offline) throw new Error("offline");
    if (path.endsWith("/locations")) return { data: [] };
    if (!path.endsWith("/dashboard")) throw new Error("Unexpected read");
    return { data: current };
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  setLanguage("en");
});

it("reads back a confirmed visit when the owner loses the withdrawal race", async () => {
  open();
  const button = await screen.findByRole("button", {
    name: "Withdraw request",
  });
  current = dashboard("confirmed");
  post.mockRejectedValueOnce(
    new HttpError("conflict", 409, "", { detail: "Request no longer open." })
  );
  fireEvent.click(button);
  expect(
    await screen.findByRole("link", { name: "Open handoff QR" })
  ).toBeTruthy();
  expect(screen.queryByText("Withdraw request")).toBeNull();
  expect(screen.getByRole("alert").textContent).toMatch(/no longer open/i);
  expect(screen.queryByText("Request withdrawn.")).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
});

it.each(["Confirm this time", "Decline"])(
  "clears the salon card after a lost %s reply",
  async (name) => {
    open("inbox");
    const button = await screen.findByRole("button", { name });
    current = dashboard("withdrawn");
    post.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByText(/Fixture note/)).toBeNull());
    expect(screen.queryByText("Confirm this time")).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/latest status/i);
    expect(post).toHaveBeenCalledTimes(1);
  }
);

it.each([true, false])(
  "offers a read-only retry after an offline refresh (acknowledged: %s)",
  async (ok) => {
    open("inbox");
    const button = await screen.findByRole("button", {
      name: "Confirm this time",
    });
    current = dashboard("confirmed");
    offline = true;
    if (ok) post.mockResolvedValueOnce({ data: { state: "confirmed" } });
    else post.mockRejectedValueOnce(new Error("no response"));
    fireEvent.click(button);
    expect((await screen.findByRole("alert")).textContent).toMatch(/refresh/i);
    expect(screen.queryByText("Confirm this time")).toBeNull();
    expect(!!screen.queryByText(/Visit confirmed/)).toBe(ok);
    fireEvent.click(screen.getByRole("button", { name: "Refresh requests" }));
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Refresh requests",
          }) as HTMLButtonElement
        ).disabled
      ).toBe(false)
    );
    expect(screen.queryByText("Requests updated.")).toBeNull();
    offline = false;
    fireEvent.click(screen.getByRole("button", { name: "Refresh requests" }));
    expect(await screen.findByText("#23 · confirmed")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  }
);

it("never offers an invalid decision on a redacted open request", async () => {
  current = dashboard("open", true);
  open();
  expect(
    await screen.findByText("Pet details are no longer shared for this visit.")
  ).toBeTruthy();
  expect(screen.queryByText("Withdraw request")).toBeNull();
  expect(screen.queryByText(/Reply by/)).toBeNull();
});

it("does not read a replacement account after a late failed decision", async () => {
  open();
  const button = await screen.findByRole("button", {
    name: "Withdraw request",
  });
  post.mockImplementationOnce(async () => {
    account.userInfo.id = "other";
    throw new Error("late");
  });
  fireEvent.click(button);
  await waitFor(() =>
    expect((button as HTMLButtonElement).closest("fieldset")?.disabled).toBe(
      false
    )
  );
  expect(get.mock.calls.map(([url]) => url)).toEqual(["/api/grooming-requests/dashboard"]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("retains the reason when a slot was taken and the salon can still decline", async () => {
  open("inbox");
  const button = await screen.findByRole("button", {
    name: "Confirm this time",
  });
  post.mockRejectedValueOnce(
    new HttpError("taken", 409, "", {
      detail: "That time was just taken. Please choose another time.",
    })
  );
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toMatch(
    /time was just taken/i
  );
  expect(screen.getByRole("button", { name: "Decline" })).toBeTruthy();
  expect(get.mock.calls.map(([url]) => url)).toEqual([
    "/api/grooming-requests/dashboard", "/api/grooming-requests/dashboard",
  ]);
  expect(post).toHaveBeenCalledTimes(1);
});

it.each(["zh", "fr"] as const)(
  "shows the updated state and localized conflict in %s",
  async (lang) => {
    open();
    const button = await screen.findByRole("button", {
      name: "Withdraw request",
    });
    setLanguage(lang);
    current = dashboard("open", true);
    post.mockRejectedValueOnce(
      new HttpError("conflict", 409, "", { detail: "Pet profile changed." })
    );
    fireEvent.click(button);
    expect((await screen.findByRole("alert")).textContent).toContain(
      lang === "zh" ? "宠物档案" : "fiche de l’animal"
    );
    expect(screen.queryByText(/Fixture note/)).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  }
);

function startVisit(viaWallet: boolean) {
  let salon = {
    id: 2, revision: 7, city: "Burnaby", name: "Cedar Studio",
    reviews: 0, favorite: true, rating: null, modes: ["studio"],
  };
  const listing = {
    ...dashboard(), services: [{ id: 1, name: "Bath" }],
    pets: [{ ...pet, weight_value: 12 }],
    claims: [{ id: 5, target: 2, pet: 5, title: "Bath offer", expires: "2027-06-10T17:00:00Z" }],
  };
  get.mockImplementation(async (path: string) => {
    if (offline || (directoryOffline && path.endsWith("/locations"))) throw new Error("offline");
    return { data: path.endsWith("/locations") ? [salon] : listing };
  });
  render(
    <MemoryRouter initialEntries={["/grooming/requests?tab=visit" + (viaWallet ? "&claim=5" : "")]}>
      <RequestsPage />
    </MemoryRouter>
  );
  return () => {
    salon = { ...salon, city: "Richmond", name: "Maple Studio", revision: 8 };
  };
}

async function fillVisit() {
  fireEvent.change(await screen.findByLabelText("Service"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText(/Preferred date/), { target: { value: "2027-03-22T10:30" } });
  fireEvent.change(screen.getByLabelText("Special requests"), { target: { value: "Tidy paws" } });
  fireEvent.click(screen.getByRole("checkbox"));
  return screen.getByRole("button", { name: /Request appointment/ });
}

it("keeps the coupon and notes after a listing conflict but requires fresh consent", async () => {
  const move = startVisit(true);
  post.mockRejectedValueOnce(new HttpError("conflict", 409, "", {
    detail: "This location changed. Please review it before booking.",
  }));
  const submit = await fillVisit();
  fireEvent.click(submit);
  const refresh = await screen.findByRole("button", { name: "Refresh location" });
  expect(post.mock.calls[0][1]).toMatchObject({ target: 2, target_revision: 7, claim: 5 });
  expect(screen.queryByText(/earlier request may/)).toBeNull();
  expect(submit.hasAttribute("disabled")).toBe(true);
  offline = true;
  fireEvent.click(refresh);
  await screen.findByText(/couldn’t load the latest/);
  expect(submit.hasAttribute("disabled")).toBe(true);
  offline = false;
  move();
  fireEvent.click(refresh);
  await screen.findByRole("heading", { name: "Maple Studio" });
  expect(screen.getByText(/Richmond/)).toBeTruthy();
  expect(screen.getByDisplayValue("Tidy paws")).toBeTruthy();
  expect(post).toHaveBeenCalledTimes(1);
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getByRole("checkbox"));
  post.mockResolvedValueOnce({ data: { id: 99 } });
  fireEvent.click(submit);
  await screen.findByText(/#99 sent/);
  expect(post.mock.calls[1][1]).toEqual({ ...post.mock.calls[0][1], target_revision: 8 });
});

it("renews consent after a manual directory refresh and keeps uncertain responses separate", async () => {
  const move = startVisit(false);
  fireEvent.click(await screen.findByRole("button", { name: "Book a visit" }));
  const submit = await fillVisit();
  move();
  fireEvent.click(screen.getByRole("button", { name: "Refresh requests" }));
  await screen.findByRole("heading", { name: "Maple Studio" });
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  post.mockRejectedValueOnce(new HttpError("conflict", 409, "", {
    detail: "An earlier request was already sent.",
  }));
  fireEvent.click(submit);
  await screen.findByText(/earlier request may/);
  expect(post.mock.calls[0][1]).toMatchObject({ target: 2, target_revision: 8, claim: null });
  expect(screen.queryByText("Refresh location")).toBeNull();
});

function homeDashboard(state = "open", id = 5, revision = 1) {
  const offer = {
    id, name: id === 5 ? "Sky" : "Robin", note: "", time: row.time,
    parts: { base: "20", extras: [] },
    totals: { payable_amount: "21", gst_amount: "1" },
  };
  const request = {
    ...row, mode: "home", state, location: undefined, claim: undefined,
    quotes: state === "withdrawn" ? [] : [offer], waiting: id === 5 ? 1 : 0,
    booking: state === "awaiting_payment" ? 88 : undefined,
    suggestion: revision === 1 ? "20.00" : "30.00",
  };
  return {
    ...dashboard(), travel: true, mine: [request],
    inbox: state === "open" ? [request] : [],
    provider: { revision, prices: [{}], extras: [{ label: revision === 1 ? "Paw balm" : "Nail trim", price: "4" }] },
  };
}

it.each(["lost reply", "lost refresh", "conflict"])(
  "reads the chosen home quote after a %s without starting checkout",
  async (failure) => {
    current = homeDashboard();
    open();
    fireEvent.click(await screen.findByText("Review quote"));
    fireEvent.click(screen.getByRole("checkbox"));
    current = homeDashboard("awaiting_payment");
    if (failure === "lost refresh") {
      offline = true;
      post.mockResolvedValueOnce({ data: { booking: 88 } });
    } else {
      post.mockRejectedValueOnce(failure === "conflict"
        ? new HttpError("conflict", 409, "", { detail: "Request no longer open." })
        : new Error("offline"));
    }
    fireEvent.click(screen.getByText("Choose Sky · CA$21.00"));
    await screen.findByRole("alert");
    expect(screen.queryByText(/Choose Sky/)).toBeNull();
    expect(screen.queryByText("Withdraw request")).toBeNull();
    if (offline) {
      expect(screen.queryByText("Continue to secure payment")).toBeNull();
      offline = false;
      fireEvent.click(screen.getByRole("button", { name: "Refresh requests" }));
    }
    expect(await screen.findByText("Continue to secure payment")).toBeTruthy();
    expect(screen.getByText("Order details").getAttribute("href")).toBe("/account/bookings/88");
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toMatch(/23\/decision$/);
  }
);

it("replaces skipped quotes after a lost reply without skipping the waitlist", async () => {
  current = homeDashboard();
  open();
  const skip = await screen.findByText("Pass on these & show next quotes");
  current = homeDashboard("open", 6);
  post.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(skip);
  await screen.findByRole("alert");
  expect(screen.getByText(/Robin/)).toBeTruthy();
  expect(screen.queryByText(/Sky/)).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][1]).toEqual({ action: "next", displayed: [5] });
});

it("removes a withdrawn home request's actions after a lost response", async () => {
  current = homeDashboard();
  open();
  const button = await screen.findByText("Withdraw request");
  current = homeDashboard("withdrawn");
  post.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(button);
  await screen.findByRole("alert");
  expect(screen.queryByText("Withdraw request")).toBeNull();
  expect(screen.getByText("#23 · withdrawn")).toBeTruthy();
  expect(post).toHaveBeenCalledTimes(1);
});

it("stops offering to send a quote already recorded by the server", async () => {
  current = homeDashboard();
  open("inbox");
  const send = await screen.findByText("Confirm price & send time");
  const updated = homeDashboard();
  current = { ...updated, inbox: updated.inbox.map(job => ({
    ...job, bid: { amount: "20.00", time: row.time, status: "shown" },
  })) };
  post.mockRejectedValueOnce(new Error("lost reply"));
  fireEvent.click(send);
  await screen.findByRole("alert");
  expect(screen.queryByText("Confirm price & send time")).toBeNull();
  expect(screen.getByText(/Your quote ·/)).toBeTruthy();
  expect(post).toHaveBeenCalledTimes(1);
});

it("resets the quoted amount and add-ons when another device changes the price list", async () => {
  current = homeDashboard();
  open("inbox");
  fireEvent.click(await screen.findByRole("checkbox", { name: /Paw balm/ }));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "24" } });
  current = homeDashboard("open", 5, 2);
  fireEvent.click(screen.getByRole("button", { name: "Refresh requests" }));
  await screen.findByText("Requests updated.");
  const next = screen.getByRole("checkbox", { name: /Nail trim/ }) as HTMLInputElement;
  expect(next.checked).toBe(false);
  expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("30.00");
  expect(post).not.toHaveBeenCalled();
});

it.each([
  ["mine", "Withdraw request"],
  ["inbox", "Confirm this time"],
  ["rates", "Where do you work?"],
] as const)("keeps %s usable without fetching the salon directory", async (tab, text) => {
  get.mockImplementation(async (path: string) => {
    if (path.endsWith("/locations")) throw new Error("unavailable");
    return { data: current };
  });
  render(<MemoryRouter initialEntries={["/grooming/requests?tab=" + tab]}><RequestsPage /></MemoryRouter>);
  expect(await screen.findByText(text)).toBeTruthy();
  expect(get.mock.calls.every(([path]) => path.endsWith("/dashboard"))).toBe(true);
});

it("keeps the linked coupon and draft while a directory refresh fails, then rechecks consent", async () => {
  const move = startVisit(true);
  await fillVisit();
  directoryOffline = true;
  fireEvent.click(screen.getByRole("button", { name: "Refresh requests" }));
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByRole("button", { name: /Request appointment/ })).toBeNull();
  expect(screen.queryByText("Requests updated.")).toBeNull();
  expect(screen.queryByText(/No salons or studios/)).toBeNull();
  directoryOffline = false;
  move();
  fireEvent.click(retry);
  await screen.findByRole("heading", { name: "Maple Studio" });
  expect(screen.getByDisplayValue("Tidy paws")).toBeTruthy();
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  expect((screen.getByLabelText(/Link a coupon/) as HTMLSelectElement).value).toBe("5");
  expect(post).not.toHaveBeenCalled();
});

it.each(["en", "zh", "fr"] as const)("does not report a directory failure as a missing coupon in %s", async lang => {
  setLanguage(lang);
  directoryOffline = true;
  startVisit(true);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain({ en: "couldn’t load the salon", zh: "暂时无法加载", fr: "Impossible de charger" }[lang]);
  expect(screen.getByRole("navigation")).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

it("ignores a stale directory response after switching from the salon tab to the inbox", async () => {
  let reply!: (result: {data: unknown}) => void;
  get.mockImplementation(async (path: string) => path.endsWith("/locations")
    ? new Promise(resolve => { reply = resolve; })
    : {data: current});
  render(<MemoryRouter initialEntries={["/grooming/requests?tab=visit"]}><RequestsPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: /Incoming/ }));
  reply({data: []});
  await screen.findByRole("button", { name: "Confirm this time" });
  expect(screen.queryByText(/No salons or studios/)).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});
