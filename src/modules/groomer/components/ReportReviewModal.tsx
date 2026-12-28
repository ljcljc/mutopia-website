import { useSiteText } from "@/i18n/language";
import { useState } from "react";
import { CustomTextarea } from "@/components/common";
import { Icon } from "@/components/common/Icon";
import { GroomerLinkButton } from "@/modules/groomer/components/GroomerLinkButton";
import { GroomerPrimaryActionButton } from "@/modules/groomer/components/GroomerPrimaryActionButton";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/components/ui/use-mobile";
import { cn } from "@/components/ui/utils";

interface ReportReviewModalProps {
  evidenceName: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onEvidenceChange: (file: File | null) => void;
  onReasonChange: (value: string) => void;
  onSubmit: () => void;
  open: boolean;
  reason: string;
}

export function ReportReviewModal({
  evidenceName,
  isSubmitting = false,
  onClose,
  onEvidenceChange,
  onReasonChange,
  onSubmit,
  open,
  reason,
}: ReportReviewModalProps) {
  const tx = useSiteText();
  const isMobile = useIsMobile();
  const [isUploadDragging, setIsUploadDragging] = useState(false);

  const handleEvidenceSelected = (file?: File) => {
    onEvidenceChange(file ?? null);
    setIsUploadDragging(false);
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent
        overlayClassName={isMobile ? "service-area-dialog-overlay" : undefined}
        className={cn(
          "overflow-hidden bg-white p-0 [&>button]:hidden",
          isMobile
            ? "service-area-dialog inset-x-0! bottom-0! top-auto! mx-auto! grid! max-h-[85vh]! w-full! max-w-none! translate-x-0! translate-y-0! gap-0! rounded-b-none rounded-t-[calc(24*var(--px393))] shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)]"
            : "left-1/2! top-1/2! grid! w-[min(520px,calc(100vw-48px))]! max-w-[520px]! max-h-[85vh]! -translate-x-1/2! -translate-y-1/2! gap-0! rounded-[20px] shadow-[0px_24px_60px_rgba(74,44,85,0.16)]",
        )}
      >
        <DialogTitle className="sr-only">{tx("Report review")}</DialogTitle>
        <DialogDescription className="sr-only">{tx("Submit a review report with a reason and optional evidence.")}</DialogDescription>

        <div
          className={cn(
            "flex flex-col gap-4 overflow-y-auto px-[calc(20*var(--px393))] py-[calc(20*var(--px393))] sm:px-5 sm:py-5",
            isMobile ? "" : "max-h-[85vh]",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-comfortaa text-[12px] font-bold leading-[18px] text-[#8B6357]">{tx("Account > Performance Details")}</p>
              <h3 className="mt-1 font-comfortaa text-[20px] font-bold leading-[30px] text-[#4A2C55]">{tx("Report review")}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex size-5 shrink-0 items-center justify-center text-[#8B6357] transition-colors hover:text-[#6E4F46]"
              aria-label={tx("Close report review dialog")}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="flex flex-col gap-3">
            <div>
              <p className="font-comfortaa text-[16px] font-semibold leading-7 text-[#4A3C2A]">{tx("Tell us your experience")}</p>
              <p className="font-comfortaa text-[12.25px] leading-[17.5px] text-[#4A5565]">{tx("Why would you report this review")}</p>
            </div>
            <CustomTextarea
              label=""
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              placeholder={tx("Share your reasons")}
              disabled={isSubmitting}
              showResizeHandle={false}
              className="h-[120px] min-h-[120px] rounded-xl px-4 py-3 font-comfortaa text-[12px] leading-[18px] text-[#4A2C55] placeholder:text-[#717182]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <p className="font-comfortaa text-[12.25px] leading-[17.5px] text-[#4A5565]">{tx("Upload evidence (optional)")}</p>
            <label
              htmlFor="report-review-evidence"
              aria-disabled={isSubmitting}
              onDragEnter={() => setIsUploadDragging(true)}
              onDragOver={(event) => {
                event.preventDefault();
                setIsUploadDragging(true);
              }}
              onDragLeave={() => setIsUploadDragging(false)}
              onDrop={(event) => {
                if (isSubmitting) return;
                event.preventDefault();
                handleEvidenceSelected(event.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex h-[100px] w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-[1.5px] border-[#DE6A07] bg-neutral-50 px-4 text-center shadow-[0px_4px_10px_rgba(0,0,0,0.15)] transition-[background-color,opacity] hover:bg-[#FFF8F1] active:opacity-90",
                isSubmitting && "pointer-events-none opacity-60",
                isUploadDragging && "bg-[rgba(222,106,7,0.05)]",
              )}
            >
              <span className="flex items-center gap-1 font-comfortaa text-[12px] font-bold leading-[17.5px] text-[#8B6357]">
                <Icon name="add-2" className="size-5 text-[#8B6357]" aria-hidden="true" />
                <span>{evidenceName || tx("Click to upload")}</span>
              </span>
              <span className="mt-1 text-center font-sans text-[12.25px] leading-[17.5px] text-[#A3A3A3]">
                {tx("JPG, JPEG, PNG less than 10MB")}
              </span>
            </label>
              <input
                id="report-review-evidence"
                type="file"
                accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                className="sr-only"
                disabled={isSubmitting}
                onChange={(event) => handleEvidenceSelected(event.target.files?.[0])}
              />
          </div>

          <div className="flex flex-col gap-[10px]">
            <GroomerPrimaryActionButton fullWidth onClick={onSubmit} disabled={isSubmitting} loading={isSubmitting}>
              {tx("Send")}
            </GroomerPrimaryActionButton>
            <div className="flex h-12 items-center justify-center">
              <GroomerLinkButton onClick={onClose} disabled={isSubmitting}>
                <span className="font-comfortaa text-[13px] leading-[19.5px] text-[#8B6357] underline">{tx("Cancel")}</span>
              </GroomerLinkButton>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
