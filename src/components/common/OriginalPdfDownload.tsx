import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export function OriginalPdfDownload({ load, fileName }: {
  load: (signal: AbortSignal) => Promise<Blob>;
  fileName: string;
}) {
  const tx = useSiteText();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const download = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const original = await load(controller.signal);
      if (controller.signal.aborted) return;
      const link = document.createElement("a");
      link.href = URL.createObjectURL(original);
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch {
      if (!controller.signal.aborted) toast.error(tx("Could not download the original PDF. Please try again."));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <button type="button" disabled={busy} onClick={download}
      className="cursor-pointer rounded-full bg-white px-4 py-2 text-[#633479] disabled:opacity-60">
      {busy ? tx("Downloading…") : tx("Download")}
    </button>
  );
}
