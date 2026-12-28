import { useLanguage, useSiteText, uiText } from "@/i18n/language";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import {
  getPetCareSharing,
  updatePetCareSharing,
  type PetCareSharingOut,
} from "@/lib/api";

interface SharingProps {
  petId: number;
  petName: string;
  visitReview?: boolean;
  savingVisit?: boolean;
}

export default function PetCareSharingSection(props: SharingProps) {
  return <SharingForPet key={props.petId} {...props} />;
}

function SharingForPet({
  petId,
  petName,
  visitReview,
  savingVisit,
}: SharingProps) {
  const tx = useSiteText();
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<PetCareSharingOut | null>(null);
  const [draft, setDraft] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setNotice("");
    setData(null);
    getPetCareSharing(petId)
      .then((result) => {
        if (!active) return;
        if (
          result.pet_id !== petId ||
          !Array.isArray(result.partners) ||
          result.partners.some((partner) => typeof partner.shared !== "boolean")
        ) {
          throw new Error("Could not verify salon access for this pet.");
        }
        setData(result);
        setDraft(
          Object.fromEntries(
            result.partners.map((partner) => [
              partner.partner_id,
              partner.shared,
            ])
          )
        );
      })
      .catch((cause) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : uiText("Could not load sharing settings.")
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [petId, revision]);

  // Check again when the owner returns from another window. Keep an open editor intact.
  useEffect(() => {
    if (!visitReview || open || savingVisit) return;
    const refresh = () => setRevision((count) => count + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [visitReview, open, savingVisit]);

  async function save(partnerId: number) {
    const allow = Boolean(draft[partnerId]);
    setSavingId(partnerId);
    setError("");
    setNotice("");
    try {
      const result = await updatePetCareSharing(petId, partnerId, allow);
      if (
        result.pet_id !== petId ||
        result.partner_id !== partnerId ||
        result.shared !== allow
      ) {
        throw new Error(
          "Could not confirm this change. Check the sharing settings again."
        );
      }
      setData((current) =>
        current
          ? {
              ...current,
              partners: current.partners.map((partner) =>
                partner.partner_id === partnerId
                  ? {
                      ...partner,
                      shared: result.shared,
                      updated_at: result.updated_at,
                    }
                  : partner
              ),
            }
          : current
      );
      setNotice(
        allow
          ? tx("Care notes are now shared with this salon.")
          : tx("Access has been revoked for this salon.")
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : tx("Could not save this sharing change.")
      );
    } finally {
      setSavingId(null);
    }
  }

  const hasChanges = data?.partners.some(
    (partner) => draft[partner.partner_id] !== partner.shared
  );
  const settings = (
    <section
      className={
        visitReview
          ? "min-w-0"
          : "mt-7 rounded-2xl border border-[#D8E8D9] bg-white p-4 shadow-sm sm:p-5"
      }
      aria-labelledby={visitReview ? undefined : "care-sharing-title"}
    >
      {!visitReview && (
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#EAF4EA] text-[#3F7652]">
            <LockKeyhole className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="care-sharing-title"
              className="font-comfortaa text-base font-bold text-[#315B42]"
            >
              {tx("Share care notes with a salon")}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#66796A]">
              {tx("Choose separately for") + " "}{petName}{tx(". A salon appears here after it links a completed grooming report to this pet. Scanning a QR code does not grant access.")}
            </p>
          </div>
        </div>
      )}
      <div className="mt-4 rounded-xl bg-[#F7FBF7] p-3 text-xs leading-5 text-[#58715D]">
        <p>
          {tx("Each salon you approve can see medications, allergies, conditions, surgeries, care restrictions and the 20 most recent visits, including new ones.")}
        </p>
        <p className="mt-2">
          {tx("This includes dates, reasons, observations, findings, treatment, follow-up and extra notes. Attachments and the separate cost field stay private. Prices typed into notes are visible.")}
        </p>
        <p className="mt-2">
          {tx("Revoking access stops future viewing. It can’t recall information already seen or copied.")}
        </p>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-[#FFF5F1] px-3 py-2 text-sm text-[#9B4E35]"
        >
          {tx(error)}{" "}
          {!data && (
            <button
              type="button"
              className="underline"
              onClick={() => setRevision((value) => value + 1)}
            >
              {tx("Retry access check")}
            </button>
          )}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mt-3 flex items-center gap-2 rounded-lg bg-[#F1F8F1] px-3 py-2 text-sm text-[#416B4A]"
        >
          <ShieldCheck className="size-4" aria-hidden="true" />
          {tx(notice)}
        </p>
      )}
      {loading ? (
        <p className="mt-4 rounded-xl bg-[#F7FBF7] p-4 text-center text-sm text-[#718174]">
          {tx("Loading sharing settings…")}
        </p>
      ) : data?.partners.length ? (
        <div className="mt-4 space-y-3">
          {data.partners.map((partner) => {
            const currentValue = partner.shared;
            const nextValue = draft[partner.partner_id] ?? currentValue;
            const dirty = nextValue !== currentValue;
            return (
              <article
                key={partner.partner_id}
                className="flex flex-col gap-3 rounded-xl border border-[#E7EEE7] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <h3 className="[overflow-wrap:anywhere] text-sm font-bold text-[#315B42]">
                    {partner.business_name}
                  </h3>
                  <p className="mt-1 text-xs text-[#718174]">
                    {currentValue ? tx("Access is on") : tx("Access is off")}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#526B57]">
                    <input
                      type="checkbox"
                      aria-label={
                        (tx("Share care notes with") + " ") + partner.business_name
                      }
                      disabled={savingId !== null}
                      checked={nextValue}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setDraft((current) => ({
                          ...current,
                          [partner.partner_id]: checked,
                        }));
                        setNotice("");
                      }}
                    />
                    {tx("Share care notes")}
                  </label>
                  <button
                    type="button"
                    aria-label={(tx("Save access for") + " ") + partner.business_name}
                    onClick={() => void save(partner.partner_id)}
                    disabled={!dirty || savingId !== null}
                    className="rounded-lg bg-[#3F7652] px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {savingId === partner.partner_id ? tx("Saving…") : tx("Save")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        data && (
          <div className="mt-4 rounded-xl border border-dashed border-[#D8E8D9] bg-[#F9FCF9] p-4 text-sm leading-6 text-[#718174]">
            {tx("No linked salon reports for {0} yet. After a salon submits and links a report, you can choose whether to share these care notes.", petName)}
          </div>
        )
      )}
    </section>
  );
  if (!visitReview) return settings;

  const shared = data?.partners.filter((partner) => partner.shared) ?? [];
  const audience =
    shared.length > 1 ? tx("{0} salons", shared.length) : shared[0]?.business_name;
  return (
    <div className="flex flex-wrap items-center gap-x-3 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] px-3 py-1.5 text-xs leading-5 text-[#315B42]">
      <p
        className="min-w-0 flex-1 basis-52 max-h-24 overflow-y-auto [overflow-wrap:anywhere]"
        role="status"
      >
        {loading ? (
          tx("Checking access… Approved salons can see recent visit notes.")
        ) : !data ? (
          tx("Couldn’t check access. Approved salons can see the 20 most recent visit notes, including extra comments.")
        ) : shared.length === 0 ? (
          tx("No salons currently have access to {0}’s visit notes.", petName)
        ) : (
          <>
            <strong>{audience}</strong>
            {" "}{language === "fr" && shared.length > 1
              ? tx("can view {0}’s 20 most recent visit notes, including extra comments. Attachments stay private.", petName)
              : tx("can see {0}’s 20 most recent visit notes, including extra comments. Attachments stay private.", petName)}
          </>
        )}
      </p>
      {!loading && !data && (
        <button
          type="button"
          disabled={savingVisit}
          className="min-h-9 font-semibold underline"
          onClick={() => setRevision((value) => value + 1)}
        >
          {tx("Retry access check")}
        </button>
      )}
      {data && data.partners.length > 0 && (
        <Dialog
          open={open}
          onOpenChange={(next) => {
            if (savingId !== null) return;
            setOpen(next);
            if (!next) setRevision((value) => value + 1);
          }}
        >
          <DialogTrigger
            disabled={savingVisit}
            className="min-h-9 font-semibold underline"
          >
            {tx("Review salon access")}
          </DialogTrigger>
          <DialogContent
            className="max-h-[85dvh] gap-2 overflow-y-auto rounded-2xl bg-white p-4 sm:p-5"
            showCloseButton={savingId === null}
          >
            <DialogTitle className="pr-6 text-[#315B42] [overflow-wrap:anywhere]">
              {tx("Salon access for {0}", petName)}
            </DialogTitle>
            <DialogDescription className="text-sm text-[#526B57]">
              {tx("Save changes for each salon separately. They apply to this pet’s care history right away, even if you discard this visit.")}
            </DialogDescription>
            {settings}
            <DialogClose
              disabled={savingId !== null}
              className="mt-2 min-h-11 rounded-full bg-[#315B42] px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              {hasChanges
                ? tx("Discard unsaved changes and go back")
                : tx("Back to visit")}
            </DialogClose>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
