import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { languageKey, setLanguage } from "@/i18n/language";
import { EstimationPriceSummary } from "./EstimationPriceSummary";

afterEach(() => {
  cleanup();
  setLanguage("en");
  localStorage.removeItem(languageKey);
});

it("keeps prices and credits unchanged while localizing amounts due and already charged", () => {
  const receipt = (paid: boolean) => <EstimationPriceSummary
    original={133}
    service={104.70}
    membership={99}
    payable={213.89}
    offers={["10% OFF", "-$5.00 Cash credit", "Mochi Salon"]}
    paymentLabel={paid ? "Total payable" : "Pay in next step"}
    membershipVerb={paid ? "was" : "will be"}
    toggle={null}
  />;
  const { container, rerender } = render(receipt(false));
  const charges = () => container.textContent?.match(/-?\$[\d.]+/g);
  const original = charges();
  expect(original).toContain("-$5.00");
  expect(original).toContain("$213.89");
  act(() => setLanguage("zh"));
  expect(screen.getByText("下一步付款: $104.70 + $99.00 加税后合计 = $213.89")).toBeInTheDocument();
  expect(screen.getByText("* 将加收 $99.00 会员费。")).toBeInTheDocument();
  expect(screen.getByText("减免 10%")).toBeInTheDocument();
  expect(charges()).toEqual(original);
  rerender(receipt(true));
  expect(screen.getByText("* 已计入 $99.00 会员费。")).toBeInTheDocument();
  act(() => setLanguage("fr"));
  expect(screen.getByText("Total à payer: $104.70 + $99.00 plus taxes = $213.89")).toBeInTheDocument();
  expect(screen.getByText("* Des frais d’abonnement de $99.00 ont été ajoutés.")).toBeInTheDocument();
  expect(screen.getByText("Réduction de 10 %")).toBeInTheDocument();
  expect(screen.getByText("Mochi Salon")).toBeInTheDocument();
  expect(charges()).toEqual(original);
  rerender(receipt(false));
  expect(screen.getByText("* Des frais d’abonnement de $99.00 seront ajoutés.")).toBeInTheDocument();
  act(() => setLanguage("en"));
  expect(charges()).toEqual(original);
});
