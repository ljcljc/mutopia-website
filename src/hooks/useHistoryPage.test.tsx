import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useHistoryPage } from "./useHistoryPage";
import WalletActivity from "@/components/common/WalletActivity";

const item = (id: number) => ({ id, title: "Offer " + id });
const initial = { items: [item(8), item(7)], next_before_id: 7, has_more: true };
const load = vi.fn<() => Promise<typeof initial>>();
function Offers() {
  const { page, more, replace, setItems } = useHistoryPage(load, "offers", initial);
  return <>
    {page.items.map(value => <div key={value.id}>{value.title}</div>)}
    <button onClick={() => replace({ items: [item(11)] })}>Refresh</button>
    <button onClick={() => setItems(items => [item(9), { id: 8, title: "Edited" }, ...items.slice(1)])}>Edit</button>
    {more}
  </>;
}
const click = (text: string) => fireEvent.click(screen.getByText(text));

afterEach(() => { cleanup(); load.mockReset(); });

it("preserves offers published or edited while an older batch is loading", async () => {
  let resolve!: (page: typeof initial) => void;
  load.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  render(<Offers />);
  click("Load older offers");
  click("Edit");
  await act(async () => resolve({ items: [item(7), item(6)], next_before_id: 6, has_more: true }));
  expect(load).toHaveBeenCalledWith(7);
  expect(screen.getByText("Edited")).toBeTruthy();
  expect(screen.getAllByText("Offer 7")).toHaveLength(1);
  expect(screen.getByText("Offer 9")).toBeTruthy();
  expect(screen.getByText("Offer 6")).toBeTruthy();
  load.mockResolvedValueOnce({ items: [item(5)], next_before_id: 0, has_more: false });
  click("Load older offers");
  await screen.findByText("Offer 5");
  expect(load).toHaveBeenLastCalledWith(6);
  expect(screen.queryByText("Load older offers")).toBeNull();
});

it("discards an in-flight response when a new first page takes its place", async () => {
  let resolve!: (page: typeof initial) => void;
  load.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  render(<Offers />);
  click("Load older offers");
  click("Refresh");
  await act(async () => resolve(initial));
  expect(screen.queryByText("Offer 8")).toBeNull();
  expect(screen.getByText("Offer 11")).toBeTruthy();
  expect(screen.queryByText("Load older offers")).toBeNull();
});

it("does not loop or lose previous offers when an old server ignores the cursor", async () => {
  load.mockResolvedValueOnce(initial);
  render(<Offers />);
  click("Load older offers");
  await screen.findByRole("alert");
  expect(screen.getAllByText("Offer 7")).toHaveLength(1);
  expect(load).toHaveBeenCalledTimes(1);
});

it("filters Paw Points rather than mixing in merchant credits or changing the balance", () => {
  const entries = [5, -3].map((points_delta, id) => ({
    id, points_delta, event_type: "points", description: id ? "Coupon" : "Invitation", created_at: "2026-12-26T01:00:00Z",
  }));
  render(<WalletActivity entries={entries} wallet="points" limited={false} more={null} />);
  expect(screen.getByText("Paw Points activity")).toBeTruthy();
  expect(screen.getByText("5 added · 3 used")).toBeTruthy();
  click("Used");
  expect(screen.getByText("-3")).toBeTruthy();
  expect(screen.queryByText("Invitation")).toBeNull();
  click("Added");
  expect(screen.getByText("+5")).toBeTruthy();
  expect(screen.queryByText("Coupon")).toBeNull();
  expect(screen.getByText("5 added · 3 used")).toBeTruthy();
});
