import { afterEach, describe, expect, it, vi } from "vitest";
import { http } from "./http";
import { createPartnerBoostPurchase, getPartnerBoostPurchase, getPetHealthReportPdf, getPaymentSessionRedirectUrl, type PaymentSessionOut } from "./api";

const baseSession: PaymentSessionOut = {
  url: "https://checkout.stripe.com/c/pay/session",
  session_id: "cs_test_123",
  payment_id: 30,
};

describe("getPaymentSessionRedirectUrl", () => {
  it("returns absolute HTTP payment URLs", () => {
    expect(getPaymentSessionRedirectUrl(baseSession)).toBe(
      "https://checkout.stripe.com/c/pay/session",
    );
  });

  it("rejects relative values so they are not treated as app routes", () => {
    expect(getPaymentSessionRedirectUrl({ ...baseSession, url: "30" })).toBeNull();
  });
});

describe("getPetHealthReportPdf", () => {
  const pdf = "%PDF-1.7\nreport\n%%EOF\n";
  const response = (body: string, type = "application/pdf", length = body.length) => ({
    data: new Blob([body], { type }),
    headers: new Headers({ "Content-Length": String(length) }),
    status: 200,
    statusText: "OK",
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("requests a fresh authenticated PDF on each open and preserves cancellation", async () => {
    const get = vi.spyOn(http, "get").mockResolvedValue(response(pdf));
    const { signal } = new AbortController();
    for (let i = 0; i < 2; i++) {
      expect(await (await getPetHealthReportPdf(7, 42, signal)).text()).toBe(pdf);
    }
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledWith("/api/pets/7/health_reports/42/pdf?preview=true", { cache: "no-store", signal });
  });

  it("bypasses Pages only on the production site with the default API", async () => {
    vi.stubEnv("PROD", true);
    vi.stubEnv("VITE_API_BASE_URL", "");
    vi.stubGlobal("window", { location: { origin: "https://mutopia.ca" } });
    const get = vi.spyOn(http, "get").mockResolvedValue(response(pdf));
    await getPetHealthReportPdf(5, 13);
    expect(get.mock.calls[0][0]).toBe("https://api.mutopia.ca/api/pets/5/health_reports/13/pdf?preview=true");
    await getPetHealthReportPdf(5, 13, undefined, "original");
    expect(get.mock.calls[1][0]).toBe("https://api.mutopia.ca/api/pets/5/health_reports/13/pdf");
    vi.stubEnv("VITE_API_BASE_URL", "https://qa.example");
    await getPetHealthReportPdf(5, 13);
    expect(get.mock.calls[2][0]).toBe("/api/pets/5/health_reports/13/pdf?preview=true");
  });

  it.each([
    response(""),
    response(pdf, "text/html"),
    response("invalid\n%%EOF"),
    response("%PDF-1.7\ntruncated"),
    response(pdf, "application/pdf", pdf.length + 20),
  ])("rejects invalid responses and allows a fresh retry", async (bad) => {
    vi.spyOn(http, "get").mockResolvedValueOnce(bad).mockResolvedValueOnce(response(pdf));
    await expect(getPetHealthReportPdf(7, 42)).rejects.toThrow();
    await expect(getPetHealthReportPdf(7, 42)).resolves.toBeInstanceOf(Blob);
  });
});

it("sends the visible Boost terms for comparison without setting the amount to charge", async () => {
  const post = vi.spyOn(http, "post").mockResolvedValue({
    data: { status: "pending", purchase_id: 9 }, status: 200, statusText: "OK", headers: new Headers(),
  });
  try {
    await createPartnerBoostPurchase(4, "same-attempt", { price: "5.01", credits: 100 });
    expect(post).toHaveBeenCalledExactlyOnceWith("/api/rewards/partner-boost/purchases", {
      pack_id: 4, idempotency_key: "same-attempt", expected_price_cad: "5.01", expected_credits: 100,
    });
    await createPartnerBoostPurchase(4, "same-attempt", { price: "5.01", credits: 100, resumePurchaseId: 9 });
    expect(post).toHaveBeenLastCalledWith("/api/rewards/partner-boost/purchases", {
      pack_id: 4, idempotency_key: "same-attempt", expected_price_cad: "5.01", expected_credits: 100,
      resume_purchase_id: 9,
    });
  } finally {
    post.mockRestore();
  }
});

it("requests the optional Boost package check on uncached receipt reads", async () => {
  const data = { id: 42, status: "pending", credits: 50, pack_name: "Basic", package_matches: false };
  const request = vi.spyOn(http, "request").mockResolvedValue({ data, status: 200, statusText: "OK", headers: new Headers() });
  try {
    expect(await getPartnerBoostPurchase(42)).toEqual(data);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      "/api/rewards/partner-boost/purchases/42?check_package=true", { method: "GET", cache: "no-store" },
    );
  } finally {
    request.mockRestore();
  }
});
