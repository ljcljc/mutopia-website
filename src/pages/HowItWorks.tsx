import { useSiteText } from "@/i18n/language";
export default function HowItWorks() {
  const tx = useSiteText();
  return (
    <div className="bg-[#f9f1e8] px-5 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto w-full max-w-[960px] rounded-[20px] bg-white px-6 py-8 shadow-[0px_8px_12px_-5px_rgba(0,0,0,0.1)] sm:px-8">
        <h1 className="font-comfortaa text-[28px] font-bold leading-[38px] text-[#4a3c2a] sm:text-[36px] sm:leading-[46px]">
          {tx("How it works")}
        </h1>
      </div>
    </div>
  );
}
