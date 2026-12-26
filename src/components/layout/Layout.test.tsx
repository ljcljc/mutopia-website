import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import Layout from "./Layout";

vi.mock("@/components/layout/HeaderApp", () => ({
  default: ({ compactMobile }: { compactMobile: boolean }) => (
    <header data-compact={compactMobile} />
  ),
}));
vi.mock("@/components/layout/Footer", () => ({
  default: ({ compactMobile }: { compactMobile: boolean }) => (
    <footer data-compact={compactMobile} />
  ),
}));
vi.mock("@/components/layout/Header", () => ({ default: () => null }));
vi.mock("@/components/common", () => ({ ScrollToTop: () => null }));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
vi.mock("@/components/account/HealthReportDeepLinkHandler", () => ({
  default: () => null,
}));
vi.mock("@/components/auth/AutoLoginGate", () => ({ default: () => null }));

afterEach(cleanup);

it.each([
  ["/grooming/check-in?token=fixture", true],
  ["/grooming/check-in/inspection", true],
  ["/grooming/check-in/complete/", true],
  ["/grooming/check-in/123/inspection", false],
  ["/partner/setup?store_visit_token=sample", true],
  ["/partner/setup/?store_visit_claim_token=mail", true],
  ["/partner/workspace?tab=visits", true],
  ["/partner/join", true],
  ["/partner/other", false],
  ["/grooming/store-qr?pet_id=2", true],
  ["/booking", false],
] as const)("scopes compact salon navigation for %s", (path, compact) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Layout />
    </MemoryRouter>
  );
  expect(screen.getByRole("banner")).toHaveAttribute(
    "data-compact",
    String(compact)
  );
  expect(screen.getByRole("contentinfo")).toHaveAttribute(
    "data-compact",
    String(compact)
  );
});
