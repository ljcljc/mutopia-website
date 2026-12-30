import { Profiler } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useNavigate, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http";
import StoreCheckIn from "./StoreCheckIn";

const api = vi.hoisted(() => ({
  getStoreVisit: vi.fn(),
  updateStoreVisit: vi.fn(),
  claimStoreVisitAsPartner: vi.fn(),
  getMyPartnerProfile: vi.fn(),
}));
const auth = vi.hoisted(() => ({
  user: null as null | { id: number },
  success: undefined as undefined | (() => void),
}));
vi.mock("@/lib/api", () => api);
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: Object.assign(() => auth.user, { getState: () => ({ userInfo: auth.user }) }),
}));
vi.mock("@/components/auth/LoginModal", () => ({
  LoginModal: ({ onSuccess }: { onSuccess?: () => void }) => {
    auth.success = onSuccess;
    return null;
  },
}));
vi.mock("@/components/common", () => ({
  OrangeButton: "button",
  BrownOutlineButton: "button",
}));
const draft = {
  status: "draft",
  pet_name: "Maple",
  store_name: "Test salon",
  store_email: "salon@example.invalid",
};
const profile = { id: 77, partner_type: "salon", business_name: "Test Salon", contact_email: "SALON@example.invalid", address: "" };
function Container() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <>
      <button onClick={() => navigate("?token=second")}>Scan another QR</button>
      <output>{pathname}</output>
      {pathname === "/grooming/check-in" && <StoreCheckIn />}
    </>
  );
}
const open = (search = "?token=first") => (
  <MemoryRouter initialEntries={["/grooming/check-in" + search]}>
    <Container />
  </MemoryRouter>
);
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  auth.user = null;
  auth.success = undefined;
});
describe("salon QR entry", () => {
  it("checks a resume event as soon as the salon form appears", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...draft, id: 12, pet_id: 8 })
      .mockRejectedValueOnce(new HttpError("Expired", 410, ""));
    let resumed = false;
    // Simulate a mobile browser restoring focus in the commit that reveals the form,
    // before passive effects run. Do not wait for another focus event or the timer.
    render(<Profiler id="qr" onRender={() => {
      if (!resumed && screen.queryByDisplayValue(draft.store_email)) {
        resumed = true;
        window.dispatchEvent(new Event("focus"));
      }
    }}>{open()}</Profiler>);
    await screen.findByText(/Ask the pet owner to create a new store visit QR code/i);
    expect(resumed).toBe(true);
    expect(api.getStoreVisit).toHaveBeenCalledTimes(2);
    expect(screen.queryByDisplayValue(draft.store_email)).toBeNull();
    expect(api.updateStoreVisit).not.toHaveBeenCalled();
  });

  it.each([403, 404, 410])("drops an invalid QR immediately on first open (%i)", async status => {
    api.getStoreVisit.mockRejectedValueOnce(new HttpError("Unavailable", status, ""));
    render(open());
    await screen.findByText(/Ask the pet owner to create a new store visit QR code/i);
    expect(screen.queryByText("Try again")).toBeNull();
    expect(api.getStoreVisit).toHaveBeenCalledTimes(1);
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
  });

  it("keeps edits through a transient connection failure and checks again on reconnect", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...draft, id: 12, pet_id: 8 })
      .mockRejectedValueOnce(new HttpError("Unavailable", 503, ""))
      .mockRejectedValueOnce(new HttpError("Expired", 410, ""));
    render(open());
    const email = await screen.findByDisplayValue(draft.store_email);
    fireEvent.change(email, { target: { value: "new@example.invalid" } });
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(screen.getByDisplayValue("new@example.invalid")).toBeInTheDocument();
    fireEvent(window, new Event("online"));
    await screen.findByText(/Ask the pet owner to create a new store visit QR code/i);
    expect(screen.queryByDisplayValue("new@example.invalid")).toBeNull();
    expect(api.updateStoreVisit).not.toHaveBeenCalled();
  });

  it("clears the open salon form on a definitive rejection after returning to the tab", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...draft, id: 12, pet_id: 8 })
      .mockRejectedValueOnce(new HttpError("Gone", 404, ""));
    render(open());
    await screen.findByDisplayValue(draft.store_email);
    fireEvent.focus(window);
    await screen.findByText(/Ask the pet owner to create a new store visit QR code/i);
    expect(screen.queryByDisplayValue(draft.store_email)).toBeNull();
    expect(screen.queryByText("Continue to grooming check")).toBeNull();
    expect(api.updateStoreVisit).not.toHaveBeenCalled();
  });

  it("shows an unavailable link rather than an endless spinner without a QR", async () => {
    render(open(""));
    expect(
      await screen.findByText("This visit link is unavailable")
    ).toBeInTheDocument();
    expect(api.getStoreVisit).not.toHaveBeenCalled();
  });
  it("retries the original visit without an account and can continue as a guest", async () => {
    api.getStoreVisit
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValue(draft);
    render(open());
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    fireEvent.click(await screen.findByText("Continue to grooming check"));
    expect(
      await screen.findByText("/grooming/check-in/inspection")
    ).toBeInTheDocument();
    expect(api.updateStoreVisit).toHaveBeenCalledWith(
      "first",
      expect.objectContaining({ store_name: "Test salon" })
    );
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
  });
  it.each([
    ["salon name", { business_name: "Another Salon" }],
    ["contact email", { contact_email: "other@example.invalid" }],
    ["address", { address: "Another branch" }],
  ])("keeps a saved guest draft separate when the %s differs", async (_, diff) => {
    auth.user = { id: 42 };
    api.getStoreVisit.mockResolvedValue({ ...draft, store_address: "Main branch" });
    api.getMyPartnerProfile.mockResolvedValue({ ...profile, address: "Main branch", ...diff });
    render(open());
    await screen.findByText(/details differ/i);
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Test salon")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Continue to grooming check"));
    await screen.findByText("/grooming/check-in/inspection");
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
    expect(api.updateStoreVisit).toHaveBeenCalledWith("first", expect.objectContaining({
      store_email: draft.store_email, store_name: draft.store_name,
    }));
  });
  it("protects typed contact details when sign-in finishes after editing", async () => {
    api.getStoreVisit.mockResolvedValue({ ...draft, store_email: "", store_name: "" });
    api.getMyPartnerProfile.mockResolvedValue(profile);
    const root = render(open());
    fireEvent.change(await screen.findByPlaceholderText("salon@example.com"), {
      target: { value: "personal@example.invalid" },
    });
    auth.user = { id: 42 };
    root.rerender(open());
    await screen.findByText(/details differ/i);
    expect(screen.getByDisplayValue("personal@example.invalid")).toBeInTheDocument();
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
  });
  it("keeps the fast path for a fresh QR and a confirmed signed-in salon", async () => {
    auth.user = { id: 42 };
    api.getStoreVisit.mockResolvedValue({ ...draft, store_email: "", store_name: "" });
    api.getMyPartnerProfile.mockResolvedValue(profile);
    api.claimStoreVisitAsPartner.mockResolvedValue({ ok: true, partner: profile });
    render(open());
    await screen.findByText("/grooming/check-in/inspection");
    expect(api.claimStoreVisitAsPartner).toHaveBeenCalledTimes(1);
    expect(api.updateStoreVisit).not.toHaveBeenCalled();
  });
  it("never sends a claim on an incomplete signed-in profile", async () => {
    auth.user = { id: 42 };
    api.getStoreVisit.mockResolvedValue({ ...draft, store_email: "", store_name: "" });
    api.getMyPartnerProfile.mockResolvedValue({ partner_type: "salon" });
    render(open());
    await screen.findByText(/couldn’t confirm the salon details/i);
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
    expect(screen.getByText("Continue to grooming check")).toBeEnabled();
  });
  it("does not treat an unconfirmed link as a successful claim", async () => {
    auth.user = { id: 42 };
    api.getStoreVisit.mockResolvedValue(draft);
    api.getMyPartnerProfile.mockResolvedValue(profile);
    api.claimStoreVisitAsPartner.mockResolvedValue({ ok: false });
    render(open());
    await screen.findByText(/couldn’t confirm/i);
    expect(screen.queryByText("/grooming/check-in/inspection")).toBeNull();
    expect(api.claimStoreVisitAsPartner).toHaveBeenCalledTimes(1);
  });
  it("keeps the draft on conflict, then reviews the saved one without an automatic claim", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...draft, draft_version: "v1" })
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({ ...draft, draft_version: "v2", store_name: "Second Salon" });
    api.updateStoreVisit.mockRejectedValueOnce(new HttpError("Changed", 409, ""))
      .mockResolvedValueOnce({ ...draft, draft_version: "v3" });
    render(open());
    const name = await screen.findByDisplayValue("Test salon");
    fireEvent.change(name, { target: { value: "Draft name" } });
    fireEvent.click(screen.getByText("Continue to grooming check"));
    await screen.findByText(/changed on another device/i);
    expect(name).toHaveValue("Draft name");
    expect(api.updateStoreVisit).toHaveBeenCalledWith("first", expect.objectContaining({ expected_draft_version: "v1" }));
    fireEvent.click(screen.getByText("Review saved details"));
    await screen.findByText(/couldn’t reload/i);
    expect(name).toHaveValue("Draft name");
    fireEvent.click(screen.getByText("Review saved details"));
    await screen.findByDisplayValue("Second Salon");
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Continue to grooming check"));
    await screen.findByText("/grooming/check-in/inspection");
    expect(api.updateStoreVisit).toHaveBeenLastCalledWith("first", expect.objectContaining({
      store_name: "Second Salon", expected_draft_version: "v2",
    }));
  });
  it("opens a report submitted on another device without another write", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...draft, draft_version: "v1" })
      .mockResolvedValueOnce({ ...draft, status: "submitted" });
    api.updateStoreVisit.mockRejectedValueOnce(new HttpError("Not a draft", 404, ""));
    render(open());
    fireEvent.click(await screen.findByText("Continue to grooming check"));
    fireEvent.click(await screen.findByText("Review saved details"));
    await screen.findByText("/grooming/check-in/complete");
    expect(api.updateStoreVisit).toHaveBeenCalledTimes(1);
  });
  it("never rewrites salon details on a draft already linked by another device", async () => {
    auth.user = { id: 42 };
    api.getStoreVisit.mockResolvedValueOnce({ ...draft, partner_claimed: true });
    render(open());
    await screen.findByText(/already linked/i);
    expect(screen.queryByDisplayValue("Test salon")).toBeNull();
    fireEvent.click(screen.getByText("Continue to grooming check"));
    await screen.findByText("/grooming/check-in/inspection");
    expect(api.updateStoreVisit).not.toHaveBeenCalled();
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
  });
  it("links once even when a delayed login callback follows an account update", async () => {
    api.getStoreVisit.mockResolvedValue(draft);
    api.getMyPartnerProfile.mockResolvedValue(profile);
    api.claimStoreVisitAsPartner.mockResolvedValue({ ok: true, partner: profile });
    const root = render(open());
    await screen.findByText("Start Maple’s report");
    const afterLogin = auth.success;
    auth.user = { id: 42 };
    root.rerender(open());
    await screen.findByText("/grooming/check-in/inspection");
    await act(async () => afterLogin?.());
    expect(api.claimStoreVisitAsPartner).toHaveBeenCalledTimes(1);
    expect(api.getMyPartnerProfile).toHaveBeenCalledTimes(1);
    expect(api.getStoreVisit).toHaveBeenCalledTimes(1);
  });
  it("does not claim a previous QR when a slow account lookup completes after the next scan", async () => {
    auth.user = { id: 42 };
    let finish!: (v: { partner_type: string }) => void;
    api.getStoreVisit
      .mockResolvedValueOnce(draft)
      .mockResolvedValueOnce({ ...draft, pet_name: "River" });
    api.getMyPartnerProfile
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      )
      .mockResolvedValueOnce({ partner_type: "other" });
    render(open());
    await waitFor(() => expect(api.getMyPartnerProfile).toHaveBeenCalled());
    fireEvent.click(screen.getByText("Scan another QR"));
    await screen.findByText("Start River’s report");
    await act(async () => finish({ partner_type: "salon" }));
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
    expect(screen.getByText("Start River’s report")).toBeInTheDocument();
  });
  it("keeps guest details intact when signing in to a non-salon account", async () => {
    api.getStoreVisit.mockResolvedValue(draft);
    api.getMyPartnerProfile.mockResolvedValue({ partner_type: "other" });
    const root = render(open());
    fireEvent.change(await screen.findByDisplayValue("Test salon"), {
      target: { value: "Updated salon" },
    });
    auth.user = { id: 36 };
    root.rerender(open());
    await waitFor(() => expect(api.getMyPartnerProfile).toHaveBeenCalled());
    expect(screen.getByDisplayValue("Updated salon")).toBeInTheDocument();
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
  });
  it("sends a submitted QR to its receipt without linking again", async () => {
    auth.user = { id: 42 };
    api.getStoreVisit.mockResolvedValue({ ...draft, status: "submitted" });
    render(open());
    expect(
      await screen.findByText("/grooming/check-in/complete")
    ).toBeInTheDocument();
    expect(api.claimStoreVisitAsPartner).not.toHaveBeenCalled();
  });
});
