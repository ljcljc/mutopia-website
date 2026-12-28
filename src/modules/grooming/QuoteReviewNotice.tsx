import { useSiteText } from "@/i18n/language";
export function QuoteReviewNotice({ refund = false }: { refund?: boolean }) {
  const tx = useSiteText();
  return (
    <div
      role="status"
      className="rounded-2xl border border-[#f2d4a9] bg-[#fff9ed] p-4 text-left text-sm leading-6 text-[#563918]"
    >
      <p className="font-bold">{tx("Payment received")}</p>
      <p>
        {refund
          ? tx("Your appointment was canceled. We’re checking whether your payment was refunded.")
          : tx("Your appointment is not confirmed. We’re reviewing your booking.")}{" "}
        {tx("Please don’t pay again.")}
      </p>
    </div>
  );
}
