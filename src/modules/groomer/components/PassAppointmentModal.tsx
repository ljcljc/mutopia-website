import { useSiteText } from "@/i18n/language";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/components/ui/use-mobile";
import { cn } from "@/components/ui/utils";

interface PassAppointmentModalProps {
  open: boolean;
  onClose: () => void;
  contextLabel: string;
  returnLabel: string;
  onConfirm?: () => Promise<void> | void;
  isSubmitting?: boolean;
}

export function PassAppointmentModal({
  open,
  onClose,
  contextLabel,
  returnLabel,
  onConfirm,
  isSubmitting = false,
}: PassAppointmentModalProps) {
  const tx = useSiteText();
  const isMobile = useIsMobile();

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        overlayClassName={isMobile ? "service-area-dialog-overlay z-[70]!" : "z-[70]!"}
        className={cn(
          "flex flex-col overflow-hidden border-none bg-white p-0 gap-0 [&>button]:hidden",
          isMobile
            ? "service-area-dialog inset-x-0! bottom-0! top-auto! z-[75]! mx-auto! flex! max-h-[80vh]! w-full! max-w-none! translate-x-0! translate-y-0! rounded-b-none rounded-t-[calc(24*var(--px393))] shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)]"
            : "left-1/2! top-1/2! z-[75]! flex! max-h-[min(80vh,420px)]! w-[min(420px,calc(100vw-48px))]! max-w-[420px]! -translate-x-1/2! -translate-y-1/2! rounded-[24px] shadow-[0px_24px_60px_rgba(74,44,85,0.16)]",
        )}
      >
        <DialogTitle className="sr-only">{tx("Pass appointment")}</DialogTitle>
        <DialogDescription className="sr-only">{tx("Confirm passing this appointment to another groomer.")}</DialogDescription>

        <div className="flex min-h-0 flex-1 flex-col bg-white">
          <div className="sticky top-0 z-10 shrink-0 bg-white px-[calc(20*var(--px393))] pb-[calc(16*var(--px393))] pt-[calc(20*var(--px393))] sm:px-5 sm:pb-4 sm:pt-5">
            <p className="font-comfortaa text-[12px] leading-[18px] text-[#A07D72]">{contextLabel}</p>
            <h3 className="mt-1 font-comfortaa text-[20px] leading-[30px] text-[#4A2C55]">{tx("Pass appointment")}</h3>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-[calc(20*var(--px393))] pb-[max(calc(20*var(--px393)),env(safe-area-inset-bottom))] sm:px-5 sm:pb-[max(20px,env(safe-area-inset-bottom))]">
            <p className="font-comfortaa text-[14px] leading-[28px] text-[#4A2C55]">
              {tx("If you confirm, the appointment will be passed to another groomer and you won't have access to it anymore.")}
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={onConfirm}
                disabled={isSubmitting}
                className="inline-flex h-12 items-center justify-center rounded-full bg-[#06AF3D] px-4 font-comfortaa text-[16px] leading-6 text-white shadow-[0px_8px_18px_rgba(6,175,61,0.22)]"
              >
                {isSubmitting ? tx("Passing...") : tx("Pass appointment")}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-12 items-center justify-center rounded-full border border-[#F08A12] bg-white px-4 font-comfortaa text-[16px] leading-6 text-[#F08A12]"
              >
                {returnLabel}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
