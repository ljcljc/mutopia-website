import imageCompression from "browser-image-compression";
import { compressInspectionImage } from "./imageCompression";

export const salonPhotoTypes = "image/jpeg,image/png,image/webp,image/heic,image/heif";
const directTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const uploadLimit = 10 * 1024 * 1024;

// The salon endpoint only accepts JPEG, PNG and WebP. Use local decoding when
// the browser supports phone formats. Never forward an undecodable original.
export async function prepareSalonPhoto(file: File): Promise<File> {
  if (!file.size) throw new Error("Empty photo");
  const type = file.type.toLowerCase();
  const phonePhoto = ["image/heif", "image/heic"].includes(type)
    || (!type && /\.hei[cf]$/i.test(file.name));
  let ready: File;
  if (phonePhoto) {
    const source = type ? file : new File([file], file.name, {
      type: /\.heif$/i.test(file.name) ? "image/heif" : "image/heic",
    });
    const jpeg = await imageCompression(source, {
      fileType: "image/jpeg", maxWidthOrHeight: 1600, maxSizeMB: 1,
      preserveExif: false, initialQuality: 0.8, useWebWorker: false,
    });
    if (jpeg.type !== "image/jpeg") throw new Error("Unsupported phone photo");
    ready = new File([jpeg], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: jpeg.type });
  } else {
    const image = type === "image/jpg"
      ? new File([file], file.name, { type: "image/jpeg" })
      : file;
    if (!directTypes.has(image.type)) throw new Error("Unsupported photo format");
    ready = await compressInspectionImage(image);
  }
  if (!ready.size || ready.size > uploadLimit || !directTypes.has(ready.type))
    throw new Error("Photo cannot be uploaded");
  return ready;
}
