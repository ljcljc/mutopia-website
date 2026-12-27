import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http";
import PartnerSetup from "./PartnerSetup";

const api = vi.hoisted(() => ({
  getMyPartnerProfile: vi.fn(),
  getStoreVisit: vi.fn(),
  checkSalonReportLink: vi.fn(),
  createOrUpdatePartnerProfile: vi.fn(),
}));
const auth = vi.hoisted(() => ({
  userInfo: null as null | { id: number; email: string },
  success: undefined as undefined | (() => void),
}));
vi.mock("@/lib/api", () => api);
vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: Object.assign(() => auth.userInfo, { getState: () => auth }),
}));
vi.mock("@/components/auth/LoginModal", () => ({
  LoginModal: ({ onSuccess }: { onSuccess?: () => void }) => {
    auth.success = onSuccess;
    return null;
  },
}));

const visit = {
  id: 24, status: "submitted", pet_name: "Maple", store_name: "Sample Grooming",
  store_email: "studio@example.invalid", store_address: "Test area", partner_claimed: false,
};
const salon = {
  partner_type: "salon", business_name: "Existing Salon", contact_email: "existing@example.invalid", address: "Other area",
};
const user = { id: 3, email: "login@example.invalid" };
const missing = new HttpError("Not found", 404, "");
const qr = "?partner_type=salon&store_visit_token=first";
const invitation = "?partner_type=salon&store_visit_claim_token=email";
function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  return <>
    {location.pathname === "/partner/setup" && <PartnerSetup />}
    <output>{location.pathname + location.search}</output>
    <button onClick={() => navigate("?store_visit_token=second")}>Other report</button>
  </>;
}
function open(query = qr) {
  const tree = () => <MemoryRouter initialEntries={["/partner/setup" + query]}><Shell /></MemoryRouter>;
  const view = render(tree());
  return () => view.rerender(tree());
}
const save = api.createOrUpdatePartnerProfile;
const link = () => screen.findByRole("button", { name: "Link report to salon" });
afterEach(() => { cleanup(); vi.resetAllMocks(); auth.userInfo = null; auth.success = undefined; });

describe("Grooming report setup", () => {
  it("asks the guest to sign in before editing, then confirms the saved salon without posting on login", async () => {
    api.getStoreVisit.mockResolvedValue(visit);
    api.getMyPartnerProfile.mockResolvedValue(salon);
    const update = open();
    const login = await screen.findByRole("button", { name: "Register or sign in" });
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(login);
    const success = auth.success;
    auth.userInfo = user;
    update();
    await act(async () => { success?.(); });
    const button = await link();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText(salon.business_name)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    save.mockResolvedValue({ ...salon, linked_visit_id: 24 });
    fireEvent.click(button);
    await screen.findByText("/partner/workspace?tab=visits&visit_id=24");
    expect(save).toHaveBeenCalledWith({ ...salon, store_visit_token: "first" });
  });
  it("shows both businesses before an explicit QR mismatch confirmation", async () => {
    auth.userInfo = user;
    api.getStoreVisit.mockResolvedValue(visit);
    api.getMyPartnerProfile.mockResolvedValue(salon);
    const update = open();
    await screen.findByText(/details differ/i);
    expect(screen.getByText(visit.store_email)).toBeInTheDocument();
    expect(screen.getByText(salon.contact_email)).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    auth.userInfo = null;
    update();
    await screen.findByRole("button", { name: "Register or sign in" });
    expect(screen.queryByText(visit.store_email)).toBeNull();
    expect(screen.queryByText(salon.contact_email)).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
  it("prefills the submitted salon contact for a new workspace, even when the login email differs", async () => {
    auth.userInfo = user;
    api.getStoreVisit.mockResolvedValue(visit);
    api.getMyPartnerProfile.mockRejectedValue(missing);
    save.mockResolvedValue({ linked_visit_id: 24 });
    open();
    await screen.findByDisplayValue(visit.store_name);
    expect(screen.getByDisplayValue(visit.store_email)).toBeInTheDocument();
    expect(screen.getByDisplayValue(visit.store_address)).toBeInTheDocument();
    fireEvent.click(await link());
    await screen.findByText("/partner/workspace?tab=visits&visit_id=24");
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      store_visit_token: "first", partner_type: "salon", contact_email: visit.store_email,
    }));
  });
  it("uses only the one-time email claim and the server-confirmed report ID", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(salon);
    save.mockResolvedValue({ ...salon, linked_visit_id: 42 });
    open(invitation);
    const button = await link();
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText("/partner/workspace?tab=visits&visit_id=42");
    expect(api.getStoreVisit).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ ...salon, store_visit_claim_token: "email" });
  });
  it("blocks a different partner type while keeping the report available to the owner", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue({ ...salon, partner_type: "daycare" });
    open(invitation);
    await screen.findByText(/another service/i);
    expect(screen.queryByText("Link report to salon")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
  it.each(["?store_visit_token=", "?store_visit_claim_token=a&store_visit_token=b",
    "?store_visit_token=a&store_visit_token=b", "?partner_type=training&store_visit_claim_token=a"])(
    "rejects incomplete or ambiguous handoff links %s before loading any account", async query => {
      auth.userInfo = user;
      open(query);
      await screen.findByText(/original report link/i);
      expect(api.getMyPartnerProfile).not.toHaveBeenCalled();
      expect(api.getStoreVisit).not.toHaveBeenCalled();
      expect(screen.queryByRole("textbox")).toBeNull();
    }
  );
  it("can retry a failed profile lookup without falling through to creating a new salon", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(salon);
    open(invitation);
    fireEvent.click(await screen.findByText("Try again"));
    await link();
    expect(screen.getByText(salon.business_name)).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });
  it("drops previous business details and disables linking during a change of report", async () => {
    auth.userInfo = user;
    api.getStoreVisit.mockResolvedValueOnce(visit).mockRejectedValueOnce(missing);
    api.getMyPartnerProfile.mockRejectedValue(missing);
    open();
    await screen.findByDisplayValue(visit.store_name);
    fireEvent.click(screen.getByText("Other report"));
    await screen.findByRole("alert");
    expect(screen.queryByDisplayValue(visit.store_email)).toBeNull();
    expect(screen.queryByText("Link report to salon")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
  it("discards old profile responses when the signed-in account changes", async () => {
    auth.userInfo = user;
    let finish!: (value: unknown) => void;
    api.getMyPartnerProfile.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ ...salon, business_name: "Other Salon" });
    const update = open(invitation);
    await waitFor(() => expect(api.getMyPartnerProfile).toHaveBeenCalledTimes(1));
    auth.userInfo = { ...user, id: 4 };
    update();
    await link();
    await act(async () => { finish(salon); });
    expect(screen.getByText("Other Salon")).toBeInTheDocument();
    expect(screen.queryByText(salon.business_name)).toBeNull();
  });
  it("ignores a previous link's delayed save result", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(salon);
    api.getStoreVisit.mockResolvedValueOnce(visit).mockResolvedValueOnce({ ...visit, id: 31 });
    let finish!: (value: unknown) => void;
    save.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    open();
    fireEvent.click(await link());
    fireEvent.click(screen.getByText("Other report"));
    await act(async () => { finish({ linked_visit_id: 24 }); });
    expect(screen.getByText("/partner/setup?store_visit_token=second")).toBeInTheDocument();
  });
  it("does not redirect to an unconfirmed report", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(salon);
    api.getStoreVisit.mockResolvedValue(visit);
    save.mockResolvedValue({ linked_visit_id: 25 });
    open();
    fireEvent.click(await link());
    await screen.findByRole("alert");
    expect(screen.queryByText(/workspace\?tab=visits/)).toBeNull();
  });
  it("opens a saved report after losing the invitation response without resubmitting", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(salon);
    save.mockRejectedValueOnce(new Error("offline"));
    api.checkSalonReportLink.mockResolvedValue({ linked_visit_id: 42 });
    open(invitation);
    fireEvent.click(await link());
    const button = await screen.findByRole("button", { name: "Check link status" });
    expect(api.checkSalonReportLink).not.toHaveBeenCalled();
    fireEvent.click(button);
    await screen.findByText("/partner/workspace?tab=visits&visit_id=42");
    expect(api.checkSalonReportLink).toHaveBeenCalledExactlyOnceWith({ store_visit_claim_token: "email" });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not reopen a missing or foreign invitation and never retries the write", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(salon);
    save.mockRejectedValueOnce(missing);
    api.checkSalonReportLink.mockResolvedValue({ linked_visit_id: null });
    open(invitation);
    fireEvent.click(await link());
    fireEvent.click(await screen.findByText("Check link status"));
    await screen.findByText(/No matching report confirmed/);
    expect(screen.queryByText(/workspace\?tab=visits/)).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("rejects a mismatched QR report and ignores a status reply after switching accounts", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(salon);
    api.getStoreVisit.mockResolvedValue(visit);
    save.mockRejectedValueOnce(new Error("offline"));
    let finish!: (result: unknown) => void;
    api.checkSalonReportLink.mockResolvedValueOnce({ linked_visit_id: 25 })
      .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    open();
    fireEvent.click(await link());
    fireEvent.click(await screen.findByText("Check link status"));
    await screen.findByText(/No matching report confirmed/);
    expect(api.checkSalonReportLink).toHaveBeenCalledWith({ store_visit_token: "first" });
    fireEvent.click(screen.getByText("Check link status"));
    expect(screen.getByText("Link report to salon")).toBeDisabled();
    auth.userInfo = { ...user, id: 6 };
    await act(async () => { finish({ linked_visit_id: visit.id }); });
    expect(screen.queryByText(/workspace\?tab=visits/)).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("handles a used invitation without replaying it", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(salon);
    save.mockRejectedValueOnce(missing);
    open(invitation);
    fireEvent.click(await link());
    await screen.findByText(/expired or already used/i);
    expect(screen.queryByText("Link report to salon")).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("retries a failed report read without saving or losing the link", async () => {
    auth.userInfo = user;
    api.getStoreVisit.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(visit);
    api.getMyPartnerProfile.mockResolvedValue(salon);
    open();
    fireEvent.click(await screen.findByText("Try again"));
    await link();
    expect(api.getStoreVisit).toHaveBeenCalledTimes(2);
    expect(save).not.toHaveBeenCalled();
  });
  it("keeps a draft out of account setup", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...visit, status: "draft" });
    open();
    await screen.findByText(/Finish the grooming check/);
    expect(screen.queryByText("Register or sign in")).toBeNull();
    expect(api.getMyPartnerProfile).not.toHaveBeenCalled();
  });
  it("returns a linked QR visitor to the workspace without creating a second salon", async () => {
    api.getStoreVisit.mockResolvedValueOnce({ ...visit, partner_claimed: true });
    open();
    const workspace = await screen.findByText("Open salon workspace");
    expect(workspace.getAttribute("href")).toBe("/partner/workspace?tab=visits");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
  it("keeps edited details after a failed POST and never retries the invitation automatically", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockRejectedValueOnce(missing);
    save.mockRejectedValueOnce(new Error("offline"));
    open(invitation);
    const business = await screen.findByLabelText(/Business name/);
    fireEvent.change(business, { target: { value: "New Shop" } });
    fireEvent.change(screen.getByLabelText(/Contact email/), { target: { value: "test" } });
    fireEvent.click(await link());
    await screen.findByText(/valid contact email/);
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Contact email/), { target: { value: user.email } });
    fireEvent.click(await link());
    await screen.findByText(/couldn’t confirm the link/);
    expect(screen.getByDisplayValue("New Shop")).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("keeps regular non-report partner editing available", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue({ ...salon, id: 80, partner_type: "training" });
    save.mockResolvedValue({ ...salon, id: 80, partner_type: "training" });
    open("?partner_type=training");
    await screen.findByDisplayValue(salon.business_name);
    fireEvent.click(screen.getByText("Save partner workspace"));
    await screen.findByText("/partner/workspace");
    expect(save).toHaveBeenCalledWith({ ...salon, partner_type: "training" });
  });
});

describe("Partner profile setup without a report", () => {
  const basic = "?partner_type=salon";
  const existing = { ...salon, id: 80 };
  const saveButton = () => screen.getByRole("button", { name: "Save partner workspace" });
  it("only opens review after guest login, even for an existing invited salon", async () => {
    api.getMyPartnerProfile.mockResolvedValue(existing);
    save.mockResolvedValue(existing);
    const update = open(basic + "&owner_invite_code=ABC");
    fireEvent.click(screen.getByRole("button", { name: "Register or sign in" }));
    const success = auth.success;
    auth.userInfo = user;
    await act(async () => {
      success?.();
    });
    update();
    await screen.findByDisplayValue(salon.business_name);
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByText(/invitation code ABC/i)).toBeNull();
    fireEvent.click(saveButton());
    await screen.findByText("/partner/workspace");
    expect(save).toHaveBeenCalledWith(salon);
  });
  it("asks for login before collecting contact details", () => {
    open(basic);
    expect(screen.queryByRole("textbox", { name: /Business name/ })).toBeNull();
    expect(api.getMyPartnerProfile).not.toHaveBeenCalled();
  });
  it("retries a failed read before enabling creation and keeps a first-time referral", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockRejectedValueOnce(new Error("offline")).mockRejectedValue(missing);
    save.mockResolvedValue({ ...existing, contact_email: user.email, address: "" });
    open(basic + "&owner_invite_code=invite");
    await screen.findByRole("alert");
    expect(screen.queryByRole("textbox", { name: /Business name/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    const field = await screen.findByLabelText(/Business name/);
    fireEvent.change(field, { target: { value: "  Existing Salon " } });
    fireEvent.click(saveButton());
    await screen.findByText("/partner/workspace");
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({
      ...salon,
      address: "",
      contact_email: user.email,
      owner_invite_code: "INVITE",
      revision: null,
    });
  });
  it("echoes the original profile revision and keeps a draft after a save conflict", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue({ ...existing, revision: "v1+saved" });
    save.mockRejectedValueOnce(new HttpError("Conflict", 409, ""));
    open(basic);
    const field = await screen.findByDisplayValue(salon.business_name);
    fireEvent.change(field, { target: { value: "Mine" } });
    fireEvent.click(saveButton());
    await screen.findByText(/changed since/i);
    expect(field).toHaveValue("Mine");
    expect(save).toHaveBeenCalledWith({ ...salon, business_name: "Mine", revision: "v1+saved" });
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("uses a version change to catch a reverted edit even when visible details match", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValueOnce({ ...existing, revision: "first" })
      .mockResolvedValue({ ...existing, revision: "second" });
    open(basic);
    await screen.findByDisplayValue(salon.business_name);
    fireEvent.click(saveButton());
    await screen.findByText(/changed since/i);
    expect(save).not.toHaveBeenCalled();
  });
  it("blocks setup for a different existing partner type", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue({ ...existing, partner_type: "independent_groomer" });
    open(basic);
    await screen.findByText(/another service/i);
    expect(screen.queryByRole("textbox", { name: /Business name/ })).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
  it("ignores late profile data from the previous login", async () => {
    auth.userInfo = user;
    let finish!: (v: unknown) => void;
    api.getMyPartnerProfile
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockRejectedValue(missing);
    const update = open(basic);
    await waitFor(() => expect(api.getMyPartnerProfile).toHaveBeenCalledTimes(1));
    auth.userInfo = { id: 19, email: "other@example.invalid" };
    update();
    await waitFor(() => expect(api.getMyPartnerProfile).toHaveBeenCalledTimes(2));
    await act(async () => finish(existing));
    expect(screen.queryByDisplayValue(salon.business_name)).toBeNull();
    expect(screen.getByLabelText(/Contact email/)).toHaveValue(auth.userInfo.email);
  });
  it.each([true, false])("protects an intervening update, existing profile %s", async (present) => {
    auth.userInfo = user;
    const next = { ...existing, business_name: "Other device" };
    if (present) api.getMyPartnerProfile.mockResolvedValueOnce(existing);
    else api.getMyPartnerProfile.mockRejectedValueOnce(missing);
    api.getMyPartnerProfile.mockResolvedValue(next);
    open(basic);
    const field = await screen.findByLabelText(/Business name/);
    fireEvent.change(field, { target: { value: "My draft" } });
    fireEvent.click(saveButton());
    await screen.findByText(/changed since/i);
    expect(field).toHaveValue("My draft");
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Load latest profile" }));
    await screen.findByDisplayValue("Other device");
    expect(save).not.toHaveBeenCalled();
  });
  it("keeps a draft during a connection failure and never retries a write by itself", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile
      .mockResolvedValueOnce(existing)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(existing);
    save.mockResolvedValue({ ...existing, business_name: "My draft" });
    open(basic);
    const field = await screen.findByDisplayValue(salon.business_name);
    fireEvent.change(field, { target: { value: "My draft" } });
    fireEvent.click(saveButton());
    await screen.findByRole("alert");
    expect(save).not.toHaveBeenCalled();
    expect(field).toHaveValue("My draft");
    fireEvent.click(saveButton());
    await screen.findByText("/partner/workspace");
    expect(save).toHaveBeenCalledTimes(1);
  });
  it("rechecks after a lost save reply without posting twice", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(existing)
      .mockResolvedValue({ ...existing, business_name: "Changed" });
    save.mockRejectedValueOnce(new Error("lost response"));
    open(basic);
    const field = await screen.findByDisplayValue(salon.business_name);
    fireEvent.change(field, { target: { value: "Changed" } });
    fireEvent.click(saveButton());
    await screen.findByText("/partner/workspace");
    expect(save).toHaveBeenCalledTimes(1);
    expect(api.getMyPartnerProfile).toHaveBeenCalledTimes(3);
  });
  it("does not post an old edit if the login changes during the verification read", async () => {
    auth.userInfo = user;
    let finish!: (v: unknown) => void;
    api.getMyPartnerProfile
      .mockResolvedValueOnce(existing)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockRejectedValue(missing);
    const update = open(basic);
    await screen.findByDisplayValue(salon.business_name);
    fireEvent.click(saveButton());
    await waitFor(() => expect(api.getMyPartnerProfile).toHaveBeenCalledTimes(2));
    auth.userInfo = { id: 11, email: "second@example.invalid" };
    update();
    await act(async () => finish(existing));
    await screen.findByDisplayValue(auth.userInfo.email);
    expect(save).not.toHaveBeenCalled();
  });
  it("never opens a blank creation form on an incomplete profile response", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValueOnce({});
    open(basic);
    await screen.findByRole("alert");
    expect(screen.queryByLabelText(/Business name/)).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
  it("prevents duplicate writes and rejects a response for a different workspace", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockResolvedValue(existing);
    save.mockResolvedValue({ ...existing, id: 88 });
    open(basic);
    const field = await screen.findByDisplayValue(salon.business_name);
    const form = field.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await screen.findByText(/couldn’t confirm your changes/i);
    expect(field).toHaveValue(salon.business_name);
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("/partner/workspace")).toBeNull();
  });
  it("requires a complete email and preserves a new partner invitation", async () => {
    auth.userInfo = user;
    api.getMyPartnerProfile.mockRejectedValue(missing);
    save.mockResolvedValue({ ...existing, address: "" });
    open(basic + "&partner_invite_code=frompartner");
    const field = await screen.findByLabelText(/Business name/);
    fireEvent.change(field, { target: { value: salon.business_name } });
    fireEvent.change(screen.getByLabelText(/Contact email/), { target: { value: "test" } });
    fireEvent.click(saveButton());
    await screen.findByText(/Enter a valid contact email/i);
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Contact email/), { target: { value: salon.contact_email } });
    fireEvent.click(saveButton());
    await screen.findByText("/partner/workspace");
    expect(save).toHaveBeenCalledWith({ ...salon, address: "", partner_invite_code: "FROMPARTNER", revision: null });
  });
});
