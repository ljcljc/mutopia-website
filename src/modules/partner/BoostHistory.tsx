import RewardReviews from "@/components/common/RewardReviews";
import WalletActivity from "@/components/common/WalletActivity";
import { useHistoryPage } from "@/hooks/useHistoryPage";
import { getPartnerBoostBalance, type PartnerBoostBalanceOut } from "@/lib/api";

type Page = Pick<PartnerBoostBalanceOut, "items" | "has_more" | "next_before_id">;
type Props = { first: Page; theme?: "green" | "purple" };

export default function BoostHistory({ first, partnerId, theme }: Props & { partnerId: number }) {
  return <History key={partnerId + ":" + first.items[0]?.id} first={first} theme={theme} />;
}

function History({ first, theme }: Props) {
  const { page, more } = useHistoryPage(getPartnerBoostBalance, "activity", first);
  return (
    <div className="min-w-0 self-start">
      <RewardReviews wallet="boost" entries={page.items} />
      <WalletActivity entries={page.items} wallet="boost" theme={theme} more={more}
        limited={first.has_more === undefined && first.items.length === 50} />
    </div>
  );
}
