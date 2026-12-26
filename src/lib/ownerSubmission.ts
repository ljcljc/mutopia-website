import type { MedicalVisitIn, MedicalVisitOut, PetSpendCreateIn, PetSpendOut } from "./api";

type Kind = "expense" | "visit";

export class SubmissionConflict extends Error {
  readonly kind: Kind;
  constructor(kind: Kind) {
    super(kind === "visit"
      ? "An earlier version of this visit was saved. Check Care History before saving a separate visit. No new files were attached."
      : "An earlier version of this expense was saved. Check Pet Spending before saving a separate purchase. No new receipt was attached.");
    this.kind = kind;
  }
}

async function submitted<T>(kind: Kind, request: Promise<{ data: T }>): Promise<T> {
  try {
    return (await request).data;
  } catch (error) {
    if (error && typeof error === "object" && "status" in error && error.status === 409 &&
        "data" in error && error.data && typeof error.data === "object" &&
        "code" in error.data && error.data.code === "idempotency_conflict")
      throw new SubmissionConflict(kind);
    throw error;
  }
}

function validId(id: number) {
  return Number.isSafeInteger(id) && id > 0;
}

const text = (value?: string) => (value ?? "").trim();

// Older servers return the original row for a repeated key, even if the draft was edited.
// Compare the echoed fields before handing any document or receipt to the upload path.
export async function confirmedPurchase(input: PetSpendCreateIn, request: Promise<{data: PetSpendOut}>) {
  const saved = await submitted("expense", request);
  if (!validId(saved?.id) || saved.pet_id === undefined || !saved.spend_date || !saved.category ||
      saved.amount == null || saved.currency !== "CAD")
    throw new Error("Couldn’t confirm the saved purchase. Check Pet Spending before trying again.");
  if (saved.pet_id !== (input.pet_id ?? null) || saved.spend_date !== input.spend_date ||
      Number(saved.amount) !== input.amount || saved.category !== input.category ||
      text(saved.merchant) !== text(input.merchant) || text(saved.description) !== text(input.description))
    throw new SubmissionConflict("expense");
  return saved;
}

export async function confirmedVisit(petId: number, input: MedicalVisitIn, request: Promise<{data: MedicalVisitOut}>) {
  const saved = await submitted("visit", request);
  if (!validId(saved?.id) || saved.pet_id !== petId || !saved.visit_date || !saved.reason ||
      !Array.isArray(saved.documents))
    throw new Error("Couldn’t confirm this pet’s visit. Check Care History before trying again.");
  const fields = ["reason", "clinic_name", "observed_signs", "clinic_findings", "treatment", "follow_up"] as const;
  if (saved.visit_date !== input.visit_date ||
      fields.some(field => text(saved[field]) !== text(input[field])) ||
      (saved.cost_amount == null ? null : Number(saved.cost_amount)) !== (input.cost_amount ?? null))
    throw new SubmissionConflict("visit");
  return saved;
}
