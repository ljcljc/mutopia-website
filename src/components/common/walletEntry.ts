import type { useSiteText } from "@/i18n/language";
import type { PartnerBoostBalanceOut, PointsLedgerEntryOut } from "@/lib/api";

export type WalletEntry = PartnerBoostBalanceOut["items"][number] | PointsLedgerEntryOut;

export function walletDescription(entry: WalletEntry, tx: ReturnType<typeof useSiteText>) {
  // Match the server's public labels. Never render staff notes from older manual entries.
  const manual = entry.event_type === "manual_adjustment";
  if ("points_delta" in entry) {
    if (manual || entry.description === "Paw Points adjustment") return tx("Paw Points adjustment");
  } else if (manual || entry.description === "Boost credits adjustment") {
    return tx("Boost credits adjustment");
  }
  // A merchant's own title might also be a translation key.
  return entry.description;
}
