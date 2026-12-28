import type { PartnerProfileOut, StoreVisitOut } from "./api";

export function isVisitAccessDenied(error: unknown) {
  const status = (error as { status?: number } | null)?.status;
  return status === 403 || status === 404 || status === 410;
}

export const AREA_LABELS: Record<string, string> = {
  coat_skin: "Coat and skin",
  skin: "Coat and skin",
  left_ear: "Left ear",
  right_ear: "Right ear",
  left_eye: "Left eye",
  right_eye: "Right eye",
  nose: "Nose",
  mouth: "Mouth and teeth",
  eye: "Eyes",
  ear: "Ears",
  mobility: "Posture and body condition",
  posture: "Posture and body condition",
};

// Blank fields on a fresh QR are populated by the signed-in salon. Once
// someone has entered details, compare them before allowing a quick link.
export function salonNeedsReview(
  details: Partial<Pick<StoreVisitOut, "store_name" | "store_email" | "store_address">>,
  profile: Pick<PartnerProfileOut, "business_name" | "contact_email" | "address">,
): boolean {
  const normalize = (value?: string) => (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  const differs = (entered?: string, saved?: string) =>
    !!normalize(entered) && normalize(entered) !== normalize(saved);
  return differs(details.store_name, profile.business_name)
    || differs(details.store_email, profile.contact_email)
    || differs(details.store_address, profile.address);
}

// A successful visit cannot turn a missing or failed individual check into a
// reassuring label. Older reports used "clear" where the API now uses "normal".
export function completedSalonChecks(results?: StoreVisitOut["analysis_results"]) {
  return Object.entries(results ?? {}).filter(([area, result]) =>
    ["skin", "ear", "mouth", "eye", "mobility"].includes(area)
    && ["normal", "attention_needed", "clear"].includes(result?.status)
    && typeof result.description === "string" && result.description.trim().length > 0,
  );
}
