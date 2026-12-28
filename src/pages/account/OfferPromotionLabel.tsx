import { useSiteText } from "@/i18n/language";
type Props = { promoted?: boolean; sponsored?: boolean };

export default function OfferPromotionLabel({ promoted, sponsored }: Props) {
  const tx = useSiteText();
  if (promoted !== true) return null;
  return (
    <span className="inline-flex shrink-0 rounded-full border border-[#D4E2C3] bg-[#F1F6EB] px-2 py-0.5 text-xs font-semibold text-[#3C582F]">
      {sponsored === true ? tx("Sponsored") : tx("Promoted")}
    </span>
  );
}
