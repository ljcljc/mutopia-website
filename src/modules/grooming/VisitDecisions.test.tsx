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
let current = dashboard();
let offline = false;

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
  expect(get).toHaveBeenCalledTimes(2);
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
  expect(get).toHaveBeenCalledTimes(4);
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
