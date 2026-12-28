import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import workerUrl from "tesseract.js/dist/worker.min.js?url";
import coreUrl from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import englishUrl from "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url";
import { parseDeviceReceipt } from "./parseDeviceReceipt";

async function receiptCanvas(file: File, signal: AbortSignal) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    signal.throwIfAborted();
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h || w * h > 32_000_000) throw new Error("Unsupported receipt size");
    const scale = Math.min(2, 2400 / Math.max(w,h), 1550 / Math.min(w,h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Image decoding unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

// This module is loaded only on request. All assets ship with Mutopia. The
// worker receives pixels, never an upload URL or account details.
export async function readOnDevice(file: File, signal: AbortSignal) {
  return parseDeviceReceipt(await readPriceText(file, signal));
}

export async function readPriceText(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  const canvas = await receiptCanvas(file, signal);
  const langPath = new URL(".", new URL(englishUrl, window.location.href)).href;
  if ([workerUrl, coreUrl, langPath].some(path => new URL(path, window.location.href).origin !== location.origin)) {
    throw new Error("Local receipt reader unavailable");
  }
  signal.throwIfAborted();
  let worker: Worker | undefined;
  const stop = () => { void worker?.terminate(); };
  const interrupted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => { stop(); reject(signal.reason); }, { once: true });
  });
  try {
    const scan = async () => {
      worker = await createWorker("eng", OEM.LSTM_ONLY, {
        langPath,
        workerPath: workerUrl, corePath: coreUrl, workerBlobURL: false,
        cacheMethod: "none", errorHandler: () => {},
      });
      if (signal.aborted) { stop(); signal.throwIfAborted(); }
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const { data: result } = await worker.recognize(canvas);
      return result.text;
    };
    return await Promise.race([scan(), interrupted]);
  } finally {
    if (!signal.aborted) stop();
    canvas.width = canvas.height = 0;
  }
}
