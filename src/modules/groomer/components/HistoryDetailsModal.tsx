import { useSiteText } from "@/i18n/language";
import { useMemo, useState } from "react";
import { ReceiptServices } from "@/components/booking/ReceiptServices";
import { Icon } from "@/components/common/Icon";
import { Spinner } from "@/components/common/Spinner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/components/ui/use-mobile";
import { cn } from "@/components/ui/utils";
import type { GroomerHistoryDetailOut } from "@/lib/api";
import { ClientReviewCard, type ClientReviewCardData } from "@/modules/groomer/components/ClientReviewCard";

interface HistoryDetailsLineItem {
  label: string;
  amount: string;
}

interface HistoryDetailsTimelineItem {
  label: string;
  value: string;
}

interface HistoryDetailsContent {
  dateLabel: string;
  timeline: HistoryDetailsTimelineItem[];
  transactions: Array<{ kind: "service" | "refund" | "tip"; amount: string; items: HistoryDetailsLineItem[]; subtotal?: string; gst?: string }>;
  receiptServices?: GroomerHistoryDetailOut["receipt_services"];
  cancellation?: {
    reason: string;
    canceledAt: string;
    refundedAmount: string;
  } | null;
  termination?: {
    reason: string;
    description: string;
    refundedAmount: string;
    resolutionLabel: string;
  } | null;
}

export interface HistoryDetailsAppointment {
  id: string;
  date?: string;
  petName: string;
  breed: string;
  serviceLabel?: string;
}

interface HistoryDetailsModalProps {
  appointment: HistoryDetailsAppointment | null;
  detail?: GroomerHistoryDetailOut | null;
  isLoading?: boolean;
  onClose: () => void;
  open: boolean;
}

const detailsByAppointmentId: Record<string, HistoryDetailsContent> = {
  "history-max": {
    dateLabel: "Mar 12",
    timeline: [
      { label: "Start travel", value: "1:10 PM" },
      { label: "Check in", value: "1:42 PM" },
      { label: "Start service", value: "1:55 PM" },
      { label: "Complete service", value: "3:28 PM" },
    ],
    transactions: [],

  },
};

const emptyDetails: HistoryDetailsContent = {
  dateLabel: "",
  timeline: [],
  transactions: [],

};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function getString(source: Record<string, unknown>, keys: string[], fallback: string = ""): string {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return fallback;
}

function getArray(source: Record<string, unknown>, key: string): Record<string, unknown>[] {
  const value = source[key];
  return Array.isArray(value) ? value.map(asRecord) : [];
}

function formatAmount(value: unknown, fallback = "$0") {
  if (value === null || value === undefined || value === "") return fallback;
  const raw = typeof value === "number" ? value.toFixed(2) : String(value);
  return raw.startsWith("$") ? raw : `$${raw}`;
}

function formatShortDate(value: string): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatTimelineTime(value: string): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function getCancellationRecord(detail: Record<string, unknown>): Record<string, unknown> {
  return asRecord(detail.cancellation);
}

function getCanceledAt(detail: Record<string, unknown>, timelineRecord: Record<string, unknown>): string {
  const cancellation = getCancellationRecord(detail);
  return (
    getString(timelineRecord, ["canceled", "cancelled", "canceled_at", "cancelled_at", "user_canceled", "groomer_canceled"]) ||
    getString(detail, ["canceled_at", "cancelled_at", "canceled_time", "cancelled_time"]) ||
    getString(cancellation, ["canceled_at", "cancelled_at", "created_at"])
  );
}

function mapSnapshotItems(items: Record<string, unknown>[]): HistoryDetailsLineItem[] {
  return items.map((item, index) => ({
    label: getString(item, ["name", "label", "title"], `Item ${index + 1}`),
    amount: formatAmount(getString(item, ["amount", "price", "total", "subtotal"], "0")),
  }));
}

function getCancellationTimelineItem(
  detail: Record<string, unknown>,
  timelineRecord: Record<string, unknown>,
): HistoryDetailsTimelineItem | null {
  const cancellation = getCancellationRecord(detail);
  const canceledBy = getString(detail, ["canceled_by", "cancelled_by"]) || getString(cancellation, ["canceled_by", "cancelled_by"]);
  const canceledAt = getCanceledAt(detail, timelineRecord);

  if (!canceledAt) return null;

  const normalizedCanceledBy = canceledBy.toLowerCase();
  const label = normalizedCanceledBy.includes("groomer")
    ? "Groomer canceled"
    : normalizedCanceledBy.includes("user") || normalizedCanceledBy.includes("customer")
      ? "User canceled"
      : "Canceled";

  return { label, value: formatTimelineTime(canceledAt) };
}

function getCancellationDetails(
  detail: Record<string, unknown>,
  timelineRecord: Record<string, unknown>,
): HistoryDetailsContent["cancellation"] {
  const cancellation = getCancellationRecord(detail);
  const canceledAt = getCanceledAt(detail, timelineRecord);
  const explicitCancelReason = getString(detail, ["cancel_reason", "cancellation_reason"]);
  const reason =
    explicitCancelReason ||
    getString(cancellation, ["reason", "cancel_reason", "cancellation_reason", "description"]);
  const refundedAmount =
    getString(detail, ["refund_amount", "refunded_amount", "refundable_service_fee"]) ||
    getString(cancellation, ["refund_amount", "refunded_amount", "refundable_service_fee"]);
  const hasCancellationSignal = Object.keys(cancellation).length > 0 || Boolean(canceledAt || explicitCancelReason);

  if (!hasCancellationSignal) return null;

  return {
    reason: reason || "-",
    canceledAt: canceledAt ? formatTimelineTime(canceledAt) : "-",
    refundedAmount: formatAmount(refundedAmount || "0"),
  };
}

function buildDetailsFromApi(detail: GroomerHistoryDetailOut | null | undefined): HistoryDetailsContent | null {
  if (!detail || Object.keys(detail).length === 0) return null;

  const timelineRecord = asRecord(detail.timeline);
  const timelineMap: Array<[string, string]> = [
    ["Start travel", "start_travel"],
    ["Check in", "check_in"],
    ["Start service", "start_service"],
    ["Complete service", "complete_service"],
    ["Termination", "termination"],
  ];
  const timeline = timelineMap
    .map(([label, key]) => ({ label, value: getString(timelineRecord, [key]) }))
    .filter((item) => item.value);
  const cancellationTimelineItem = getCancellationTimelineItem(detail, timelineRecord);
  if (cancellationTimelineItem && !timeline.some((item) => item.label === cancellationTimelineItem.label)) {
    timeline.push(cancellationTimelineItem);
  }

  const termination = asRecord(detail.termination);
  const cancellation = getCancellationDetails(detail, timelineRecord);

  return {
    dateLabel: formatShortDate(getString(detail, ["date", "scheduled_time", "created_at"])),
    timeline,
    transactions: getArray(detail, "transactions").map((transaction) => ({
      kind: (["service", "refund", "tip"].includes(getString(transaction, ["kind"])) ? getString(transaction, ["kind"]) : "service") as "service" | "refund" | "tip",
      amount: formatAmount(transaction.amount),
      items: mapSnapshotItems(getArray(transaction, "items")),
      subtotal: transaction.subtotal == null ? undefined : formatAmount(transaction.subtotal),
      gst: transaction.gst == null ? undefined : formatAmount(transaction.gst),
    })),
    receiptServices: detail.receipt_services,
    cancellation,
    termination: Object.keys(termination).length
      ? {
          reason: getString(termination, ["reason"], "-"),
          description: getString(termination, ["description"], "-"),
          refundedAmount: formatAmount(getString(termination, ["refunded_amount"], "0")),
          resolutionLabel: getString(termination, ["resolution_label", "resolution"], "-"),
        }
      : null,
  };
}

export function HistoryDetailsModal({
  appointment,
  detail,
  isLoading = false,
  onClose,
  open,
}: HistoryDetailsModalProps) {
  const tx = useSiteText();
  const isMobile = useIsMobile();
  const [localReply, setLocalReply] = useState<{ reviewId: number; reply: string } | null>(null);

  const review = useMemo<ClientReviewCardData | null>(() => {
    const raw = asRecord(detail?.review);
    const reviewId = Number(raw.id);
    if (!Number.isInteger(reviewId) || reviewId <= 0) return null;
    return {
      reviewId,
      userName: getString(detail ?? {}, ["user_name"], "Client"),
      avatarUrl: getString(raw, ["avatar_url"]) || null,
      rating: Number(raw.rating) || 0,
      comment: getString(raw, ["comment"]),
      reply: localReply?.reviewId === reviewId ? localReply.reply : getString(raw, ["groomer_reply"]) || null,
    };
  }, [detail, localReply]);

  const details = useMemo(() => {
    const apiDetails = buildDetailsFromApi(detail);
    if (apiDetails) {
      return {
        ...apiDetails,
        dateLabel: apiDetails.dateLabel || appointment?.date || "",
      };
    }

    if (!appointment) {
      return emptyDetails;
    }

    const fallbackDetails = detailsByAppointmentId[appointment.id] ?? emptyDetails;
    return {
      ...fallbackDetails,
      dateLabel: fallbackDetails.dateLabel || appointment.date || "",
    };
  }, [appointment, detail]);

  let serviceNumber = 0;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent
        overlayClassName={isMobile ? "service-area-dialog-overlay" : undefined}
        className={cn(
          "overflow-hidden border-none bg-[#FFF9ED] p-0 [&>button]:hidden",
          isMobile
            ? "service-area-dialog inset-x-0! bottom-0! top-auto! mx-auto! flex! max-h-[88vh]! w-full! max-w-none! translate-x-0! translate-y-0! flex-col! gap-0! rounded-b-none rounded-t-[calc(24*var(--px393))] shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)]"
            : "left-1/2! top-1/2! flex! max-h-[88vh]! w-[393px]! max-w-[calc(100vw-32px)]! -translate-x-1/2! -translate-y-1/2! flex-col! gap-0! rounded-[24px] shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)]",
        )}
      >
        <DialogTitle className="sr-only">{tx("History details")}</DialogTitle>
        <DialogDescription className="sr-only">{tx("View history details of the completed appointment.")}</DialogDescription>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="sticky top-0 z-10 shrink-0 bg-[#FFF9ED] px-[calc(20*var(--px393))] pb-[calc(16*var(--px393))] pt-[calc(20*var(--px393))] sm:px-5 sm:pb-4 sm:pt-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-comfortaa text-[12px] font-bold leading-[18px] text-[#8B6357]">{tx("History details")}</p>
                <h3 className="mt-[4px] truncate font-comfortaa text-[20px] font-bold leading-[30px] text-[#4A2C55]">
                  {appointment ? `${appointment.petName} (${appointment.breed})` : tx("History details")}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex size-5 shrink-0 items-center justify-center text-[#8B6357] transition-colors hover:text-[#6E4F46]"
                aria-label={tx("Close history details dialog")}
              >
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                  <path d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-[calc(20*var(--px393))] pb-[calc(20*var(--px393))] pt-[calc(16*var(--px393))] sm:px-5 sm:pb-5 sm:pt-4">
            <div className="flex flex-col gap-3">
              {isLoading ? (
                <div className="flex min-h-[96px] flex-col items-center justify-center gap-3 rounded-[12px] bg-white px-4 py-4">
                  <Spinner size={32} color="#DE6A07" showTrack trackOpacity={0.22} />
                  <p className="font-comfortaa text-[13px] font-medium leading-5 text-[#8B6357]">{tx("Loading details...")}</p>
                </div>
              ) : (
                <>
                  {details.dateLabel || details.timeline.length > 0 ? (
                    <div className="font-comfortaa">
                      {details.dateLabel ? (
                        <p className="mb-[4px] text-[13px] font-bold leading-5 text-[rgba(139,99,87,0.6)]">{details.dateLabel}</p>
                      ) : null}
                      {details.timeline.map((item) => (
                        <p key={item.label} className="text-[16px] leading-[27px] text-[#4A3C2A]">
                          {tx(item.label)}: <span className="text-[#6B7280]">{item.value}</span>
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {details.termination ? (
                    <section className="border-t border-[#2F2A26] pt-2 font-comfortaa">
                      <div className="space-y-[4px] text-[16px] leading-[23px] text-[#4A3C2A]">
                        <p>{tx("Reason of termination:") + " "}<span className="text-[#6B7280]">{details.termination.reason}</span></p>
                        <p>{tx("Description:") + " "}<span className="text-[#6B7280]">{details.termination.description}</span></p>
                        <p>{tx("Refund service fee:") + " "}<span className="text-[#DE6A07]">{details.termination.refundedAmount}</span></p>
                      </div>
                      {details.termination.resolutionLabel && details.termination.resolutionLabel !== "-" ? (
                        <div className="mt-2 inline-flex h-6 items-center rounded-full bg-[#DCFCE7] px-2 text-[#27AE60]">
                          <Icon name="check-green" className="mr-1 size-[14px]" aria-hidden="true" />
                          <span className="text-[10px] font-bold leading-[14px]">{details.termination.resolutionLabel}</span>
                        </div>
                      ) : null}
                    </section>
                  ) : null}
                  {details.cancellation ? (
                    <section className="border-t border-[#2F2A26] pt-2 font-comfortaa">
                      <div className="space-y-[4px] text-[16px] leading-[23px] text-[#4A3C2A]">
                        <p>{tx("Reason of cancellation:") + " "}<span className="text-[#6B7280]">{details.cancellation.reason}</span></p>
                        <p>{tx("Cancellation time:") + " "}<span className="text-[#6B7280]">{details.cancellation.canceledAt}</span></p>
                        <p>{tx("Refund amount:") + " "}<span className="text-[#DE6A07]">{details.cancellation.refundedAmount}</span></p>
                      </div>
                    </section>
                  ) : null}
                  {details.receiptServices && (details.receiptServices.groups.length || details.receiptServices.unlinked_refunds?.length) ? (
                    <ReceiptServices receipt={details.receiptServices} />
                  ) : (
                    <section className="rounded-[12px] bg-white px-6 py-6 shadow-[0px_8px_12px_-5px_rgba(0,0,0,0.10)] font-comfortaa text-[#4A3C2A]">
                      <h4 className="text-[16px] font-semibold leading-7">{tx("Services provided")}</h4>
                      {details.transactions.length === 0 ? (
                        <p className="mt-3 text-[13px] text-[#6B7280]">{tx("Payment details unavailable")}</p>
                      ) : details.transactions.map((transaction, index) => {
                        if (transaction.kind === "service") serviceNumber += 1;
                        return <div key={index} className="mt-4">
                          {transaction.items.length > 0 ? transaction.items.map((item, itemIndex) => (
                            <div key={itemIndex} className="flex justify-between gap-4 border-b border-[#2F2A26] py-2 text-[13px]">
                              <span>{tx(item.label)}</span><span className="shrink-0">{item.amount}</span>
                            </div>
                          )) : transaction.kind === "service" ? <p className="text-[12px] text-[#6B7280]">{tx("Details unavailable")}</p> : null}
                          {transaction.subtotal && <div className="flex justify-between gap-4 border-t border-[#2F2A26] pt-2 text-[13px]"><span>{tx("Subtotal")}</span><span>{transaction.subtotal}</span></div>}
                          {transaction.gst && <div className="flex justify-between gap-4 py-1 text-[13px]"><span>{tx("GST (5%)")}</span><span>{transaction.kind === "refund" ? `-${transaction.gst}` : transaction.gst}</span></div>}
                          <div className="flex justify-between gap-4 border-t border-[#2F2A26] pt-2 text-[16px] font-semibold">
                            <span>{transaction.kind === "tip" ? tx("Tips") : transaction.kind === "refund" ? tx("Refund total") : tx("Service paid {0}", serviceNumber)}</span>
                            <span>{transaction.kind === "refund" ? `-${transaction.amount}` : transaction.amount}</span>
                          </div>
                        </div>;
                      })}
                    </section>
                  )}
                  {review && <ClientReviewCard review={review} onReply={(reviewId, reply) => setLocalReply({ reviewId, reply })} className="rounded-[12px] bg-white px-5 py-5 shadow-[0px_8px_12px_-5px_rgba(0,0,0,0.10)]" />}
                </>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
