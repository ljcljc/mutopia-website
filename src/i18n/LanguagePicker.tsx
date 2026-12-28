import { ChevronDown, Globe2 } from "lucide-react";
import { languages, setLanguage, useLanguage } from "./language";

export function LanguagePicker() {
  const selected = useLanguage();
  const language = languages[selected];
  return (
    <label className="relative inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-xs font-semibold text-[#365c42] transition-colors hover:bg-[#e8f1e5] focus-within:ring-2 focus-within:ring-[#587538]">
      <Globe2 size={16} aria-hidden="true" />
      <span aria-hidden="true">{language.short}</span>
      <ChevronDown size={12} aria-hidden="true" className="hidden sm:block" />
      <select
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label={language.label}
        value={selected}
        onChange={e => setLanguage(e.target.value)}
      >
        {Object.entries(languages).map(([code, item]) => (
          <option key={code} value={code} lang={item.locale}>{item.name}</option>
        ))}
      </select>
    </label>
  );
}
