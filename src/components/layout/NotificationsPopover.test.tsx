import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAuthStore } from "@/components/auth/authStore";
import { setLanguage } from "@/i18n/language";
import { getMessages, markMessageRead, type MessageOut, type MeOut } from "@/lib/api";
import { adjustUnreadCount } from "./messageUnreadStore";
import NotificationsPopover from "./NotificationsPopover";

vi.mock("@/lib/api", async (original) => ({
  ...await original<typeof import("@/lib/api")>(),
  getMessages: vi.fn(),
  markMessageRead: vi.fn(),
}));
vi.mock("./messageUnreadStore", () => ({
  useUnreadSummary: () => ({ hasUnread: true }), adjustUnreadCount: vi.fn(),
}));

const care: MessageOut = {
  id: 91, type: "benefit", channel: "in_app", sent_at: "2027-01-04T17:00:00Z", is_read: false,
  title: "Clover's two-week Care Summary is ready",
  content: "Open Care History for your notes and upcoming reminders. Switch pets to see each summary.",
  link_text: "Open Care History", link_uri: "/account/reports?pet_id=7&end_date=2027-01-03",
};
const offers = {
  ...care, id: 92, title: "Your Local Offers picks are ready",
  content: "See this fortnight’s picks while they’re available. You can save favourites for later.",
  link_text: "See my picks", link_uri: "/account/offers?cycle=2026-12-28",
};
const answer = (...items: MessageOut[]) => ({items, total:items.length, page:1, page_size:2});
function Path() {
  const location = useLocation();
  return <output>{location.pathname + location.search}</output>;
}
function open() {
  render(<MemoryRouter><NotificationsPopover /><Path /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", {name:"Notifications"}));
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getMessages).mockResolvedValue(answer(care, offers));
  vi.mocked(markMessageRead).mockResolvedValue({ok:true});
});
afterEach(() => {
  vi.unstubAllGlobals();
  setLanguage("en");
  useAuthStore.setState({ userInfo:null });
});
it.each([[care, "zh"], [offers, "fr"]] as const)("opens exactly the selected household digest and translates the title %#", async (item, language) => {
  open();
  await screen.findByText(item.title);
  act(() => setLanguage(language));
  expect(screen.queryByText(item.title)).toBeNull();
  fireEvent.click(screen.getByText(language === "zh" ? /Clover 的两周/ : /sélection|offres/i));
  expect(await screen.findByText(item.link_uri!)).toBeInTheDocument();
  expect(markMessageRead).toHaveBeenCalledExactlyOnceWith(item.id);
  await waitFor(() => expect(adjustUnreadCount).toHaveBeenCalledExactlyOnceWith("user",-1));
});
it("never follows another target and never clears an unconfirmed read", async () => {
  vi.mocked(getMessages).mockResolvedValue(answer({...care,link_uri:care.link_uri+"&extra=1"}));
  vi.mocked(markMessageRead).mockResolvedValue({ok:false});
  open();
  fireEvent.click(await screen.findByText(care.title));
  expect(await screen.findByText("/account/notifications")).toBeInTheDocument();
  expect(adjustUnreadCount).not.toHaveBeenCalled();
});
it("keeps the complete inbox reachable on failure and retries without marking anything", async () => {
  vi.mocked(getMessages).mockRejectedValueOnce(new Error("offline"));
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load notifications.");
  expect(screen.queryByText("No notifications")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Retry"}));
  await screen.findByText(care.title);
  fireEvent.click(screen.getByRole("button",{name:"View all notifications"}));
  expect(await screen.findByText("/account/notifications")).toBeInTheDocument();
  expect(markMessageRead).not.toHaveBeenCalled();
});
it("closes the previous household’s preview on account changes", async () => {
  open();
  await screen.findByText(care.title);
  act(() => useAuthStore.setState({userInfo:{id:"another"} as MeOut}));
  expect(screen.queryByText(care.title)).toBeNull();
});
it("opens the full inbox directly on small screens", async () => {
  vi.stubGlobal("innerWidth",390);
  open();
  expect(await screen.findByText("/account/notifications")).toBeInTheDocument();
  expect(getMessages).not.toHaveBeenCalled();
});
