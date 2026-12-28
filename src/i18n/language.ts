import { useSyncExternalStore } from "react";
import fr from "./fr.json";
import zh from "./zh.json";

export const languageKey = "mutopia.language.v1";
export const languages = {
  en: { name: "English", locale: "en-CA", label: "Language", short: "EN" },
  fr: { name: "Français", locale: "fr-CA", label: "Langue", short: "FR" },
  zh: { name: "简体中文", locale: "zh-CN", label: "语言", short: "中文" },
} as const;
export type Language = keyof typeof languages;
const titles = {
  en: "Mutopia – AI Pet Companion for Better Care & Smarter Spending",
  fr: "Mutopia – Votre assistant pour mieux prendre soin de votre animal et mieux dépenser",
  zh: "Mutopia – AI 养宠助手，科学照护，精明消费",
};

function valid(value: unknown): value is Language {
  return value === "en" || value === "fr" || value === "zh";
}

function savedLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(languageKey);
    if (valid(saved)) return saved;
  } catch {
    // A private browser can disable storage. The current tab still works.
  }
  return "en";
}

let current = savedLanguage();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function apply(next: Language) {
  document.documentElement.lang = languages[next].locale;
  document.title = titles[next];
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

export function startLanguageSync() {
  apply(savedLanguage());
  function sync(event: StorageEvent) {
    if (event.key === languageKey || event.key === null) apply(savedLanguage());
  }
  window.addEventListener("storage", sync);
  return () => window.removeEventListener("storage", sync);
}

export function setLanguage(next: string) {
  if (!valid(next)) return;
  try {
    window.localStorage.setItem(languageKey, next);
  } catch {
    // Keep the in-memory preference even if the browser blocks persistence.
  }
  apply(next);
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, () => current);
}

export function siteLocale() {
  return languages[current].locale;
}

// Only look up UI copy. Arguments (names, amounts, dates) never enter the dictionary.
interface SiteText {
  (source: string, ...args: unknown[]): string;
  <T>(source: T): T;
}

function translator(messages: Record<string, string>): SiteText {
  function text(source: unknown, ...args: unknown[]) {
    if (typeof source !== "string") return source;
    const template = Object.prototype.hasOwnProperty.call(messages, source) ? messages[source] : source;
    return args.length
      ? template.replace(/\{(\d+)\}/g, (token, i) => i < args.length ? String(args[i]) : token)
      : template;
  }
  return text as SiteText;
}
const dictionaries = { en: translator({}), fr: translator(fr), zh: translator(zh) };
export function useSiteText() {
  return dictionaries[useLanguage()];
}
export const uiText: ReturnType<typeof translator> = (source: string, ...args: unknown[]) =>
  dictionaries[current](source, ...args);
