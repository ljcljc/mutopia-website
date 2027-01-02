import { useAuthStore } from "@/components/auth/authStore";
import { useSiteText, uiText } from "@/i18n/language";
import WalletActivity from "@/components/common/WalletActivity";
import { useHistoryPage } from "@/hooks/useHistoryPage";
import RewardReviews from "@/components/common/RewardReviews";
import { ArrowRight, Check, Gift, HeartPulse, ShieldCheck, Sparkles, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Link } from "react-router-dom";
import AccountContentContainer from "@/components/layout/AccountContentContainer";
import { getCurrentUser, getMyPoints, getMyReferralProgress, type PointsBalanceOut, type ReferralProgressItemOut } from "@/lib/api";

type InviteKind = "friend" | "partner";

const referralLabels = {
  rewarded: "Rewarded", pending: "In progress", expired: "Window ended", not_credited: "No reward",
} satisfies Record<ReferralProgressItemOut["status"], string>;

const invitationRules = {
  friend: {
    points: 25,
    detail: "Once your friend links your invitation to their account, they have 30 days to save their first eligible record. Up to 5 pet parent referrals earn points each month.",
  },
  partner: {
    points: 50,
    detail: "A salon or independent groomer must submit its first report. Other pet services must redeem their first customer coupon. Up to 3 pet service referrals earn points each month.",
  },
};

function InviteButton({ kind }: { kind: InviteKind }) {
  const tx = useSiteText();
  const friend = kind === "friend";
  return (
    <Dialog>
      <DialogTrigger className="inline-flex items-center gap-1 rounded-lg border border-[#CFE0D0] px-3 py-2 text-xs font-bold text-[#3F7652]">
        {friend ? tx("Invite a pet parent") : tx("Invite a pet service")} <ArrowRight className="size-3.5" />
      </DialogTrigger>
      <DialogContent
        overlayClassName="z-[60] bg-[#183322]/35"
        className="pet-care-theme z-[61] block max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 [overflow-wrap:anywhere] sm:max-w-md"
      >
        <DialogTitle className="pr-7 font-comfortaa text-lg font-bold text-[#315B42]">
          {friend ? tx("Invite a pet parent") : tx("Invite a local pet service")}
        </DialogTitle>
        <DialogDescription className="mt-3 text-sm leading-6 text-[#66796A]">
          {tx("Earn") + " "}{invitationRules[kind].points}{" " + tx("Paw Points.") + " "}{tx(invitationRules[kind].detail)}
        </DialogDescription>
        <InviteLink kind={kind} />
      </DialogContent>
    </Dialog>
  );
}

// Each dialog owns its pending request and copy status, including when switching invite types.
function InviteLink({ kind }: { kind: InviteKind }) {
  const owner = useAuthStore(state => state.userInfo?.id);
  const tx = useSiteText();
  const [code, setCode] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copy, setCopy] = useState<"ready" | "copied" | "manual">("ready");

  useEffect(() => {
    let active = true;
    void getCurrentUser()
      .then(user => {
        if (active) setCode(owner && user.id === owner ? user.invite_code?.trim() ?? "" : "");
      })
      .catch(() => { if (active) setCode(""); });
    return () => { active = false; };
  }, [attempt, owner]);

  if (code === null) return <p role="status" className="mt-3 text-sm">{tx("Loading your personal invite link…")}</p>;
  if (!code) return (
    <p role="alert" className="mt-3 text-sm text-[#9B4E35]">
      {tx("Your invite link is temporarily unavailable.")}{" "}
      <button type="button" className="font-semibold underline" onClick={() => {
        setCode(null);
        setAttempt(n => n + 1);
      }}>{tx("Retry")}</button>
    </p>
  );

  const prefix = kind === "friend" ? "/?invite_code=" : "/partner/join?owner_invite_code=";
  const link = window.location.origin + prefix + encodeURIComponent(code);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }

  return (
    <>
      <p className="mt-3 rounded-lg bg-[#F7FBF7] p-3 text-xs text-[#526B57]">{tx("Your invite code is") + " "}{code}</p>
      {copy === "manual" && (
        <p role="alert" className="mt-2 text-xs leading-5 text-[#9B4E35]">
          {tx("Clipboard access is blocked. Select and copy the link below.")}
          <code className="mt-1 block select-all break-all text-[#66796A]">{link}</code>
        </p>
      )}
      <button type="button" onClick={() => void copyLink()} aria-live="polite"
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3F7652] px-4 py-2.5 text-sm font-bold text-white">
        {copy === "copied" ? <><Check className="size-4" />{" " + tx("Link copied")}</> : tx("Copy invite link")}
      </button>
    </>
  );
}

const rewardGroups = [
  {
    title: "Everyday care",
    icon: Sparkles,
    items: [
      { title: "Save a daily care category", reward: "+1 point", detail: "Food or water, mood, stool, activity and medication each count once. A note on its own can earn the first point. Up to 3 points a day across all your pets." },
      { title: "Keep a daily streak", reward: "+1 bonus", detail: "Starting on day 3, the first daily record earns one extra point. Daily care is capped at 4 points per account per day." },
    ],
  },
  {
    title: "Care and spending records",
    icon: HeartPulse,
    items: [
      { title: "Save a pet expense", reward: "+2 points", detail: "Per unique receipt or manual expense, up to 10 rewarded expenses per account each month." },
      { title: "Save a Medical Visit", reward: "+5 points", detail: "Per completed visit record. One visit earns points once, regardless of documents or photos attached." },
      { title: "Receive a Grooming Summary", reward: "+5 points", detail: "Per completed grooming service saved to the pet’s care history." },
    ],
  },
  {
    title: "Grow the pet community",
    icon: Users,
    items: [
      { title: "Invite a new pet parent", reward: "+" + invitationRules.friend.points + " points", detail: invitationRules.friend.detail },
      { title: "Invite a pet-service partner", reward: "+" + invitationRules.partner.points + " points", detail: invitationRules.partner.detail },
      { title: "Attend a partner pet event", reward: "+3 points", detail: "The event partner confirms your in-person check-in by redeeming your event coupon code. Each event code earns once." },
    ],
  },
];

export default function Rewards() {
  const owner = useAuthStore(state => state.userInfo?.id);
  const tx = useSiteText();
  if (!owner) return <p role="status">{tx("Checking your account…")}</p>;
  return <HouseholdRewards key={owner} />;
}

function HouseholdRewards() {
  const tx = useSiteText();
  const { page, more, replace } = useHistoryPage(getMyPoints, "activity");
  const [points, setPoints] = useState<PointsBalanceOut | null>(null);
  const [loadingPoints, setLoadingPoints] = useState(true);
  const [pointsError, setPointsError] = useState("");
  const [referrals, setReferrals] = useState<ReferralProgressItemOut[]>([]);
  const [referralsLoading, setReferralsLoading] = useState(true);
  const [referralsError, setReferralsError] = useState("");

  useEffect(() => {
    let active = true;
    void getMyPoints()
      .then((result) => { if (active) { setPoints(result); replace(result); } })
      .catch((error: unknown) => {
        if (active) setPointsError(error instanceof Error ? error.message : uiText("Could not load your points."));
      })
      .finally(() => { if (active) setLoadingPoints(false); });
    return () => { active = false; };
  }, [replace]);

  useEffect(() => {
    let active = true;
    void getMyReferralProgress()
      .then((result) => {
        if (active) setReferrals(result.items.filter((item) => item.kind === "pet_parent" || item.kind === "pet_service"));
      })
      .catch((error: unknown) => {
        if (active) setReferralsError(error instanceof Error ? error.message : uiText("Could not load your invitation progress."));
      })
      .finally(() => { if (active) setReferralsLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <div className="pet-care-theme flex min-h-full w-full flex-col">
      <AccountContentContainer className="flex-1 px-5 pb-8 sm:px-6 sm:pb-10">
        <header className="mb-6">
          <p className="mb-2 flex items-center gap-2 font-comfortaa text-xs font-bold uppercase tracking-[0.13em] text-[#4E8060]"><Gift className="size-4" aria-hidden="true" />{" " + tx("Mutopia rewards")}</p>
          <h1 className="font-['Comfortaa:Bold',sans-serif] text-2xl font-bold text-[#4A3C2A] sm:text-[30px]">{tx("Paw Points")}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#75685D]">{tx("Keep useful care records and invite people who make local pet care better.")}</p>
        </header>

        <div className="mb-5 flex items-start gap-3 rounded-xl border border-[#D8E8D9] bg-[#F7FBF7] px-4 py-3 text-sm leading-6 text-[#58715D]">
          <Sparkles className="mt-1 size-4 shrink-0 text-[#4F8060]" aria-hidden="true" />
          <p><strong>{tx("Current points rules.")}</strong>{" " + tx("Paw Points are added after an eligible record or referral is saved. Use eligible Local Offers to redeem points; invitation rewards are credited only after the invited account completes its qualifying steps.")}</p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
          <section className="rounded-2xl border border-[#D8E8D9] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex size-12 items-center justify-center rounded-full bg-[#EAF4EA] text-[#4F8060]"><Gift className="size-6" aria-hidden="true" /></div>
            <p className="mt-5 text-sm font-semibold text-[#75685D]">{tx("Connected balance")}</p>
            <p className="mt-1 font-comfortaa text-3xl font-bold text-[#4A3C2A]">{loadingPoints ? tx("Loading…") : pointsError ? tx("Unavailable") : tx("{0} points", points?.balance ?? 0)}</p>
            {pointsError && <p role="alert" className="mt-2 text-xs text-[#9B4E35]">{pointsError}</p>}
            {points && !pointsError && <>
              <RewardReviews wallet="points" entries={page.items} />
              <WalletActivity wallet="points" entries={page.items} more={more}
                limited={points.has_more === undefined && points.items.length === 50} />
            </>}
            <div className="mt-5 rounded-xl bg-[#F7FBF7] p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#315B42]"><ShieldCheck className="size-4 text-[#4F8060]" aria-hidden="true" />{" " + tx("Your choice and privacy")}</div>
              <p className="mt-2 text-xs leading-5 text-[#66796A]">{tx("Points do not depend on sharing medical details, diagnoses, or private care notes with a business.")}</p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <InviteButton kind="friend" />
              <InviteButton kind="partner" />
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-[#D8E8D9] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2"><Users className="size-5 text-[#4F8060]" aria-hidden="true" /><h2 className="font-comfortaa text-lg font-bold text-[#315B42]">{tx("How Paw Points are earned and used")}</h2></div>
            {rewardGroups.map(({ title, icon: GroupIcon, items }) => (
              <div key={title} className="rounded-xl border border-[#E3ECE3] p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#315B42]"><GroupIcon className="size-4 text-[#4F8060]" aria-hidden="true" />{tx(title)}</h3>
                <div className="mt-3 space-y-3">
                  {items.map((item) => <article key={item.title} className="flex flex-col gap-1 border-t border-[#EEF3EE] pt-3 first:border-0 first:pt-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4"><div><p className="text-xs font-semibold text-[#45634D]">{tx(item.title)}</p><p className="mt-1 text-xs leading-5 text-[#718174]">{tx(item.detail)}</p></div><strong className="shrink-0 text-xs text-[#3F7652]">{tx(item.reward)}</strong></article>)}
                </div>
              </div>
            ))}
            <p className="rounded-lg bg-[#F7FBF7] p-3 text-xs leading-5 text-[#718174]">{tx("Duplicate receipts and repeat uploads do not earn extra points. Opening the app, starting a chat, creating a pet profile, or browsing an offer does not earn points.")}</p>
          </section>
        </div>

        <section className="mt-5 rounded-2xl border border-[#D8E8D9] bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-wide text-[#4E8060]">{tx("Referral progress")}</p><h2 className="mt-1 font-comfortaa text-lg font-bold text-[#315B42]">{tx("Your invitations")}</h2><p className="mt-1 text-xs leading-5 text-[#718174]">{tx("Rewarded means points were added to your account. A partner can complete its first milestone without earning you points, for example if you reached your monthly limit.")}</p></div><span className="text-xs font-semibold text-[#58715D]">{referrals.filter((item) => item.status === "rewarded").length}{" " + tx("rewarded")}</span></div>
          {referralsError ? <p role="alert" className="mt-4 rounded-lg bg-[#FFF6F2] p-3 text-xs text-[#9B4E35]">{referralsError}</p> : referralsLoading ? <p className="mt-4 text-sm text-[#829184]">{tx("Loading invitation progress…")}</p> : referrals.length ? <ul className="mt-4 divide-y divide-[#E8EFE8]">{referrals.map((item) => <li key={item.id} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-[#45634D]">{tx(item.title)}</p><p className="mt-1 text-[11px] text-[#829184]">{new Date(item.created_at).toLocaleDateString()} · {item.reward}</p></div><span className={`self-start rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${item.status === "rewarded" ? "bg-[#EAF4EA] text-[#3F7652]" : item.status === "expired" ? "bg-[#F2F0ED] text-[#786E62]" : "bg-[#FFF7E8] text-[#8C6529]"}`}>{tx(referralLabels[item.status])}</span></li>)}</ul> : <p className="mt-4 rounded-xl border border-dashed border-[#D8E8D9] bg-[#FBFDFB] p-4 text-sm text-[#829184]">{tx("Your friend and partner invitations will appear here after they join using your link.")}</p>}
        </section>

        <section className="mt-5 rounded-2xl border border-[#D8E8D9] bg-[#F7FBF7] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#4E8060]">{tx("Using Paw Points")}</p>
              <h2 className="font-comfortaa text-lg font-bold text-[#315B42]">{tx("Check the cost on each coupon")}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#66796A]">{tx("Some coupons are free. For others, you’ll see the discount and the points required before you claim. Points are deducted when you claim the coupon and returned if it expires unused. Use it within 30 days or before the offer ends, whichever comes first.")}</p>
            </div>
            <Link to="/account/offers" className="inline-flex items-center gap-2 self-start rounded-lg border border-[#CFE0D0] bg-white px-4 py-2.5 text-sm font-bold text-[#3F7652] hover:bg-[#EEF6EE] sm:self-auto">{tx("See local offers") + " "}<ArrowRight className="size-4" aria-hidden="true" /></Link>
          </div>
        </section>
      </AccountContentContainer>
    </div>
  );
}
