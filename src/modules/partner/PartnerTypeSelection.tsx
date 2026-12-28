import { useSiteText } from "@/i18n/language";
import { ArrowRight, Building2, HeartHandshake, Store } from "lucide-react";
import { Link } from "react-router-dom";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import IdentitySwitchAction from "@/components/account/IdentitySwitchAction";

export default function PartnerTypeSelection() {
  const tx = useSiteText();
  return (
    <AccountContentContainer className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-6 sm:py-12">
      <div className="mb-7 max-w-3xl">
        <p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[0.13em] text-[#4E8060]"><HeartHandshake className="size-4" aria-hidden="true" />{" " + tx("Mutopia for care partners")}</p>
        <h1 className="font-comfortaa text-2xl font-bold text-[#315B42] sm:text-3xl">{tx("Choose how you work with pet families")}</h1>
        <p className="mt-3 text-sm leading-6 text-[#66796A]">{tx("Choose the service path that fits your business. Your pet-parent login stays the same; an approved or registered partner profile opens its own work area.")}</p>
      </div>

      <div className="mb-5 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] p-4 text-sm leading-6 text-[#58715D]">
        {tx("Mutopia currently supports independent at-your-door groomers and in-store grooming salons. Other partner types can be added later.")}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-[#D8E8D9] bg-white p-5 shadow-sm sm:p-6">
          <span className="flex size-11 items-center justify-center rounded-xl bg-[#EAF4EA] text-[#4F8060]"><Building2 className="size-5" aria-hidden="true" /></span>
          <p className="mt-4 text-xs font-bold uppercase tracking-wide text-[#4E8060]">{tx("Existing partner path")}</p>
          <h2 className="mt-1 font-comfortaa text-lg font-bold text-[#315B42]">{tx("Independent at-your-door groomer")}</h2>
          <p className="mt-2 text-sm leading-6 text-[#66796A]">{tx("For independent groomers who travel to the pet parent’s home or another agreed location. Use the existing application, booking, work and earnings dashboard.")}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <IdentitySwitchAction mode="customer" targetPath="/groomer/dashboard" />
            <Link to="/groomer/dashboard" className="inline-flex items-center gap-1 text-xs font-bold text-[#3F7652]">{tx("Open existing groomer dashboard") + " "}<ArrowRight className="size-3.5" aria-hidden="true" /></Link>
          </div>
        </article>

        <article className="rounded-2xl border-2 border-[#91B69A] bg-[#F7FBF7] p-5 shadow-sm sm:p-6">
          <span className="flex size-11 items-center justify-center rounded-xl bg-[#E0EFE1] text-[#3F7652]"><Store className="size-5" aria-hidden="true" /></span>
          <p className="mt-4 text-xs font-bold uppercase tracking-wide text-[#4E8060]">{tx("Salon partner workspace")}</p>
          <h2 className="mt-1 font-comfortaa text-lg font-bold text-[#315B42]">{tx("In-store grooming salon")}</h2>
          <p className="mt-2 text-sm leading-6 text-[#66796A]">{tx("Accept direct appointment requests at your salon or studio. Collect payment in person and scan the pet QR at handoff. Approved groomers can offer home visits too.")}</p>
          <Link to={`/partner/setup?partner_type=salon${window.location.search.replace(/^\?/, "&")}`} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#315F42]">{tx("Set up salon workspace") + " "}<ArrowRight className="size-4" aria-hidden="true" /></Link>
        </article>
      </div>
    </AccountContentContainer>
  );
}
