import { useSiteText } from "@/i18n/language";
import { useEffect, useRef, useState } from "react";
import { Camera, Download, ImageIcon, Trash2 } from "lucide-react";
import {
  deletePetSpendReceipt,
  readPetSpendReceipt,
  uploadPetSpendReceipt,
  type PetSpendOut,
} from "@/lib/api";

type Props = {
  expense: PetSpendOut;
  onChange: (purchase: PetSpendOut) => void;
  onRefresh: () => void;
  disabled: boolean;
};

const control =
  "inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#CFE0D0] bg-white px-3 py-2 text-xs font-bold text-[#315B42] hover:bg-[#F1F8F1] disabled:opacity-50";

export function PurchaseReceipt({
  expense,
  onChange,
  onRefresh,
  disabled,
}: Props) {
  const tx = useSiteText();
  const picker = useRef<HTMLInputElement>(null);
  const [loaded, setPreview] = useState<{ id: number; revision?: string; image: Blob }>();
  const preview = loaded?.id === expense.id && loaded.revision === expense.revision
    ? loaded.image : undefined;
  const [file, setFile] = useState<File>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const attached = Boolean(expense.receipt_url);

  async function perform(work: () => Promise<void>, viewing = false) {
    if (busy || disabled) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await work();
    } catch (e) {
      const status = (e as { status?: number } | null)?.status;
      if (status === 409 || (viewing && status === 404)) {
        setPreview(undefined);
        setConfirmDelete(false);
        setFile(undefined);
        setError(status === 409
          ? "This purchase changed. Refresh your history before trying again."
          : "This receipt is no longer available. Refresh your history to check the purchase.");
      } else if (viewing) {
        setError("The receipt is temporarily unavailable. Try again in a moment.");
      } else {
        setError(e instanceof Error && e.message
          ? e.message
          : "Couldn’t update this receipt. Refresh and try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  const upload = () =>
    perform(async () => {
      if (!file) return;
      const result = await uploadPetSpendReceipt(
        expense.id,
        file,
        expense.revision
      );
      onChange({ ...expense, ...result });
      setPreview(undefined);
      setFile(undefined);
      setNotice(attached ? tx("Receipt replaced.") : tx("Receipt added."));
    });
  const remove = () =>
    perform(async () => {
      const result = await deletePetSpendReceipt(expense.id, expense.revision);
      onChange({ ...expense, receipt_url: null, revision: result.revision });
      setPreview(undefined);
      setConfirmDelete(false);
      setNotice(tx("Receipt removed. This purchase stays in your history."));
    });

  return (
    <div className="mt-2">
      <fieldset disabled={busy || disabled} className="min-w-0">
        <legend className="sr-only">
          {tx("Receipt for") + " "}{expense.merchant || expense.spend_date}
        </legend>
        <div className="flex flex-wrap items-center gap-2">
          {attached && (
            <button
              type="button"
              className={control}
              aria-expanded={Boolean(preview)}
              onClick={() => {
                if (preview) setPreview(undefined);
                else
                  void perform(async () => {
                    const { id, revision } = expense;
                    const image = await readPetSpendReceipt(id, revision);
                    setPreview({ id, revision, image });
                  }, true);
              }}
            >
              <ImageIcon aria-hidden className="size-4" />
              {preview ? tx("Hide receipt") : tx("View receipt")}
            </button>
          )}
          {!file && !confirmDelete && (
            <>
              <input
                ref={picker}
                type="file"
                className="hidden"
                accept="image/jpeg,image/png,image/webp"
                aria-label={tx("Choose receipt image")}
                onChange={(event) => {
                  const next = event.target.files?.[0];
                  event.target.value = "";
                  if (!next) return;
                  setNotice("");
                  setError("");
                  if (
                    next.size > 10 * 1024 * 1024 ||
                    !["image/png", "image/jpeg", "image/webp"].includes(
                      next.type
                    )
                  ) {
                    setError(tx("Choose a JPG, PNG or WebP up to 10 MB."));
                  } else setFile(next);
                }}
              />
              <button
                type="button"
                className={control}
                onClick={() => picker.current?.click()}
              >
                <Camera aria-hidden className="size-4" />
                {attached ? tx("Replace receipt") : tx("Add receipt")}
              </button>
              {attached && (
                <button
                  type="button"
                  aria-label={tx("Remove receipt")}
                  title={tx("Remove receipt")}
                  className="inline-flex size-10 items-center justify-center rounded-lg text-[#885048] hover:bg-[#FFF5F1]"
                  onClick={() => {
                    setConfirmDelete(true);
                    setNotice("");
                    setError("");
                  }}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              )}
            </>
          )}
        </div>
        {preview && <ReceiptPreview image={preview} />}
        {(file || confirmDelete) && (
          <div className="mt-2 rounded-xl bg-[#F0F6EF] p-3 text-sm text-[#315B42]">
            {file && <p className="break-all font-semibold">{file.name}</p>}
            <p className="my-2">
              {confirmDelete
                ? tx("Remove this image and keep the purchase?")
                : attached
                  ? tx("Replace the current image? This won’t change the amount or points.")
                  : tx("Attach this image to the saved purchase. No AI reading or new expense.")}
            </p>
            <button
              type="button"
              className={control}
              onClick={() => void (confirmDelete ? remove() : upload())}
            >
              {confirmDelete
                ? tx("Remove image")
                : attached
                  ? tx("Confirm replacement")
                  : tx("Attach receipt")}
            </button>
            <button
              type="button"
              className="min-h-10 px-3 font-semibold underline"
              onClick={() => {
                setFile(undefined);
                setConfirmDelete(false);
                setError("");
              }}
            >
              {tx("Cancel")}
            </button>
          </div>
        )}
      </fieldset>
      {(notice || busy) && (
        <p className="mt-2 text-xs text-[#315B42]" role="status">
          {busy ? tx("Working on your receipt…") : tx(notice)}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-800" role="alert">
          {tx(error)}{" "}
          <button className="underline" type="button" onClick={onRefresh}>
            {tx("Refresh history")}
          </button>
        </p>
      )}
    </div>
  );
}

function ReceiptPreview({ image }: { image: Blob }) {
  const tx = useSiteText();
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = URL.createObjectURL(image);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [image]);
  if (!url) return null;
  return (
    <div className="mt-3 max-w-md">
      <img
        className="max-h-[55vh] w-full rounded-xl border border-[#D8E8D9] bg-white object-contain"
        src={url}
        alt={tx("Original receipt")}
      />
      <a
        className="mt-1 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#315B42] underline"
        href={url}
        download={
          "pet-receipt." +
          (image.type === "image/jpeg" ? "jpg" : image.type.split("/")[1])
        }
      >
        <Download aria-hidden className="size-4" />
        {tx("Download receipt")}
      </a>
    </div>
  );
}
