import RewardReviews from "@/components/common/RewardReviews";
import { useAuthStore } from "@/components/auth/authStore";
import BoostSources from "./BoostSources";
import WalletActivity from "@/components/common/WalletActivity";
import { useHistoryPage } from "@/hooks/useHistoryPage";
import { getPartnerBoostBalance, type PartnerBoostBalanceOut } from "@/lib/api";

type Page = Pick<PartnerBoostBalanceOut, "items" | "has_more" | "next_before_id"> & { balance?: number };
type Props = { first: Page; partnerId: number; theme?: "green" | "purple" };

export default function BoostHistory(props: Props) {
  const account = useAuthStore(state => state.userInfo?.id);
  return <History key={JSON.stringify([account, props.partnerId, props.first.items[0]?.id])} {...props} />;
}

function History({ first, partnerId, theme }: Props) {
  const { page, more } = useHistoryPage(getPartnerBoostBalance, "activity", first);
  return (
    <div className="min-w-0 self-start">
      {first.balance !== undefined && <BoostSources key={first.balance} partnerId={partnerId} balance={first.balance} theme={theme} />}
      <RewardReviews wallet="boost" entries={page.items} />
      <WalletActivity entries={page.items} wallet="boost" theme={theme} more={more}
        limited={first.has_more === undefined && first.items.length === 50} />
    </div>
  );
}
