// Responses recorded from isolated Django requests on synthetic visits.
// Keep the API and HttpError parser real. No mail or remote requests.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { setLanguage, uiText } from "@/i18n/language";
import StoreVisitComplete from "./StoreVisitComplete";
import responses from "./salonInviteResponses.json";

vi.mock("@/components/auth/authStore", () => ({
  useAuthStore: Object.assign(() => null, { getState: () => ({ userInfo: null }) }),
}));
vi.mock("@/components/common", () => ({ OrangeButton: () => null }));

const sample = {
  id: 31, pet_id: 5, partner_claimed: false, status: "submitted", store_name: "Sample", pet_name: "Sample pet",
  store_email: "desk@fixture.invalid", analysis_status: "succeeded", analysis_results: {},
};
const notices: Record<string, string> = {
  salon_invite_cooldown: "Wait one minute between invitations. Check the salon inbox before sending another link.",
  salon_invite_limit: "This report has reached its limit of three email requests. Use the last confirmed link or contact support.",
  salon_invite_unavailable: "Email invitations are unavailable. You can still link a salon account on this page.",
  salon_invite_unconfirmed: "This new link is inactive. Use a previously confirmed link or try again later.",
  salon_invite_rejected: "The email service declined this invitation. Use a previously confirmed link or try again later.",
  salon_invite_invalid_email: "Check the salon email address. If it’s incorrect, contact support to correct the submitted report.",
  salon_invite_already_linked: "This invitation is no longer available. Check the latest report status.",
  salon_invite_invalid_link: "This invitation is no longer available. Check the latest report status.",
  salon_invite_changed: "This invitation is no longer available. Check the latest report status.",
};
const fallback = "We couldn’t confirm this invitation. Check the report and the salon inbox before trying again.";

afterEach(() => {
  cleanup();
  setLanguage("en");
  vi.unstubAllGlobals();
});

function setup(respond: () => Response | Promise<Response>, report = () => sample) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const method = init.method || "GET";
    const path = new URL(url, "https://example.invalid").pathname;
    calls.push(method + " " + path);
    if (method === "GET" && path === "/api/store-visits/demo") return Response.json(report());
    if (method === "POST" && path === "/api/store-visits/demo/partner-invite") return respond();
    throw new Error("Unexpected request");
  });
  render(<MemoryRouter initialEntries={["/grooming/check-in/complete?token=demo"]}><StoreVisitComplete /></MemoryRouter>);
  return calls;
}

it.each(responses)("renders $body.code through the HTTP client and switches languages without resending", async ({ status, body }) => {
  const calls = setup(() => Response.json(body, { status }));
  const submit = await screen.findByRole("button", { name: "Email the salon owner" });
  fireEvent.click(submit);
  const notice = await screen.findByRole("alert");
  await waitFor(() => expect(calls).toHaveLength(3));
  const texts = new Set();
  for (const language of ["en", "zh", "fr"]) {
    act(() => setLanguage(language));
    expect(notice.textContent).toBe(uiText(notices[body.code]));
    expect(document.body.textContent).not.toContain(body.error);
    expect(screen.queryByText(uiText("Link sent"))).toBeNull();
    texts.add(notice.textContent);
  }
  expect(texts.size).toBe(3);
  expect((submit as HTMLButtonElement).disabled).toBe(body.code === "salon_invite_limit");
  expect(calls).toEqual(["GET /api/store-visits/demo", "POST /api/store-visits/demo/partner-invite", "GET /api/store-visits/demo"]);
});

it.each([429, 503])("uses localized guidance for a legacy %s without a code", async status => {
  setLanguage("fr");
  const calls = setup(() => Response.json({ error: "private provider detail" }, { status }));
  fireEvent.click(await screen.findByRole("button", { name: uiText("Email the salon owner") }));
  const alert = await screen.findByRole("alert");
  for (const lang of ["fr", "zh"]) {
    act(() => setLanguage(lang));
    expect(alert.textContent).toBe(uiText(fallback));
    expect(alert.textContent).not.toBe(fallback);
    expect(document.body.textContent).not.toContain("private provider detail");
  }
  expect(calls.filter(c => c.startsWith("POST"))).toHaveLength(1);
});

it.each(["before", "after", "before and back"])("discards confirmation when the inbox changes (%s acknowledgement)", async order => {
  let finish!: (response: Response) => void;
  const receipt = new Promise<Response>(resolve => { finish = resolve; });
  let current = sample;
  const calls = setup(() => receipt, () => current);
  fireEvent.click(await screen.findByRole("button", { name: "Email the salon owner" }));
  await waitFor(() => expect(calls).toHaveLength(2));
  const acknowledge = () => act(async () => {
    finish(Response.json({ sent: true, email: sample.store_email, expires_in_days: 14 }));
  });
  if (order === "after") {
    await acknowledge();
    await screen.findByText("Link sent");
  }
  current = { ...sample, store_email: "corrected@fixture.invalid" };
  fireEvent.focus(window);
  await screen.findByText(/corrected@fixture.invalid/);
  if (order === "before and back") {
    current = sample;
    fireEvent.focus(window);
    await screen.findByText(/desk@fixture.invalid/);
  }
  if (order !== "after") await acknowledge();
  expect(screen.queryByText("Link sent")).toBeNull();
  expect(screen.queryByText("The salon owner can finish setup by email.")).toBeNull();
  expect(screen.getByRole("button", { name: "Email the salon owner" })).toBeEnabled();
  expect(calls.filter(c => c.startsWith("POST"))).toHaveLength(1);
});

it("keeps the confirmation when only the casing of the same address changes", async () => {
  let current = sample;
  const calls = setup(() => Response.json({ sent: true, email: sample.store_email, expires_in_days: 14 }), () => current);
  fireEvent.click(await screen.findByRole("button", { name: "Email the salon owner" }));
  await screen.findByText("Link sent");
  current = { ...sample, store_email: "Desk@fixture.invalid" };
  fireEvent.focus(window);
  await screen.findByText(/Desk@fixture.invalid/);
  expect(screen.getByRole("button", { name: "Link sent" })).toBeDisabled();
  expect(calls.filter(c => c.startsWith("POST"))).toHaveLength(1);
});

it("preserves the report-wide request limit across a change of inbox", async () => {
  const limit = responses.find(row => row.body.code === "salon_invite_limit")!;
  let current = sample;
  const calls = setup(() => {
    current = { ...sample, store_email: "corrected@fixture.invalid" };
    return Response.json(limit.body, { status: limit.status });
  }, () => current);
  fireEvent.click(await screen.findByRole("button", { name: "Email the salon owner" }));
  await screen.findByText(/corrected@fixture.invalid/);
  expect(screen.getByRole("alert").textContent).toBe(notices.salon_invite_limit);
  expect(screen.getByRole("button", { name: "Email the salon owner" })).toBeDisabled();
  expect(calls.filter(c => c.startsWith("POST"))).toHaveLength(1);
});

it.each(["before","after"])("discards mailbox-specific failures when the address changes %s the reply", async order => {
  let finish!: (response: Response) => void;
  const receipt = new Promise<Response>(resolve => { finish = resolve; });
  let current = sample;
  const calls = setup(() => receipt, () => current);
  fireEvent.click(await screen.findByRole("button", { name: "Email the salon owner" }));
  await waitFor(() => expect(calls).toHaveLength(2));
  const reject = () => act(async () => {
    finish(Response.json({code: "salon_invite_rejected", error: "Not accepted"}, { status: 503 }));
  });
  if (order === "after") {
    await reject();
    await screen.findByRole("alert");
  }
  current = { ...sample, store_email: "corrected@fixture.invalid" };
  fireEvent.focus(window);
  await screen.findByText(/corrected@fixture.invalid/);
  if (order === "before") await reject();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "Email the salon owner" })).toBeEnabled();
  expect(calls.filter(c => c.startsWith("POST"))).toHaveLength(1);
});
