import { useSiteText } from "@/i18n/language";
import type { ReactNode } from "react";
import { CheckCircleIcon } from "lucide-react";

type Props = {
  original: number;
  service: number;
  membership: number;
  payable: number;
  offers: string[];
  paymentLabel: string;
  membershipVerb: "will be" | "was";
  toggle: ReactNode;
};

const money = (amount: number) => `$${amount.toFixed(2)}`;

export function EstimationPriceSummary({ original, service, membership, payable, offers, paymentLabel, membershipVerb, toggle }: Props) {
  const tx = useSiteText();
  return (
    <>
      <div className="flex items-center justify-end gap-2">
        {original > service && <span className="font-comfortaa text-[12.25px] text-[#4a5565]">{tx("was") + " "}{money(original)}</span>}
        <p className="font-comfortaa text-[16px] font-bold text-[#de6a07]">{money(service)}</p>
        {toggle}
      </div>
      <p className="font-comfortaa text-[10px] text-[#de6a07]">{tx("Plus tax")}</p>
      {offers.length > 0 && (
        <div className="flex flex-wrap justify-end gap-2" aria-label={tx("Applied offers")}>
          {offers.map((offer, index) => (
            <span key={`${offer}-${index}`} className="flex items-center gap-1 rounded-xl bg-[#dcfce7] px-3 py-1 font-comfortaa text-[10px] text-[#27ae60]">
              <CheckCircleIcon className="size-3.5" aria-hidden="true" />{offer}
            </span>
          ))}
        </div>
      )}
      {membership > 0 && <p className="font-comfortaa text-[12px] text-[#4a5565]">* {money(membership)}{" " + tx("Membership fee") + " "}{membershipVerb}{" " + tx("added.")}</p>}
      <p className="font-comfortaa text-[12px] text-[#de6a07]">
        {paymentLabel}: {money(service)}{membership > 0 && ` + ${money(membership)}`}{" " + tx("plus tax =") + " "}{money(payable)}
      </p>
    </>
  );
}
