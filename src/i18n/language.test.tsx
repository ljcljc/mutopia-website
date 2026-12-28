import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { visitDate, visitPrompt } from "@/pages/account/medicalChat";
import fr from "./fr.json";
import zh from "./zh.json";
import { LanguagePicker } from "./LanguagePicker";
import { languageKey, setLanguage, siteLocale, startLanguageSync, uiText, useSiteText } from "./language";

function Editor() {
  const tx = useSiteText();
  return (
    <main>
      <LanguagePicker />
      <p>{tx("How is {0} doing today?", "Save")}</p>
      <input defaultValue="" />
      <button>{tx("Save")}</button>
    </main>
  );
}

let stop: () => void;
beforeEach(() => {
  localStorage.removeItem(languageKey);
  stop = startLanguageSync();
});
afterEach(() => {
  cleanup();
  stop();
  vi.restoreAllMocks();
  setLanguage("en");
  localStorage.removeItem(languageKey);
});

it("switches in place without translating names or destroying a draft", () => {
  render(<Editor />);
  const field = screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(field, { target: { value: "Mochi 88" } });
  fireEvent.change(screen.getByLabelText("Language"), { target: { value: "zh" } });
  expect(document.documentElement.lang).toBe("zh-CN");
  expect(screen.getByText("Save 今天怎么样？")).toBeTruthy();
  expect(screen.getByText("保存")).toBeTruthy();
  expect(localStorage.getItem(languageKey)).toBe("zh");
  fireEvent.change(screen.getByLabelText("语言"), { target: { value: "fr" } });
  expect(screen.getByText("Comment va Save aujourd’hui ?")).toBeTruthy();
  expect(screen.getByRole("textbox")).toBe(field);
  expect(field.value).toBe("Mochi 88");
  expect(siteLocale()).toBe("fr-CA");
  fireEvent.change(screen.getByLabelText("Langue"), { target: { value: "en" } });
  expect(screen.getByText("How is Save doing today?")).toBeTruthy();
});

it("reads saved preferences on a new page and listens for changes from another tab", () => {
  stop();
  localStorage.setItem(languageKey, "fr");
  stop = startLanguageSync();
  render(<Editor />);
  expect(screen.getByLabelText("Langue")).toBeTruthy();
  localStorage.setItem(languageKey, "zh");
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: languageKey })); });
  expect(screen.getByLabelText("语言")).toBeTruthy();
  localStorage.removeItem(languageKey);
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: null })); });
  expect(screen.getByLabelText("Language")).toBeTruthy();
});

it("rejects unrecognized preferences and preserves untranslated copy", () => {
  stop();
  localStorage.setItem(languageKey, "__proto__");
  stop = startLanguageSync();
  setLanguage("es");
  expect(siteLocale()).toBe("en-CA");
  setLanguage("fr");
  expect(uiText("Unknown: {0}", "Save")).toBe("Unknown: Save");
  expect(uiText("constructor")).toBe("constructor");
});

it("keeps language switching usable when the browser denies storage", () => {
  stop();
  const blocked = () => { throw new Error("Storage disabled"); };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  stop = startLanguageSync();
  expect(siteLocale()).toBe("en-CA");
  setLanguage("zh");
  expect(uiText("Save")).toBe("保存");
});

it("recognizes local date answers in the guided visit without changing the pet name", () => {
  setLanguage("fr");
  expect(visitDate("Hier")).toBe(visitDate("yesterday"));
  expect(visitDate("Aujourd’hui")).toBe(visitDate("today"));
  expect(visitPrompt("reason", "Save")).toContain("Save");
  setLanguage("zh");
  expect(visitDate("昨天。")).toBe(visitDate("yesterday"));
  expect(visitPrompt("reason", "Save")).toContain("Save");
});

it("keeps both catalogs non-empty with matching keys and interpolation slots", () => {
  expect(Object.keys(fr).sort()).toEqual(Object.keys(zh).sort());
  const slots = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();
  for (const messages of [fr, zh]) {
    const broken = Object.entries(messages).filter(([key, value]) => !value.trim() || slots(key) !== slots(value));
    expect(broken).toEqual([]);
  }
});

it("distinguishes consent, cancellation, and unsuccessful refunds in both locales", () => {
  setLanguage("zh");
  expect(uiText("I approve")).toBe("我同意");
  expect(uiText("I do not approve")).toBe("我不同意");
  expect(uiText("Service canceled · Refund failed")).toBe("服务已取消，退款失败");
  expect(uiText("Service canceled · Refund processing")).toBe("服务已取消，退款处理中");
  expect(uiText("Service canceled and refunded")).toBe("服务已取消，已退款");
  expect(uiText("Code resent")).toBe("验证码已重新发送");
  setLanguage("fr");
  expect(uiText("I approve")).toBe("J’autorise");
  expect(uiText("I do not approve")).toBe("Je refuse");
  expect(uiText("Service canceled · Refund failed")).toBe("Service annulé · Échec du remboursement");
  expect(uiText("Service canceled · Refund processing")).toBe("Service annulé · Remboursement en cours");
  expect(uiText("Service canceled and refunded")).toBe("Service annulé et remboursé");
  expect(uiText("Couldn’t update your picks. Please try again.")).toMatch(/^Impossible/);
});
