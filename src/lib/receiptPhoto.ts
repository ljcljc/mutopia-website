import { prepareSalonPhoto, salonPhotoTypes } from "./salonPhoto";

export const receiptPhotoTypes = salonPhotoTypes;
const uploadLimit = 10 * 1024 * 1024;
const directTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

// Keep legible originals for OCR. Only phone formats need the shared local decoder.
export function prepareReceiptPhoto(file: File): File | Promise<File> {
  if (!file.size) throw new Error("This receipt is empty. Take another photo or choose a screenshot.");
  if (file.size > uploadLimit) throw new Error("Choose a receipt photo up to 10 MB.");
  if (directTypes.has(file.type)) return file;
  if (file.type === "image/jpg") return new File([file], file.name, { type: "image/jpeg" });
  if (file.type === "image/heic" || file.type === "image/heif" || (!file.type && /\.hei[cf]$/i.test(file.name))) {
    return prepareSalonPhoto(file).catch(() => {
      throw new Error("This browser couldn’t open the phone photo. Try a screenshot, JPG, PNG or WebP instead.");
    });
  }
  throw new Error("Choose a JPG, PNG or WebP receipt photo or screenshot.");
}
