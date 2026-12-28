import { useSiteText } from "@/i18n/language";
import type { ReceiptRefundOut, ReceiptServicesOut } from "@/lib/api";
import { cn } from "@/components/ui/utils";

function formatAmount(amount: string) {
  const trimmed = String(amount ?? "").trim();
  return trimmed.startsWith("$") ? trimmed : `$${trimmed || "0.00"}`;
}

function ReceiptRefund({ refund, gstLabel }: { refund: ReceiptRefundOut; gstLabel: string }) {
  const tx = useSiteText();
  return (
    <div className="mt-4 text-sm">
      {refund.status === "pending" ? <h4 className="py-2 font-bold">{tx("Refund pending")}</h4> : null}
      {(refund.items ?? (refund.subtotal ? [{ label: "Refund", amount: refund.subtotal }] : [])).map((line, index) => (
        <div key={index} className="flex justify-between gap-3 py-2"><span>{tx(line.label)}</span><span>-{formatAmount(line.amount)}</span></div>
      ))}
      {refund.gst === null || Number(String(refund.gst).replace(/[$,]/g, "")) > 0 ? (
        <div className="flex justify-between gap-3 py-2 text-[#6B7280]">
          <span>{gstLabel}</span>
          <span>{refund.gst === null ? tx("Pending review") : `-${formatAmount(refund.gst)}`}</span>
        </div>
      ) : null}
      <div className="mt-1 flex justify-between gap-3 border-t-2 border-[#403052] pt-4 text-lg"><span>{tx("Refund total")}</span><span>-{formatAmount(refund.total)}</span></div>
    </div>
  );
}

export function ReceiptServices({ receipt, className }: { receipt: ReceiptServicesOut; className?: string }) {
  const tx = useSiteText();
  return (
    <div className={cn("rounded-[20px] bg-[#F8F9FA] p-5 font-comfortaa text-[#403052]", className)}>
      <h3 className="mb-5 text-xl">{tx("Services provided")}</h3>
      {receipt.groups.map((group, groupIndex) => (
        <div key={group.id} className={groupIndex ? "mt-6" : ""}>
          {receipt.groups.length > 1 ? <h4 className="mb-2 text-sm font-bold">{group.kind === "tip" ? tx("Tips") : tx("Service paid {0}", groupIndex + 1)} · {group.created_at}</h4> : null}
          {group.items.map((line, index) => (
            <div key={index} className={`flex justify-between gap-3 py-3 text-sm ${index < group.items.length - 1 ? "border-b border-[#DFE2E5]" : ""}`}>
              <span className="wrap-anywhere">{tx(line.label)}</span><span className="shrink-0">{formatAmount(line.amount)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-3 border-t-[3px] border-[#DFE2E5] pt-4 text-sm text-[#6B7280]"><span>{tx("Subtotal")}</span><span className="text-[#403052]">{formatAmount(group.subtotal)}</span></div>
          <div className="flex justify-between gap-3 py-2 text-sm text-[#6B7280]"><span>{receipt.gst_label}</span><span className="text-[#403052]">{formatAmount(group.gst)}</span></div>
          <div className="mt-1 flex justify-between gap-3 border-t-2 border-[#403052] pt-4 text-lg"><span>{receipt.has_refund ? tx("Service total (Paid)") : tx("Total")}</span><span className="shrink-0">{formatAmount(group.total)}</span></div>
          {group.refunds.map((refund) => <ReceiptRefund key={refund.id} refund={refund} gstLabel={receipt.gst_label} />)}
        </div>
      ))}
      {receipt.unlinked_refunds?.map((refund) => <ReceiptRefund key={refund.id} refund={refund} gstLabel={receipt.gst_label} />)}
    </div>
  );
}
