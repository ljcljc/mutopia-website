import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/components/auth/authStore";
import type { MeOut, MessagePageOut } from "@/lib/api";
import { setLanguage } from "@/i18n/language";
import Notifications from "./Notifications";
import { deleteMessage, getMessages, markMessageRead, type MessageOut, type MessageScope } from "@/lib/api";
import { getUnreadCount, useMessageUnreadStore } from "@/components/layout/messageUnreadStore";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    deleteMessage: vi.fn(),
    getMessages: vi.fn(),
    markAllMessagesRead: vi.fn(),
    markMessageRead: vi.fn(),
  };
});

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    success: vi.fn(),
  }),
}));

describe("Notifications", () => {
  let now = 10_000_000_000_000;

  beforeEach(() => {
    vi.clearAllMocks();
    useMessageUnreadStore.getState().reset();
    now += 20_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.mocked(getMessages).mockReset().mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
    });
  });

  const care: MessageOut = {
    id: 89, type: "benefit", channel: "in_app", sent_at: "2027-01-04T17:00:00Z", is_read: false,
    title: "For You {0}'s two-week Care Summary is ready",
    content: "Open Care History for your notes and upcoming reminders. Switch pets to see each summary.",
    link_text: "Open Care History",
    link_uri: "/account/reports?pet_id=7&end_date=2027-01-03",
  };
  const offers: MessageOut = {
    ...care, id: 90, title: "Your Local Offers picks are ready",
    content: "See this fortnight’s picks while they’re available. You can save favourites for later.",
    link_text: "See my picks", link_uri: "/account/offers?cycle=2026-12-28",
  };
  const page = (...items: MessageOut[]) => ({ items, total: items.length, page: 1, page_size: 20 });
  const switchOwner = (id: string) => act(() => {
    useAuthStore.setState({ userInfo: id ? { id } as MeOut : null });
  });

  describe("Inbox return", () => {
    const back = (start = "pagehide", end = "pageshow") => act(() => {
      window.dispatchEvent(new Event(start));
      window.dispatchEvent(new Event(end));
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("pageshow"));
    });

    it.each([["blur", "focus"], ["pagehide", "pageshow"], ["offline", "online"]])(
      "finds the new digest after %s and %s even within the cache window",
      async (leave, returnEvent) => {
        vi.mocked(getMessages).mockResolvedValueOnce(page()).mockResolvedValueOnce(page(care));
        const view = render(<MemoryRouter><Notifications /></MemoryRouter>);
        await screen.findByText("No notifications");
        back(leave, returnEvent);
        expect(getMessages).toHaveBeenCalledTimes(2);
        expect((await screen.findAllByRole("link"))[0]).toHaveAttribute("href", care.link_uri);
        expect(markMessageRead).not.toHaveBeenCalled();
        view.unmount();
        back(leave, returnEvent);
        expect(getMessages).toHaveBeenCalledTimes(2);
      }
    );

    it.each([true, false])("ignores the old read on return, including a late failure (%s)", async failure => {
      let finish!: () => void;
      const delayed = new Promise<MessagePageOut>((resolve, reject) => {
        finish = () => failure ? reject(new Error("previous request")) : resolve(page(care));
      });
      vi.mocked(getMessages).mockReturnValueOnce(delayed).mockResolvedValueOnce(page(offers));
      const view = render(<MemoryRouter><Notifications /></MemoryRouter>);
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
      try {
        act(() => document.dispatchEvent(new Event("visibilitychange")));
        back();
        expect(getMessages).toHaveBeenCalledTimes(1);
        hidden.mockReturnValue(false);
        act(() => document.dispatchEvent(new Event("visibilitychange")));
        expect(getMessages).toHaveBeenCalledTimes(2);
        await screen.findAllByText(offers.title);
        await act(async () => { finish(); await delayed.catch(() => undefined); });
        expect(screen.queryByRole("alert")).toBeNull();
        view.unmount();
        render(<MemoryRouter><Notifications /></MemoryRouter>);
        await screen.findAllByText(offers.title);
        expect(screen.queryAllByText(care.title)).toHaveLength(0);
        expect(getMessages).toHaveBeenCalledTimes(2);
      } finally {
        hidden.mockRestore();
      }
    });

    it.each(["resolve", "reject"] as const)("keeps the refreshed head when the old next page finishes first (%s)", async outcome => {
      switchOwner("paging-" + outcome);
      let endOlder!: () => void;
      let endRefresh!: () => void;
      const oldPage = new Promise<MessagePageOut>((resolve, reject) => {
        endOlder = () => outcome === "reject"
          ? reject(new Error("stale scroll")) : resolve({ ...page(offers), total: 21, page: 2 });
      });
      const refresh = new Promise<MessagePageOut>(resolve => {
        endRefresh = () => resolve({ ...page(care, ...firstPage.slice(0, 19)), total: 22 });
      });
      vi.mocked(getMessages)
        .mockResolvedValueOnce({ ...page(...firstPage), total: 21 })
        .mockReturnValueOnce(oldPage)
        .mockReturnValueOnce(refresh)
        .mockResolvedValueOnce({ ...page(firstPage[19], offers), page: 2, total: 22 });
      render(<MemoryRouter><Notifications /></MemoryRouter>);
      await waitFor(() => expect(getMessages).toHaveBeenCalledTimes(2));
      back();
      expect(getMessages).toHaveBeenCalledTimes(3);
      await act(async () => { endOlder(); await oldPage.catch(() => undefined); });
      expect(screen.queryAllByText(offers.title)).toHaveLength(0);
      expect(screen.queryByRole("alert")).toBeNull();
      await act(async () => { endRefresh(); await refresh; });
      await screen.findAllByText(care.title);
      fireEvent.scroll(document);
      await screen.findAllByText(offers.title);
      expect(screen.getAllByText("Notice 19")).toHaveLength(2);
      expect(vi.mocked(getMessages).mock.calls.map(([q]) => q?.page)).toEqual([1, 2, 1, 2]);
      expect(markMessageRead).not.toHaveBeenCalled();
    });

    it("lets the fresh list page immediately and ignores the outdated request's cleanup", async () => {
      switchOwner("refresh-before-page");
      let finishOld!: (response: MessagePageOut) => void;
      let finishNew!: (response: MessagePageOut) => void;
      const oldPage = new Promise<MessagePageOut>(resolve => { finishOld = resolve; });
      const newPage = new Promise<MessagePageOut>(resolve => { finishNew = resolve; });
      vi.mocked(getMessages)
        .mockResolvedValueOnce({ ...page(...firstPage), total: 21 })
        .mockReturnValueOnce(oldPage)
        .mockResolvedValueOnce({ ...page(care, ...firstPage.slice(0, 19)), total: 22 })
        .mockReturnValueOnce(newPage);
      render(<MemoryRouter><Notifications /></MemoryRouter>);
      await waitFor(() => expect(getMessages).toHaveBeenCalledTimes(2));
      back("offline", "online");
      await screen.findAllByText(care.title);
      fireEvent.scroll(document);
      expect(getMessages).toHaveBeenCalledTimes(4);
      await act(async () => { finishOld({ ...page(offers), page: 2, total: 21 }); await oldPage; });
      fireEvent.scroll(document);
      expect(getMessages).toHaveBeenCalledTimes(4);
      expect(screen.queryAllByText(offers.title)).toHaveLength(0);
      await act(async () => { finishNew({ ...page(firstPage[19], offers), page: 2, total: 22 }); await newPage; });
      expect(screen.getAllByText(care.title)).toHaveLength(2);
      expect(screen.getAllByText(offers.title)).toHaveLength(2);
    });

    it("prevents manual pagination from racing the refresh or clearing its retry", async () => {
      switchOwner("manual-during-refresh");
      let failRefresh!: () => void;
      const refresh = new Promise<MessagePageOut>((_resolve, reject) => {
        failRefresh = () => reject(new Error("offline"));
      });
      vi.mocked(getMessages)
        .mockResolvedValueOnce({ ...page(...firstPage), total: 41 })
        .mockResolvedValueOnce({ ...page(offers, ...firstPage.slice(1).map(row => ({ ...row, id: row.id + 30 }))), page: 2, total: 41 })
        .mockReturnValueOnce(refresh)
        .mockResolvedValueOnce(page(care));
      render(<MemoryRouter><Notifications /></MemoryRouter>);
      await screen.findAllByText(offers.title);
      const older = () => screen.getByRole("button", { name: "Load older notifications" });
      expect(older()).toBeEnabled();
      back();
      expect(older()).toBeDisabled();
      fireEvent.click(older());
      expect(getMessages).toHaveBeenCalledTimes(3);
      await act(async () => { failRefresh(); await refresh.catch(() => undefined); });
      expect(older()).toBeDisabled();
      fireEvent.scroll(document);
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t load notifications.");
      expect(getMessages).toHaveBeenCalledTimes(3);
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      await screen.findAllByText(care.title);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(vi.mocked(getMessages).mock.calls.map(([q]) => q?.page)).toEqual([1, 2, 1, 1]);
    });

    it("keeps visible cards on a failed refresh and retries only the inbox read", async () => {
      vi.mocked(getMessages).mockResolvedValueOnce(page(offers)).mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(page(care, offers));
      render(<MemoryRouter><Notifications /></MemoryRouter>);
      await screen.findAllByText(offers.title);
      back();
      await screen.findByRole("alert");
      expect(screen.getAllByText(offers.title)).toHaveLength(2);
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      await screen.findAllByText(care.title);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(getMessages).toHaveBeenCalledTimes(3);
      expect(markMessageRead).not.toHaveBeenCalled();
    });

    it("does not bring back a card dismissed while the new list was in flight", async () => {
      let resolve!: (v: MessagePageOut) => void;
      const delayed = new Promise<MessagePageOut>(done => { resolve = done; });
      vi.mocked(getMessages).mockResolvedValueOnce(page(care)).mockReturnValueOnce(delayed);
      vi.mocked(deleteMessage).mockResolvedValue({ ok: true });
      render(<MemoryRouter><Notifications /></MemoryRouter>);
      await screen.findAllByText(care.title);
      back();
      expect(getMessages).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getAllByRole("button", { name: "Dismiss" })[0]);
      await screen.findByText("No notifications");
      await act(async () => { resolve(page(care)); await delayed; });
      expect(screen.queryAllByText(care.title)).toHaveLength(0);
      expect(deleteMessage).toHaveBeenCalledTimes(1);
    });

    it("waits for the actual account scroll area, including nested scroll positions", async () => {
      switchOwner("outer-scroll");
      vi.mocked(getMessages).mockResolvedValueOnce(page(offers)).mockResolvedValueOnce(page(care, offers));
      const { container } = render(
        <MemoryRouter><main className="overflow-auto"><Notifications /></main></MemoryRouter>
      );
      await screen.findAllByText(offers.title);
      const outer = container.querySelector("main")!;
      const inner = container.querySelector<HTMLDivElement>(".overflow-y-auto")!;
      outer.scrollTop = 300;
      back();
      expect(getMessages).toHaveBeenCalledTimes(1);
      inner.scrollTop = 10;
      outer.scrollTop = 0;
      fireEvent.scroll(outer);
      expect(getMessages).toHaveBeenCalledTimes(1);
      outer.scrollTop = 300;
      inner.scrollTop = 0;
      fireEvent.scroll(inner);
      expect(getMessages).toHaveBeenCalledTimes(1);
      outer.scrollTop = 0;
      fireEvent.scroll(outer);
      fireEvent.scroll(document);
      await screen.findAllByText(care.title);
      expect(getMessages).toHaveBeenCalledTimes(2);
    });

    it("defers updating the head until the reader returns to the top", async () => {
      vi.mocked(getMessages).mockResolvedValueOnce(page(offers)).mockResolvedValueOnce(page(care, offers));
      const { container } = render(<MemoryRouter><Notifications /></MemoryRouter>);
      await screen.findAllByText(offers.title);
      const scroller = container.querySelector<HTMLDivElement>(".overflow-y-auto")!;
      scroller.scrollTop = 240;
      back();
      expect(getMessages).toHaveBeenCalledTimes(1);
      scroller.scrollTop = 0;
      fireEvent.scroll(scroller);
      expect(getMessages).toHaveBeenCalledTimes(2);
      await screen.findAllByText(care.title);
    });

    it("keeps an overlapping read while still adding the new notice", async () => {
      let resolve!: (v: MessagePageOut) => void;
      const delayed = new Promise<MessagePageOut>(done => { resolve = done; });
      vi.mocked(getMessages).mockResolvedValueOnce(page(offers)).mockReturnValueOnce(delayed);
      vi.mocked(markMessageRead).mockResolvedValue({ ok: true });
      render(<MemoryRouter><Notifications /></MemoryRouter>);
      const read = (await screen.findAllByRole("button", { name: "Mark as read" }))[0];
      back();
      fireEvent.click(read);
      await waitFor(() => expect(screen.queryByRole("button", { name: "Mark as read" })).toBeNull());
      await act(async () => { resolve(page(care, offers)); await delayed; });
      expect(screen.getAllByText(care.title)).toHaveLength(2);
      expect(screen.getAllByRole("button", { name: "Mark as read" })).toHaveLength(1);
      expect(markMessageRead).toHaveBeenCalledExactlyOnceWith(offers.id);
    });

    it("never shows the old owner's pending return when the session changes", async () => {
      let finish!: (v: MessagePageOut) => void;
      const delayed = new Promise<MessagePageOut>(done => { finish = done; });
      switchOwner("return-first");
      vi.mocked(getMessages).mockResolvedValueOnce(page()).mockReturnValueOnce(delayed)
        .mockResolvedValueOnce(page(offers));
      const view = render(<MemoryRouter><Notifications /></MemoryRouter>);
      await screen.findByText("No notifications");
      back();
      expect(getMessages).toHaveBeenCalledTimes(2);
      switchOwner("return-second");
      await screen.findAllByText(offers.title);
      await act(async () => { finish(page(care)); await delayed; });
      expect(screen.queryAllByText(care.title)).toHaveLength(0);
      expect(screen.getAllByText(offers.title)).toHaveLength(2);
      view.unmount();
      switchOwner("");
    });

    it("leaves the groomer inbox alone", async () => {
      render(<Notifications scope="groomer" variant="groomer" />);
      await screen.findByText("No notifications");
      back();
      expect(getMessages).toHaveBeenCalledTimes(1);
    });
  });

  it("translates only digest templates while preserving names, targets and the original messages", async () => {
    const family = { ...care, id: 91, title: "Your two-week Care Summary is ready for 2 pets" };
    const other = { ...offers, id: 92, type: "updates", content: "Unrelated message" };
    vi.mocked(getMessages).mockResolvedValue(page(care, family, offers, other));
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    await screen.findAllByText(care.title);
    try {
      act(() => setLanguage("zh"));
      expect(screen.getAllByText("For You {0} 的两周照护总结已生成").length).toBeGreaterThan(0);
      expect(screen.getAllByText("已生成 2 只宠物的两周照护总结").length).toBeGreaterThan(0);
      expect(screen.getAllByText(offers.title).length).toBeGreaterThan(0);
      expect(screen.getAllByRole("link", { name: "查看本期精选" })[0]).toHaveAttribute("href", offers.link_uri);
      act(() => setLanguage("fr"));
      expect(screen.getAllByText(/vos 2 animaux/).length).toBeGreaterThan(0);
      expect(screen.getAllByRole("link", { name: "Voir le suivi des soins" })[0]).toHaveAttribute("href", care.link_uri);
      expect(getMessages).toHaveBeenCalledTimes(1);
    } finally {
      act(() => setLanguage("en"));
    }
    expect(screen.getAllByText(care.title).length).toBeGreaterThan(0);
  });

  it("drops a cached household digest immediately when the signed-in account changes", async () => {
    switchOwner("test-a");
    vi.mocked(getMessages).mockResolvedValueOnce(page(care)).mockResolvedValueOnce(page(offers));
    const view = render(<MemoryRouter><Notifications /></MemoryRouter>);
    await screen.findAllByText(care.title);
    switchOwner("test-b");
    expect(screen.queryAllByText(care.title)).toHaveLength(0);
    await screen.findAllByText(offers.title);
    view.unmount();
    switchOwner("");
  });

  it("ignores a late response from a previous household even after reopening the inbox", async () => {
    switchOwner("test-c");
    let resolve!: (v: MessagePageOut) => void;
    const pending = new Promise<MessagePageOut>((done) => { resolve = done; });
    vi.mocked(getMessages).mockReturnValueOnce(pending).mockResolvedValueOnce(page(offers));
    const view = render(<MemoryRouter><Notifications /></MemoryRouter>);
    switchOwner("test-d");
    await act(async () => { resolve(page(care)); await pending; });
    await screen.findAllByText(offers.title);
    view.unmount();
    const second = render(<MemoryRouter><Notifications /></MemoryRouter>);
    await screen.findAllByText(offers.title);
    expect(screen.queryAllByText(care.title)).toHaveLength(0);
    second.unmount();
    switchOwner("");
  });

  it("waits for the current household before loading the initial page", async () => {
    useAuthStore.setState({ initialUserInfoRequest: Promise.resolve(), userInfo: null });
    vi.mocked(getMessages).mockResolvedValueOnce(page(care));
    const view = render(<MemoryRouter><Notifications /></MemoryRouter>);
    try {
      expect(getMessages).not.toHaveBeenCalled();
      switchOwner("test-current");
      await screen.findAllByText(care.title);
      expect(getMessages).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
      useAuthStore.setState({ initialUserInfoRequest: undefined, userInfo: null });
    }
  });

  it("offers a translated retry instead of an empty inbox after a network error", async () => {
    vi.mocked(getMessages).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(page(care));
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load notifications.");
    expect(screen.queryByText("No notifications")).not.toBeInTheDocument();
    try {
      act(() => setLanguage("fr"));
      expect(screen.getByRole("alert")).toHaveTextContent("Impossible de charger les notifications.");
      act(() => setLanguage("zh"));
      fireEvent.click(screen.getByRole("button", { name: "重试" }));
      expect((await screen.findAllByRole("link"))[0]).toHaveAttribute("href", care.link_uri);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(vi.mocked(getMessages).mock.calls.map(([opts]) => opts?.page)).toEqual([1, 1]);
    } finally {
      act(() => setLanguage("en"));
    }
  });

  const firstPage = Array.from({ length: 20 }, (_, n) => ({ ...care, id: n + 1, title: "Notice " + n }));

  it("keeps loaded notices, pauses automatic paging and retries the failed older page once", async () => {
    vi.mocked(getMessages)
      .mockResolvedValueOnce({ ...page(...firstPage), total: 21 })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ...page(offers), total: 21, page: 2 });
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load older notifications.");
    expect(screen.getAllByText("Notice 0")).toHaveLength(2);
    fireEvent.scroll(document);
    expect(getMessages).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findAllByText(offers.title);
    expect(screen.getAllByText("Notice 0")).toHaveLength(2);
    expect(vi.mocked(getMessages).mock.calls.map(([opts]) => opts?.page)).toEqual([1, 2, 2]);
  });

  it("fills the gap after a dismissal without losing an older digest or duplicating a card", async () => {
    vi.mocked(getMessages)
      .mockResolvedValueOnce({ ...page(...firstPage), total: 21 })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(page(...firstPage.slice(1), offers));
    vi.mocked(deleteMessage).mockResolvedValue({ ok: true });
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    await screen.findByRole("alert");
    fireEvent.click(screen.getAllByRole("button", { name: "Dismiss" })[0]);
    await waitFor(() => expect(screen.queryAllByText("Notice 0")).toHaveLength(0));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findAllByText(offers.title);
    expect(screen.getAllByText("Notice 1")).toHaveLength(2);
    expect(vi.mocked(getMessages).mock.calls.map(([opts]) => opts?.page)).toEqual([1, 2, 1]);
  });

  it("exposes mobile actions by tap or horizontal swipe and keeps vertical scrolling intact", async () => {
    vi.mocked(getMessages).mockResolvedValueOnce(page(offers, care));
    render(<MemoryRouter><Notifications /></MemoryRouter>);
    const [first, second] = await screen.findAllByRole("button", { name: "Notification actions" });
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    fireEvent.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    const swipe = (target: HTMLElement, clientX: number, clientY: number) => {
      fireEvent.touchStart(target, { touches: [{ clientX: 100, clientY: 100 }] });
      fireEvent.touchEnd(target, { changedTouches: [{ clientX, clientY }] });
    };
    swipe(first, 132, 200);
    expect(first).toHaveAttribute("aria-expanded", "true");
    swipe(second, 30, 98);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(second).toHaveAttribute("aria-expanded", "true");
    swipe(second, 161, 99);
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(deleteMessage).not.toHaveBeenCalled();
  });

  it("renders the empty customer notifications state", async () => {
    const { container } = render(<Notifications />);

    expect(await screen.findByText("Notifications")).toBeInTheDocument();
    expect(await screen.findByText("No notifications")).toBeInTheDocument();
    await waitFor(() => {
      expect(getMessages).toHaveBeenCalledWith(
        expect.objectContaining({ scope: "user" }),
      );
    });
    expect(container.textContent).toContain("You're all caught up!");
  });

  it("renders the groomer notifications variant", async () => {
    const { container } = render(<Notifications scope="groomer" variant="groomer" />);

    expect(await screen.findByText("Notifications")).toBeInTheDocument();
    await waitFor(() => {
      expect(getMessages).toHaveBeenCalledWith(
        expect.objectContaining({ scope: "groomer" }),
      );
    });
    expect(container.textContent).toContain("No notifications");
  });

  it.each([
    ["user", 0], ["user", 1], ["groomer", 0], ["groomer", 1],
  ] as [MessageScope, number][])("marks a %s notification read from link %i and navigates", async (scope, linkIndex) => {
    const message: MessageOut = {
      id: scope === "user" ? 101 : 102,
      channel: "in_app",
      type: "updates",
      title: "Booking update",
      content: "Open your booking",
      link_text: "View booking",
      link_uri: "/account/bookings/123",
      sent_at: "2026-10-25T00:00:00Z",
      is_read: false,
    };
    vi.mocked(getMessages).mockResolvedValue({ items: [message], total: 1, page: 1, page_size: 20 });
    vi.mocked(markMessageRead).mockResolvedValue({ ok: true });

    render(
      <MemoryRouter initialEntries={["/notifications"]}>
        <Routes>
          <Route path="/notifications" element={<Notifications scope={scope} variant={scope === "groomer" ? "groomer" : "customer"} />} />
          <Route path="/account/bookings/123" element={<><div>Booking detail</div><Link to="/notifications">Back</Link></>} />
        </Routes>
      </MemoryRouter>,
    );
    const links = await screen.findAllByRole("link", { name: "View booking" });
    fireEvent.click(screen.getAllByText("Booking update")[linkIndex]);
    expect(markMessageRead).not.toHaveBeenCalled();
    fireEvent.click(links[linkIndex]);

    expect(markMessageRead).toHaveBeenCalledExactlyOnceWith(message.id);
    expect(await screen.findByText("Booking detail")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Back" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mark as read" })).not.toBeInTheDocument());
  });

  it.each(["Mark as read", "Dismiss"])("decrements once when marking read overlaps with %s", async (nextAction) => {
    const message: MessageOut = {
      id: 104,
      channel: "in_app",
      type: "updates",
      title: "Booking update",
      content: "Open your booking",
      link_text: "View booking",
      link_uri: "/account/bookings/123",
      sent_at: "2026-10-25T00:00:00Z",
      is_read: false,
    };
    vi.mocked(getMessages).mockResolvedValue({
      items: [message, { ...message, id: 105, title: "Another booking update" }],
      total: 2,
      page: 1,
      page_size: 20,
    });
    useMessageUnreadStore.getState().applySummary("user", 2);
    vi.mocked(markMessageRead).mockResolvedValue({ ok: true });
    vi.mocked(deleteMessage).mockResolvedValue({ ok: true });

    render(<MemoryRouter><Notifications /></MemoryRouter>);
    const markRead = (await screen.findAllByRole("button", { name: "Mark as read" }))[0];
    const nextButton = screen.getAllByRole("button", { name: nextAction })[0];
    await act(async () => {
      fireEvent.click(markRead);
      fireEvent.click(nextButton);
    });

    expect(getUnreadCount("user")).toBe(1);
    expect(screen.getAllByRole("button", { name: "Mark as read" })).toHaveLength(1);
  });

  it("does not mark the copy link as read", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    vi.mocked(getMessages).mockResolvedValue({
      items: [{
        id: 103,
        channel: "in_app",
        type: "referral",
        title: "Referral code",
        content: "Share it",
        link_text: "Copy unique refer code",
        link_uri: "ABC123",
        sent_at: "2026-10-25T00:00:00Z",
        is_read: false,
      }],
      total: 1,
      page: 1,
      page_size: 20,
    });

    render(
      <MemoryRouter initialEntries={["/notifications"]}>
        <Routes>
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/ABC123" element={<div>Unexpected navigation</div>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click((await screen.findAllByRole("link", { name: "Copy unique refer code" }))[0]);

    expect(markMessageRead).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledExactlyOnceWith("ABC123");
    expect(screen.getAllByText("Referral code")).toHaveLength(2);
    expect(screen.queryByText("Unexpected navigation")).not.toBeInTheDocument();
    if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  });
});
