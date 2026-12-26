import { describe, it, expect, vi, afterEach } from "vitest";
import imageCompression from "browser-image-compression";
import { prepareSalonPhoto } from "./salonPhoto";
import { compressInspectionImage } from "./imageCompression";

vi.mock("browser-image-compression", () => ({ default: vi.fn() }));
vi.mock("./imageCompression", () => ({ compressInspectionImage: vi.fn() }));
afterEach(() => vi.resetAllMocks());

describe("salon camera formats", () => {
  it.each(["image/heic", "image/heif", ""])(
    "requires successful local JPEG conversion for %s",
    async (type) => {
      const mobile = new File(["fixture"], "image.HEIC", { type });
      vi.mocked(imageCompression).mockResolvedValueOnce(
        new File(["converted"], "image", { type: "image/jpeg" }),
      );
      const result = await prepareSalonPhoto(mobile);
      expect(result.type).toBe("image/jpeg");
      expect(result.name).toBe("image.jpg");
      expect(result.size).toBe(9);
      expect(imageCompression).toHaveBeenCalledWith(
        expect.any(File),
        expect.objectContaining({
          useWebWorker: false,
          fileType: "image/jpeg",
          preserveExif: false,
        }),
      );
      expect(compressInspectionImage).not.toHaveBeenCalled();
    },
  );
  it("never relabels an unsupported original as a converted file", async () => {
    const mobile = new File(["phone"], "a.heif", { type: "image/heif" });
    vi.mocked(imageCompression)
      .mockResolvedValueOnce(mobile)
      .mockRejectedValueOnce(new Error("Cannot decode"));
    await expect(prepareSalonPhoto(mobile)).rejects.toThrow();
    await expect(prepareSalonPhoto(mobile)).rejects.toThrow();
  });
  it("checks the server limit after compression and keeps the normal photo path", async () => {
    const image = new File(["test"], "sample.webp", { type: "image/webp" });
    vi.mocked(compressInspectionImage)
      .mockResolvedValueOnce(image)
      .mockResolvedValueOnce(
        new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.jpg", { type: "image/jpeg" }),
      );
    await expect(prepareSalonPhoto(image)).resolves.toBe(image);
    await expect(prepareSalonPhoto(image)).rejects.toThrow();
    expect(imageCompression).not.toHaveBeenCalled();
  });
  it("rejects empty or unrelated content before compression", async () => {
    for (const file of [
      new File([], "a.jpg", { type: "image/jpeg" }),
      new File(["note"], "a.pdf", { type: "application/pdf" }),
    ])
      await expect(prepareSalonPhoto(file)).rejects.toThrow();
    expect(imageCompression).not.toHaveBeenCalled();
    expect(compressInspectionImage).not.toHaveBeenCalled();
  });
});
