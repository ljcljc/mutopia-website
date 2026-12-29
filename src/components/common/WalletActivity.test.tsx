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
