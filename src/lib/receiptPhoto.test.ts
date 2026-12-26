import { afterEach, describe, expect, it, vi } from "vitest";
import imageCompression from "browser-image-compression";
import { extractPetSpendReceipt } from "./api";
import { prepareReceiptPhoto } from "./receiptPhoto";
import { http } from "./http";

vi.mock("browser-image-compression", () => ({ default: vi.fn() }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("receipt photos", () => {
  it.each(["image/heic", "image/heif", ""])("decodes phone photos locally (%s)", async type => {
    const original = new File(["source"], "bill.HEIC", { type });
    vi.mocked(imageCompression).mockResolvedValueOnce(new File(["jpeg"], "image", { type: "image/jpeg" }));
    const ready = await prepareReceiptPhoto(original);
    expect(ready.name).toBe("bill.jpg");
    expect(ready.type).toBe("image/jpeg");
    expect(imageCompression).toHaveBeenCalledWith(expect.any(File),
      expect.objectContaining({ fileType: "image/jpeg", preserveExif: false, useWebWorker: false }));
  });
  it("does not forward undecodable originals, empty images or PDFs", async () => {
    vi.mocked(imageCompression).mockRejectedValueOnce(new Error("no decoder"));
    await expect(prepareReceiptPhoto(new File(["image"], "test.heif", { type: "image/heif" }))).rejects.toThrow(/screenshot/);
    expect(() => prepareReceiptPhoto(new File([], "empty.jpg", { type: "image/jpeg" }))).toThrow(/empty/);
    expect(() => prepareReceiptPhoto(new File(["pdf"], "order.pdf", { type: "application/pdf" }))).toThrow(/JPG/);
    expect(() => prepareReceiptPhoto(new File([new Uint8Array(10485761)], "bill.jpg", { type: "image/jpeg" }))).toThrow(/10 MB/);
  });
  it("only sends the confirmed original once, with a longer deadline scoped to vision", async () => {
    const post = vi.spyOn(http, "post").mockRejectedValue(new Error("offline"));
    const photo = new File(["source"], "screen.png", { type: "image/png" });
    expect(prepareReceiptPhoto(photo)).toBe(photo);
    await expect(extractPetSpendReceipt(photo, false)).rejects.toThrow(/Confirm/);
    expect(post).not.toHaveBeenCalled();
    await expect(extractPetSpendReceipt(photo, true)).rejects.toThrow(/offline/);
    expect(post).toHaveBeenCalledTimes(1);
    const [url, form, config] = post.mock.calls[0];
    expect(url).toContain("receipt/extract?external_ai_consent=true");
    expect((form as FormData).get("file")).toBe(photo);
    expect(config).toMatchObject({ timeout: 110000, retry: 0 });
  });
});
