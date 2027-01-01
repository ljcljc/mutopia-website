import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setLanguage } from "@/i18n/language";
import WalletActivity from "./WalletActivity";

afterEach(() => {
  cleanup();
  setLanguage("en");
});

const debit = { id: 41, event_type: "offer_reach", credits_delta: -1,
  created_at: "2026-12-28T12:00:00Z", description: "Fall special" };

it("shows the recorded source in each supported language, without relabeling old entries", () => {
  render(<WalletActivity wallet="boost" entries={[
    { ...debit, credit_source: "reward" },
    { ...debit, id: 42, credit_source: "purchase" },
    { ...debit, id: 43 },
    { ...debit, id: 44, event_type: "manual_adjustment", credit_source: "reward" },
    { ...debit, id: 45, credits_delta: 1, credit_source: "purchase" },
  ]} limited={false} more={null} />);
  expect(screen.getByText("Used 1 earned credit")).toBeTruthy();
  expect(screen.getByText("Used 1 purchased credit")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Used" }));
  expect(screen.getAllByText("-1")).toHaveLength(4);
  act(() => setLanguage("zh"));
  expect(screen.getByText("已使用 1 份奖励额度")).toBeTruthy();
  expect(screen.getByText("已使用 1 份购买额度")).toBeTruthy();
  act(() => setLanguage("fr"));
  expect(screen.getByText("Prélevé sur les crédits gagnés")).toBeTruthy();
  expect(screen.getByText("Prélevé sur les crédits achetés")).toBeTruthy();
  expect(screen.getAllByText("-1")).toHaveLength(4);
  expect(screen.queryByText("+1")).toBeNull();
});

it("keeps the transaction and Pacific day when switching languages on a filtered Boost ledger", () => {
  const created_at = "2026-12-28T03:15:00Z";
  const { container } = render(<WalletActivity wallet="boost" entries={[
    { ...debit, created_at, event_type: "manual_adjustment", description: "Internal staff note" },
    { ...debit, id: 42, credits_delta: 5, description: "Save" },
  ]} limited={false} more={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Used" }));
  expect(screen.queryByText(/Internal staff note/)).toBeNull();
  expect(screen.getByText("Boost credits adjustment")).toBeTruthy();
  act(() => setLanguage("zh"));
  expect(screen.getByText("推广额度调整")).toBeTruthy();
  expect(screen.getByText("增加 5 · 已使用 1")).toBeTruthy();
  expect(screen.getByRole("button", { name: "已使用" }).getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector("time")?.textContent).toContain("2026年12月27日");
  act(() => setLanguage("fr"));
  expect(screen.getByText("Ajustement des crédits de promotion")).toBeTruthy();
  expect(container.querySelector("time")?.textContent).toMatch(/27 déc/);
  expect(container.querySelector("time")?.dateTime).toBe(created_at);
  fireEvent.click(screen.getByRole("button", { name: "Ajouts" }));
  expect(screen.getByText("Save")).toBeTruthy();
  expect(screen.queryByText("-1")).toBeNull();
});

it("recognizes a server-sanitized points adjustment without a manual event type", () => {
  setLanguage("zh");
  render(<WalletActivity wallet="points" entries={[
    { id: 1, points_delta: 3, event_type: "correction", description: "Paw Points adjustment", created_at: debit.created_at },
  ]} limited={false} more={null} />);
  expect(screen.getByText("爪印积分调整")).toBeTruthy();
  expect(screen.getByText("+3")).toBeTruthy();
});
