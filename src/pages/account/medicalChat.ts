import { uiText } from "@/i18n/language";
import { careDateLabel, careToday, isCareDate, shiftDay } from "./carePeriod";

export interface MedicalDraft {
  visitDate: string;
  reason: string;
  clinic: string;
  symptoms: string;
  findings: string;
  treatment: string;
  followUp: string;
  extra?: string;
}

export const visitSteps = [
  "visitDate",
  "reason",
  "clinic",
  "symptoms",
  "findings",
  "treatment",
  "followUp",
  "documents",
  "extra",
  "review",
] as const;
export type VisitStep = (typeof visitSteps)[number];

export function newVisit(): MedicalDraft {
  return {
    visitDate: careToday(),
    reason: "",
    clinic: "",
    symptoms: "",
    findings: "",
    treatment: "",
    followUp: "",
  };
}

export function visitPrompt(step: VisitStep, name: string) {
  return {
    visitDate: uiText("Was {0}’s visit today? You can also choose yesterday or enter a date like 2026-01-15.", name),
    reason: uiText("What brought {0} to the clinic? A short reason, like a routine checkup, is enough.", name),
    clinic: uiText("Which clinic did you visit?"),
    symptoms: uiText("What did you notice before the visit?"),
    findings:
      uiText("What did the clinic tell you? If you’re waiting for results, you can skip this."),
    treatment:
      uiText("Did the clinic provide any treatment or medication instructions?"),
    followUp:
      uiText("Did the clinic recommend a follow-up or give you a date to remember?"),
    documents:
      uiText("Do you have a clinic note, lab result or photo to attach? You can add more documents later."),
    extra: uiText("Anything else you’d like to remember about this visit?"),
    review: uiText("Here’s the visit note for {0}. Check it before saving. You can go back to change an answer.", name),
  }[step];
}

export function visitDate(text: string) {
  const reply = text
    .toLowerCase()
    .trim()
    .replace(/[.!。！]+$/, "");
  const today = careToday();
  if (["today", "yes", "oui", "aujourd’hui", "aujourd'hui", "今天", "是", "是的"].includes(reply)) return today;
  if (["yesterday", "hier", "昨天"].includes(reply)) return shiftDay(today, -1);
  return isCareDate(reply, today) ? reply : null;
}

export function visitSummary(draft: MedicalDraft, files: File[]) {
  return [
    ["Visit", careDateLabel(draft.visitDate)],
    ["Reason", draft.reason],
    ["Clinic", draft.clinic],
    ["Your observations", draft.symptoms],
    ["Clinic findings", draft.findings],
    ["Treatment", draft.treatment],
    ["Follow-up", draft.followUp],
    ["Additional notes", draft.extra],
    ["Documents", files.map((file) => file.name).join(", ")],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => uiText(label) + " · " + value)
    .join("\n");
}
