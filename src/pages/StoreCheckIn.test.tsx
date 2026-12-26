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
  useAuthStore: () => auth.user,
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
  it("links once even when a delayed login callback follows an account update", async () => {
    api.getStoreVisit.mockResolvedValue(draft);
    api.getMyPartnerProfile.mockResolvedValue({ partner_type: "salon" });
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
